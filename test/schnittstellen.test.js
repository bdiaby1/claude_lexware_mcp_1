import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { issueToken, revokeToken } from '../src/mcp.js';
import { decide, getCustomer } from '../src/radar.js';
import { addAdmin, addCustomer, closeEdition, publish, startApp, visitor } from './helpers.js';

const MELDUNG = {
  firma: 'Muster Logistik GmbH', titel: 'Logistikzentrum, 32.000 m²', typ: 'lager', branche: 'Handel', region: 'DE-HE',
  ort: 'Raum Kassel', flaeche_m2: 32000, investition_eur: 45000000, zusammenfassung: 'Ein Neubau.',
  ereignis: {
    art: 'baugenehmigung', datum: '2026-12-16', text: 'Die Baugenehmigung ist erteilt.',
    quelle_name: 'Amtsblatt (Test)', quelle_url: 'https://example.org/amtsblatt/51', aktenzeichen: 'T-412',
  },
};

const send = (url, body, key) => fetch(`${url}/api/meldungen`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

test('Leser: nur mit Schlüssel, Entwürfe landen im Eingang und nie beim Kunden', async () => {
  const app = await startApp();
  try {
    const admin = await addAdmin(app.db);
    const kunde = await addCustomer(app.db, { name: 'Kunde DACH', email: 'dach@test.example' });

    assert.equal((await send(app.url, { meldungen: [MELDUNG] })).status, 401);
    assert.equal((await send(app.url, { meldungen: [MELDUNG] }, 'prl_geraten')).status, 401, 'ohne angelegten Schlüssel gilt keiner');

    const red = visitor(app.url);
    await red.login(admin.email);
    const seite = await red.post('/redaktion/leser/schluessel', {}, { from: '/redaktion/leser' });
    const key = /value="(prl_[\w-]+)"/.exec(seite.text)?.[1];
    assert.ok(key, 'der Schlüssel wird einmal gezeigt');
    assert.notEqual(app.db.setting('ingest_hash'), key);
    assert.doesNotMatch((await red.get('/redaktion/leser')).text, new RegExp(key), 'danach nie wieder');

    assert.equal((await send(app.url, { meldungen: [MELDUNG] }, `${key}x`)).status, 401);

    const erste = await send(app.url, { meldungen: [MELDUNG] }, key);
    assert.equal(erste.status, 200);
    assert.deepEqual(await erste.json(), { angenommen: 1, bekannt: 0, abgelehnt: [] });

    const zweite = await send(app.url, {
      meldungen: [
        MELDUNG,
        { ...MELDUNG, firma: 'X', region: 'DE-XX', ereignis: { ...MELDUNG.ereignis, datum: '2099-01-01', quelle_url: 'javascript:alert(1)' } },
        { ...MELDUNG, firma: 'Beispiel Werk AG', ereignis: { ...MELDUNG.ereignis, quelle_url: 'https://example.org/amtsblatt/52' } },
      ],
    }, key);
    const antwort = await zweite.json();
    assert.equal(antwort.angenommen, 1);
    assert.equal(antwort.bekannt, 1);
    assert.equal(antwort.abgelehnt.length, 1);
    assert.equal(antwort.abgelehnt[0].index, 1);
    assert.ok(antwort.abgelehnt[0].fehler.some((f) => f.startsWith('region')));

    assert.equal((await send(app.url, { etwas: 'anderes' }, key)).status, 422);
    assert.equal((await send(app.url, '{kaputt', key)).status, 400);

    // Alles liegt als Entwurf im Eingang. Der Kunde sieht nichts davon.
    const events = app.db.all('SELECT status, origin, project_id FROM events');
    assert.equal(events.length, 2);
    assert.ok(events.every((e) => e.status === 'entwurf' && e.origin === 'leser' && e.project_id === null));
    assert.equal(app.db.get('SELECT COUNT(*) AS n FROM projects').n, 0);
    const k = visitor(app.url);
    await k.login(kunde.email);
    assert.doesNotMatch((await k.get('/projekte?all=1')).text, /Logistikzentrum/);
    assert.match((await red.get('/redaktion/eingang')).text, /Logistikzentrum, 32\.000 m²/);
  } finally {
    await app.stop();
  }
});

const rpc = (url, token, headers = {}) => fetch(`${url}/mcp${token ? `/${token}` : ''}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
});

async function connect(url, opts) {
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(url), opts));
  return client;
}
const call = async (client, name, args = {}) => {
  const res = await client.callTool({ name, arguments: args });
  return { error: Boolean(res.isError), text: res.content[0].text, data: res.isError ? null : JSON.parse(res.content[0].text) };
};

test('Konnektor: Schlüssel je Kunde, nur lesen, nur das eigene Lizenzgebiet', async () => {
  const app = await startApp();
  try {
    const admin = await addAdmin(app.db);
    const bayern = await addCustomer(app.db, { name: 'Kunde Bayern', email: 'bayern@test.example', licence: ['DE-BY'] });
    const hessen = publish(app.db, admin.id, { company: 'Hessen Logistik GmbH', title: 'Lager in Hessen', region: 'DE-HE' });
    const werk = publish(app.db, admin.id, { company: 'Bayern Werk AG', title: 'Werk in Bayern', region: 'DE-BY', type: 'werk' });
    closeEdition(app.db, '2026-12-14');
    const wartet = publish(app.db, admin.id, { company: 'Spätere Firma GmbH', title: 'Noch nicht erschienen', region: 'DE-BY' });

    assert.equal((await rpc(app.url, '')).status, 401);
    assert.equal((await rpc(app.url, 'pr_geraten')).status, 401);
    assert.equal((await fetch(`${app.url}/mcp`)).status, 405);

    const token = issueToken(app.db, bayern.id);
    assert.match(token, /^pr_/);
    assert.notEqual(app.db.get('SELECT mcp_token_hash AS h FROM customers WHERE id = ?', bayern.id).h, token);

    const client = await connect(`${app.url}/mcp/${token}`);
    const tools = await client.listTools();
    assert.deepEqual(tools.tools.map((t) => t.name).sort(), ['aktuelle_ausgabe', 'mein_filter', 'meine_projekte', 'projekt_details', 'projekte_suchen']);
    assert.ok(tools.tools.every((t) => t.annotations?.readOnlyHint === true));

    const filter = await call(client, 'mein_filter');
    assert.equal(filter.data.kunde, 'Kunde Bayern');
    assert.equal(filter.data.lizenzgebiet, 'Bayern');

    const ausgabe = await call(client, 'aktuelle_ausgabe');
    assert.equal(ausgabe.data.anzahl, 1);
    assert.equal(ausgabe.data.meldungen[0].titel, 'Werk in Bayern');
    assert.equal(ausgabe.data.meldungen[0].ereignisse_dieser_ausgabe[0].quelle, 'Amtsblatt (Test)');
    assert.match(ausgabe.data.meldungen[0].link, /^http:\/\/test\.local\/projekte\/\d+$/);
    assert.doesNotMatch(ausgabe.text, /Hessen|Noch nicht erschienen/);

    const suche = await call(client, 'projekte_suchen', { ganzes_lizenzgebiet: true });
    assert.equal(suche.data.treffer_gesamt, 1);
    assert.doesNotMatch(suche.text, /Hessen|Noch nicht erschienen/);
    assert.equal((await call(client, 'projekte_suchen', { suchtext: 'Hessen', ganzes_lizenzgebiet: true })).data.treffer_gesamt, 0);

    assert.equal((await call(client, 'projekt_details', { projekt_id: werk.projectId })).data.verlauf.length, 1);
    assert.equal((await call(client, 'projekt_details', { projekt_id: hessen.projectId })).error, true);
    assert.equal((await call(client, 'projekt_details', { projekt_id: wartet.projectId })).error, true);

    // Der Assistent kennt die Entscheidungen des Kunden: was offen ist, was übernommen und was aussortiert wurde.
    assert.equal((await call(client, 'meine_projekte')).data.anzahl_gesamt, 0);
    const offen = await call(client, 'meine_projekte', { liste: 'eingang' });
    assert.equal(offen.data.anzahl_gesamt, 1);
    assert.equal(offen.data.projekte[0].entscheidung, 'offen');
    assert.equal(decide(app.db, getCustomer(app.db, bayern.id), werk.projectId, 'uebernommen'), true);
    assert.equal(decide(app.db, getCustomer(app.db, bayern.id), hessen.projectId, 'uebernommen'), false, 'außerhalb der Lizenz');
    const meine = await call(client, 'meine_projekte');
    assert.equal(meine.data.anzahl_gesamt, 1);
    assert.equal(meine.data.projekte[0].titel, 'Werk in Bayern');
    assert.equal(meine.data.projekte[0].entscheidung, 'übernommen');
    assert.equal(meine.data.projekte[0].letzter_stand.quelle, 'Amtsblatt (Test)');
    assert.doesNotMatch(meine.text, /Hessen|Noch nicht erschienen/);
    assert.equal((await call(client, 'projekt_details', { projekt_id: werk.projectId })).data.entscheidung, 'übernommen');
    decide(app.db, getCustomer(app.db, bayern.id), werk.projectId, 'aussortiert', { reason: 'bekannt' });
    const raus = await call(client, 'meine_projekte', { liste: 'aussortiert' });
    assert.equal(raus.data.projekte[0].grund, 'Kennen wir schon');
    assert.equal((await call(client, 'projekte_suchen', { ganzes_lizenzgebiet: true })).data.projekte[0].entscheidung, 'aussortiert');

    const c = app.db.get('SELECT mcp_calls, mcp_last_used FROM customers WHERE id = ?', bayern.id);
    assert.equal(c.mcp_calls, 13);
    assert.ok(c.mcp_last_used);
    await client.close();

    // Derselbe Schlüssel im Kopf der Anfrage statt in der Adresse.
    const perKopf = await connect(`${app.url}/mcp`, { requestInit: { headers: { Authorization: `Bearer ${token}` } } });
    assert.equal((await call(perKopf, 'aktuelle_ausgabe')).data.anzahl, 1);
    await perKopf.close();

    // Ein neuer Schlüssel macht den alten ungültig. Abschalten sperrt ganz.
    const neu = issueToken(app.db, bayern.id);
    assert.equal((await rpc(app.url, token)).status, 401);
    assert.equal((await rpc(app.url, neu)).status, 200);
    revokeToken(app.db, bayern.id);
    assert.equal((await rpc(app.url, neu)).status, 401);
  } finally {
    await app.stop();
  }
});

test('Konnektor-Seite: die Adresse wird einmal gezeigt', async () => {
  const app = await startApp();
  try {
    const kunde = await addCustomer(app.db, { name: 'Kunde DACH', email: 'dach@test.example' });
    const v = visitor(app.url);
    await v.login(kunde.email);
    const seite = await v.post('/konnektor/zugang', {}, { from: '/konnektor' });
    const adresse = /value="(http:\/\/test\.local\/mcp\/pr_[\w-]+)"/.exec(seite.text)?.[1];
    assert.ok(adresse);
    const token = adresse.split('/').pop();
    assert.doesNotMatch((await v.get('/konnektor')).text, new RegExp(token));
    assert.equal((await rpc(app.url, token)).status, 200);
    await v.post('/konnektor/abschalten', {}, { from: '/konnektor' });
    assert.equal((await rpc(app.url, token)).status, 401);
  } finally {
    await app.stop();
  }
});
