import assert from 'node:assert/strict';
import test from 'node:test';
import { sendOutbox } from '../src/mail.js';
import { getProject } from '../src/radar.js';
import { addAdmin, addCustomer, startApp, visitor } from './helpers.js';

const CHECKS = { check_quelle: '1', check_fakten: '1', check_groesse: '1', check_personen: '1' };
const FORM = {
  project: 'neu', kind: 'bauantrag', event_date: '2026-12-10', text: 'Der Bauantrag ist gestellt.',
  source_name: 'Amtsblatt (Test)', source_url: '', source_ref: 'T-1',
  company: 'Muster Logistik GmbH', title: 'Logistikzentrum, 32.000 m²', type: 'lager', sector: 'Handel',
  region: 'DE-HE', place: 'Raum Kassel', area_m2: '32.000', invest_eur: '45.000.000', summary: 'Ein Neubau.', next_step: '',
};

async function szene() {
  const app = await startApp();
  const admin = await addAdmin(app.db);
  const kunde = await addCustomer(app.db, { name: 'Kunde DACH', email: 'dach@test.example' });
  const red = visitor(app.url);
  await red.login(admin.email);
  const k = visitor(app.url);
  await k.login(kunde.email);
  return { app, admin, kunde, red, k };
}

test('Der Weg einer Meldung: aufnehmen, prüfen, freigeben, Ausgabe, Postausgang', async () => {
  const s = await szene();
  try {
    const { db } = s.app;
    const from = '/redaktion/meldung/neu';

    // Ohne die vier Haken geht nichts raus.
    const ohneHaken = await s.red.post('/redaktion/meldung', { ...FORM, action: 'freigeben' }, { from });
    assert.equal(ohneHaken.status, 422);
    assert.match(ohneHaken.text, /alle vier Punkte der Prüfung/);
    assert.equal(db.get('SELECT COUNT(*) AS n FROM events').n, 0);

    const ohneQuelle = await s.red.post('/redaktion/meldung', { ...FORM, ...CHECKS, source_name: '', action: 'freigeben' }, { from });
    assert.equal(ohneQuelle.status, 422);
    assert.match(ohneQuelle.text, /Ohne Quelle geht keine Meldung raus/);

    const boeserLink = await s.red.post('/redaktion/meldung', { ...FORM, ...CHECKS, source_url: 'javascript:alert(1)', action: 'freigeben' }, { from });
    assert.equal(boeserLink.status, 422);

    const frei = await s.red.post('/redaktion/meldung', { ...FORM, ...CHECKS, action: 'freigeben' }, { from });
    assert.equal(frei.status, 303);
    const projekt = db.get('SELECT * FROM projects');
    assert.equal(projekt.area_m2, 32000);
    assert.equal(projekt.invest_eur, 45000000);
    assert.equal(projekt.country, 'DE');
    assert.equal(projekt.first_edition_id, null);

    // Freigegeben heißt noch nicht veröffentlicht.
    assert.doesNotMatch((await s.k.get('/eingang')).text, /Logistikzentrum/);
    assert.equal((await s.k.get(`/projekte/${projekt.id}`)).status, 404);

    const leer = await s.red.post('/redaktion/ausgaben', { date: '2026-12-14' }, { from: '/redaktion/ausgaben' });
    assert.equal(leer.status, 303);
    assert.match(leer.location, /^\/redaktion\/ausgaben\/1\?m=ausgabe$/);

    const eingang = (await s.k.get('/eingang')).text;
    // Der Eingang ist ein Arbeitsplatz: je Projekt eine Karte und eine Entscheidung.
    // Fachwörter wie Ausgabe, KW oder Phase stehen dort nicht.
    assert.match(eingang, /<b>1<\/b> zu prüfen/);
    assert.match(eingang, /Logistikzentrum, 32\.000 m²/);
    assert.match(eingang, /Jetzt ansprechen/);
    assert.match(eingang, /Genehmigung · Schritt 2 von 4/);
    assert.match(eingang, /1 Meldung · 1 Quelle · Letzte Meldung am 10\.12\.2026/);
    assert.match(eingang, /Neu entdeckt/);
    // Vier kurze Zeilen. Sie stehen aus geprüften Angaben und dem Suchprofil, kein Sprachmodell schreibt sie.
    assert.match(eingang, /<dt>Passt<\/dt><dd>Neues Lager in Hessen\./);
    assert.match(eingang, /<dt>Warum jetzt<\/dt><dd>Bauantrag gestellt am 10\.12\.2026\. Die Genehmigung läuft\./);
    assert.match(eingang, /<dt>Größe<\/dt><dd>32\.000 m² Fläche, 45 Mio\. € Investition\./);
    assert.match(eingang, /<dt>Quelle<\/dt><dd>Amtsblatt \(Test\), Az\. T-1, geprüft am \d\d\.\d\d\.\d{4}\./);
    assert.match(eingang, /Quelle: Amtsblatt \(Test\)/);
    assert.match(eingang, /Übernehmen/);
    assert.match(eingang, /Aussortieren/);
    assert.match(eingang, /Woche vom 14\.12\.2026/);
    assert.doesNotMatch(eingang, /KW 51|Phase 2|im Archiv/);

    // Die Mail liegt im Postausgang, versendet ist sie nicht.
    const mail = db.get('SELECT * FROM outbox');
    assert.equal(mail.recipients, 'dach@test.example');
    assert.equal(mail.subject, 'Projektradar vom 14.12.2026: 1 Firma jetzt ansprechen');
    assert.match(mail.html, /Diese Woche: 1 Firma jetzt ansprechen/);
    assert.match(mail.html, /Sie sehen es zum ersten Mal\./);
    assert.match(mail.html, /Logistikzentrum, 32\.000 m²/);
    assert.doesNotMatch(mail.html, /KW 51|Phase 2|im Archiv|Mein Radar/);
    assert.match(mail.text, /Quelle: Amtsblatt \(Test\), Az\. T-1/);
    assert.equal(mail.sent_at, null);

    const vorschau = await s.red.get(`/redaktion/post/${mail.id}/html`);
    assert.match(vorschau.headers.get('content-security-policy'), /sandbox/);
    assert.match(vorschau.headers.get('content-security-policy'), /default-src 'none'/);

    // Eine zweite Ausgabe ohne neue Meldungen gibt es nicht.
    const nichts = await s.red.post('/redaktion/ausgaben', { date: '2026-12-21' }, { from: '/redaktion/ausgaben' });
    assert.equal(nichts.location, '/redaktion/ausgaben?m=keine_meldungen');
    assert.equal(db.get('SELECT COUNT(*) AS n FROM editions').n, 1);

    // Veröffentlichte Meldungen lassen sich nicht mehr ändern oder verwerfen.
    const ev = db.get('SELECT * FROM events');
    await s.red.post(`/redaktion/meldung/${ev.id}`, { ...FORM, text: 'Nachträglich geändert.', action: 'verwerfen' }, { from });
    assert.equal(db.get('SELECT status, text FROM events').status, 'freigegeben');
    assert.equal(db.get('SELECT status, text FROM events').text, 'Der Bauantrag ist gestellt.');
  } finally {
    await s.app.stop();
  }
});

test('Ausgabe: das Datum darf nicht vor der letzten Ausgabe und nicht weit in der Zukunft liegen', async () => {
  const s = await szene();
  try {
    const from = '/redaktion/meldung/neu';
    await s.red.post('/redaktion/meldung', { ...FORM, ...CHECKS, action: 'freigeben' }, { from });
    await s.red.post('/redaktion/ausgaben', { date: '2026-12-14' }, { from: '/redaktion/ausgaben' });
    await s.red.post('/redaktion/meldung', { ...FORM, ...CHECKS, kind: 'baugenehmigung', event_date: '2026-12-16', action: 'freigeben' }, { from });

    const alt = await s.red.post('/redaktion/ausgaben', { date: '2026-12-07' }, { from: '/redaktion/ausgaben' });
    assert.equal(alt.location, '/redaktion/ausgaben?m=datum');
    const fern = await s.red.post('/redaktion/ausgaben', { date: '2099-01-04' }, { from: '/redaktion/ausgaben' });
    assert.equal(fern.location, '/redaktion/ausgaben?m=datum');
    assert.equal(s.app.db.get('SELECT COUNT(*) AS n FROM editions').n, 1);
    assert.match((await s.red.get('/redaktion/ausgaben?m=datum')).text, /Das Datum passt nicht/);

    const ok = await s.red.post('/redaktion/ausgaben', { date: '2026-12-21' }, { from: '/redaktion/ausgaben' });
    assert.match(ok.location, /^\/redaktion\/ausgaben\/2\?m=ausgabe$/);
  } finally {
    await s.app.stop();
  }
});

test('Ein zweites Ereignis rückt das Projekt in die nächste Phase', async () => {
  const s = await szene();
  try {
    const { db } = s.app;
    const from = '/redaktion/meldung/neu';
    await s.red.post('/redaktion/meldung', { ...FORM, ...CHECKS, kind: 'grundstueck', event_date: '2026-12-01', action: 'freigeben' }, { from });
    await s.red.post('/redaktion/ausgaben', { date: '2026-12-07' }, { from: '/redaktion/ausgaben' });
    const p = db.get('SELECT * FROM projects');
    assert.equal(p.phase, 1);

    // Das Formular schlägt das bestehende Projekt vor.
    const draft = await s.red.post('/redaktion/meldung', { ...FORM, kind: 'stelle', event_date: '2026-12-12', text: 'Projektleitung gesucht.', action: 'speichern' }, { from });
    assert.equal(draft.status, 303);
    const ev = db.get("SELECT * FROM events WHERE status = 'entwurf'");
    const seite = (await s.red.get(`/redaktion/meldung/${ev.id}`)).text;
    assert.match(seite, /im Archiv gefunden/);

    await s.red.post(`/redaktion/meldung/${ev.id}`, {
      project: String(p.id), kind: 'stelle', event_date: '2026-12-12', text: 'Projektleitung gesucht.', source_name: 'Stellenportal (Test)',
      ...CHECKS, action: 'freigeben',
    }, { from });
    assert.equal(db.get('SELECT COUNT(*) AS n FROM projects').n, 1, 'kein zweites Projekt');
    assert.equal(getProject(db, p.id).phase, 1, 'die Phase rückt erst mit der Ausgabe nach');

    await s.red.post('/redaktion/ausgaben', { date: '2026-12-14' }, { from: '/redaktion/ausgaben' });
    assert.equal(getProject(db, p.id).phase, 3);

    const eingang = (await s.k.get('/eingang')).text;
    assert.doesNotMatch(eingang, /Neu entdeckt/, 'das Projekt ist bekannt, neu ist nur die Meldung');
    assert.match(eingang, /Neue Meldung/);
    assert.match(eingang, /Stelle ausgeschrieben am 12\.12\.2026/);
    assert.match(eingang, /Projektteam · Schritt 3 von 4/);
    assert.match(eingang, /2 Meldungen · 2 Quellen/);
    assert.match(eingang, /Jetzt ansprechen/);
    // Die frühere Woche zeigt dasselbe Projekt, dort war es neu.
    const woche1 = (await s.k.get('/ausgabe/1')).text;
    assert.match(woche1, /<b>1<\/b> Projekt in der Woche vom 7\. Dezember 2026/);
    assert.match(woche1, /Sie sehen eine frühere Woche/);
    assert.match(woche1, /Neu entdeckt/);
    assert.equal((await s.k.get('/ausgabe/99')).status, 404);
    const projekt = (await s.k.get(`/projekte/${p.id}`)).text;
    assert.match(projekt, /Schritt<\/dt><dd>3 von 4 · Projektteam/);
    assert.match(projekt, /Die Projektverantwortlichen ansprechen/);
    assert.match(projekt, /Grundstück gekauft/);
    assert.match(projekt, /Stelle ausgeschrieben/);
    // Die zweite Mail nennt denselben Auftrag. Sie behauptet aber nicht, das Projekt sei neu.
    const zweite = db.get('SELECT subject, html, text FROM outbox WHERE edition_id = 2');
    assert.equal(zweite.subject, 'Projektradar vom 14.12.2026: 1 Firma jetzt ansprechen');
    assert.match(zweite.text, /Neu: Stelle ausgeschrieben · 12\.12\.2026/);
    assert.doesNotMatch(zweite.html, /zum ersten Mal|Neu entdeckt/);
  } finally {
    await s.app.stop();
  }
});

test('Verwerfen, zurückholen und das Gedächtnis des Archivs', async () => {
  const s = await szene();
  try {
    const { db } = s.app;
    const from = '/redaktion/meldung/neu';
    await s.red.post('/redaktion/meldung', { ...FORM, ...CHECKS, action: 'freigeben' }, { from });
    const ev = db.get('SELECT * FROM events');
    assert.equal(db.get('SELECT COUNT(*) AS n FROM projects').n, 1);

    // Zurück in den Eingang: das Projekt, das nur durch diese Meldung entstand, verschwindet wieder.
    await s.red.post(`/redaktion/meldung/${ev.id}`, { action: 'zurueck' }, { from });
    assert.equal(db.get('SELECT status FROM events').status, 'entwurf');
    assert.equal(db.get('SELECT COUNT(*) AS n FROM projects').n, 0);

    await s.red.post(`/redaktion/meldung/${ev.id}`, { action: 'verwerfen' }, { from });
    assert.equal(db.get('SELECT status FROM events').status, 'verworfen');

    // Dieselbe Meldung noch einmal: das Archiv kennt sie und legt nichts Neues an.
    const nochmal = await s.red.post('/redaktion/meldung', { ...FORM, action: 'speichern' }, { from });
    assert.equal(nochmal.location, `/redaktion/meldung/${ev.id}?m=bekannt`);
    assert.equal(db.get('SELECT COUNT(*) AS n FROM events').n, 1);
  } finally {
    await s.app.stop();
  }
});

test('Versand: ohne Anschluss bleibt die Mail liegen, mit Anschluss wird sie als versendet markiert', async () => {
  const s = await szene();
  try {
    const { db } = s.app;
    await s.red.post('/redaktion/meldung', { ...FORM, ...CHECKS, action: 'freigeben' }, { from: '/redaktion/meldung/neu' });
    await s.red.post('/redaktion/ausgaben', { date: '2026-12-14' }, { from: '/redaktion/ausgaben' });

    const ohne = await s.red.post('/redaktion/ausgaben/1/versenden', {}, { from: '/redaktion/ausgaben/1' });
    assert.equal(ohne.location, '/redaktion/ausgaben/1?m=kein_versand');
    assert.equal(db.get('SELECT sent_at FROM outbox').sent_at, null);

    const gesendet = [];
    const post = { sendMail: async (m) => gesendet.push(m) };
    const config = { ...s.app.config, mailFrom: 'radar@test.example' };
    assert.deepEqual(await sendOutbox(db, 1, config, post), { configured: true, sent: 1, failed: 0 });
    assert.equal(gesendet[0].to, 'dach@test.example');
    assert.equal(gesendet[0].headers['List-Unsubscribe'], '<http://test.local/radar>');
    assert.ok(db.get('SELECT sent_at FROM outbox').sent_at);
    // Ein zweiter Lauf sendet nichts doppelt.
    assert.deepEqual(await sendOutbox(db, 1, config, post), { configured: true, sent: 0, failed: 0 });

    // Wer die Montags-Mail abbestellt, bekommt keine mehr.
    await s.k.post('/radar', { offer: 'Lagertechnik', buyers: 'Betreiber' }, { from: '/radar' });
    assert.equal(db.get('SELECT mail_enabled FROM customers WHERE id = ?', s.kunde.id).mail_enabled, 0);
    await s.red.post('/redaktion/meldung', { ...FORM, ...CHECKS, kind: 'baugenehmigung', event_date: '2026-12-16', action: 'freigeben' }, { from: '/redaktion/meldung/neu' });
    await s.red.post('/redaktion/ausgaben', { date: '2026-12-21' }, { from: '/redaktion/ausgaben' });
    assert.equal(db.get('SELECT COUNT(*) AS n FROM outbox WHERE edition_id = 2').n, 0);
  } finally {
    await s.app.stop();
  }
});

test('Lizenzgebiet verkleinern kürzt den Filter und abschalten meldet ab', async () => {
  const s = await szene();
  try {
    const { db } = s.app;
    db.run('UPDATE customers SET regions = ? WHERE id = ?', '["DE-HE","AT-9"]', s.kunde.id);
    const r = await s.red.post(`/redaktion/kunden/${s.kunde.id}`, { name: 'Kunde DACH', licence: ['AT'], active: '1' });
    assert.equal(r.status, 303);
    const c = db.get('SELECT * FROM customers WHERE id = ?', s.kunde.id);
    assert.equal(c.licence, '["AT"]');
    assert.equal(c.regions, '["AT-9"]');

    await s.red.post(`/redaktion/kunden/${s.kunde.id}`, { name: 'Kunde DACH', licence: ['AT'] });
    assert.equal(db.get('SELECT active FROM customers WHERE id = ?', s.kunde.id).active, 0);
    assert.equal((await s.k.get('/ausgabe')).location, '/anmelden');
  } finally {
    await s.app.stop();
  }
});
