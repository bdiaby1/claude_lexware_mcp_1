import assert from 'node:assert/strict';
import test from 'node:test';
import { REASONS } from '../src/core.js';
import { getCustomer, navCounts, saveFilter } from '../src/radar.js';
import { backTo } from '../src/routes-kunde.js';
import { addAdmin, addCustomer, closeEdition, publish, startApp, visitor } from './helpers.js';

async function szene() {
  const app = await startApp();
  const admin = await addAdmin(app.db);
  const alle = await addCustomer(app.db, { name: 'Kunde DACH', email: 'dach@test.example' });
  const bayern = await addCustomer(app.db, { name: 'Kunde Bayern', email: 'bayern@test.example', licence: ['DE-BY'] });
  const hessen = publish(app.db, admin.id, { company: 'Hessen Logistik GmbH', title: 'Lager in Hessen', region: 'DE-HE' });
  const muenchen = publish(app.db, admin.id, { company: 'Bayern Werk AG', title: 'Werk in Bayern', region: 'DE-BY', type: 'werk' });
  const edition = closeEdition(app.db, '2026-12-14');
  const wartet = publish(app.db, admin.id, { company: 'Spätere Firma GmbH', title: 'Noch nicht erschienen', region: 'DE-BY' });
  return { app, admin, alle, bayern, hessen, muenchen, edition, wartet };
}

test('Kunden sehen nur ihr Lizenzgebiet und nur abgeschlossene Ausgaben', async () => {
  const s = await szene();
  try {
    const a = visitor(s.app.url);
    await a.login(s.alle.email);
    const eingangA = (await a.get('/eingang')).text;
    assert.match(eingangA, /<b>2<\/b> zu prüfen/);
    assert.match(eingangA, /Lager in Hessen/);
    assert.match(eingangA, /Werk in Bayern/);
    assert.doesNotMatch(eingangA, /Noch nicht erschienen/);

    const b = visitor(s.app.url);
    await b.login(s.bayern.email);
    const eingangB = (await b.get('/eingang')).text;
    assert.match(eingangB, /<b>1<\/b> zu prüfen/);
    assert.match(eingangB, /Werk in Bayern/);
    assert.doesNotMatch(eingangB, /Hessen/);

    // Direkter Aufruf einer fremden oder unveröffentlichten Nummer: nicht gefunden.
    assert.equal((await b.get(`/projekte/${s.hessen.projectId}`)).status, 404);
    assert.equal((await b.get(`/projekte/${s.wartet.projectId}`)).status, 404);
    assert.equal((await a.get(`/projekte/${s.wartet.projectId}`)).status, 404);
    assert.equal((await b.get(`/projekte/${s.muenchen.projectId}`)).status, 200);
    assert.equal((await a.get(`/projekte/${s.hessen.projectId}`)).status, 200);

    // Jede Liste, auch mit dem Schalter "Ganzes Lizenzgebiet", und jede Excel-Liste bleiben in der Lizenz.
    const paths = ['/projekte', '/projekte?all=1', '/projekte?q=Hessen&all=1', `/ausgabe/${s.edition.id}`, `/ausgabe/${s.edition.id}/export.csv`,
      '/eingang/export.csv', '/eingang?zeige=aussortiert', '/meine-projekte', '/meine-projekte/export.csv', '/radar'];
    for (const path of paths) {
      const res = await b.get(path);
      assert.equal(res.status, 200, path);
      assert.doesNotMatch(res.text, /Hessen Logistik|Lager in Hessen|Noch nicht erschienen/, path);
    }
  } finally {
    await s.app.stop();
  }
});

test('Rollen sind getrennt: Kunde kommt nicht in die Redaktion, Redaktion nicht in den Kundenbereich', async () => {
  const s = await szene();
  try {
    const k = visitor(s.app.url);
    await k.login(s.alle.email);
    for (const path of ['/redaktion', '/redaktion/eingang', '/redaktion/kunden/1', `/redaktion/meldung/${s.wartet.eventId}`, '/redaktion/post/1/html']) {
      assert.equal((await k.get(path)).status, 404, path);
    }
    const versuch = await k.post('/redaktion/ausgaben', { date: '2026-12-21' }, { from: '/eingang' });
    assert.equal(versuch.status, 404);
    assert.equal(s.app.db.get('SELECT COUNT(*) AS n FROM editions').n, 1);

    const r = visitor(s.app.url);
    await r.login(s.admin.email);
    for (const path of ['/eingang', '/meine-projekte', '/ausgabe', '/radar', '/konnektor', `/projekte/${s.hessen.projectId}`]) {
      assert.equal((await r.get(path)).status, 404, path);
    }
    const fremd = await r.post(`/projekte/${s.hessen.projectId}/entscheidung`, { status: 'uebernommen' }, { from: '/redaktion' });
    assert.equal(fremd.status, 404);
    assert.equal(s.app.db.get('SELECT COUNT(*) AS n FROM decisions').n, 0);
  } finally {
    await s.app.stop();
  }
});

test('Persönlicher Filter: Größe und Gebiet, mit Schalter für das ganze Lizenzgebiet', async () => {
  const s = await szene();
  try {
    const gross = await addCustomer(s.app.db, {
      name: 'Kunde Groß', email: 'gross@test.example', filter: { min_area: 25000, regions: ['DE-HE'] },
    });
    publish(s.app.db, s.admin.id, { company: 'Riesen AG', title: 'Großes Lager', region: 'DE-HE', area_m2: 60000 });
    publish(s.app.db, s.admin.id, { company: 'Unbekannt GmbH', title: 'Lager ohne Größe', region: 'DE-HE', area_m2: null, invest_eur: null });
    closeEdition(s.app.db, '2026-12-21');

    const v = visitor(s.app.url);
    await v.login(gross.email);
    const eingang = (await v.get('/eingang')).text;
    assert.match(eingang, /Großes Lager/);
    assert.match(eingang, /60\.000 m² liegen über Ihrer Schwelle von 25\.000 m²\./);
    assert.match(eingang, /Lager ohne Größe/, 'unbekannte Größe bleibt drin');
    assert.match(eingang, /Die Größe ist noch nicht bekannt\./);
    // Der Satz "Neues Lager in Hessen." steht auf jeder Karte aus Hessen, deshalb zählt hier der Firmenname.
    assert.doesNotMatch(eingang, /Hessen Logistik GmbH/, '20.000 m² liegt unter der Schwelle');
    assert.doesNotMatch(eingang, /Bayern Werk AG/, 'Bayern liegt außerhalb des gewählten Gebiets');
    assert.doesNotMatch(eingang, /Noch nicht erschienen/);

    const archiv = (await v.get('/projekte')).text;
    assert.doesNotMatch(archiv, /Lager in Hessen/, '20.000 m² liegt unter der Schwelle');
    assert.doesNotMatch(archiv, /Werk in Bayern/, 'Bayern liegt außerhalb des gewählten Gebiets');
    const ganz = (await v.get('/projekte?all=1')).text;
    assert.match(ganz, /Lager in Hessen/);
    assert.match(ganz, /Werk in Bayern/);
  } finally {
    await s.app.stop();
  }
});

test('Wunschkunden: Teil des Suchprofils, der Treffer liegt im Eingang oben', async () => {
  const s = await szene();
  try {
    const v = visitor(s.app.url);
    await v.login(s.alle.email);
    // Die eigene Seite gibt es nicht mehr. Die alte Adresse führt ins Suchprofil.
    assert.equal((await v.get('/wunschliste')).location, '/radar#wunschkunden');

    const vorher = (await v.get('/eingang')).text;
    assert.ok(vorher.indexOf('Hessen Logistik GmbH') < vorher.indexOf('Bayern Werk AG'), 'ohne Wunschkunde bleibt die Reihenfolge des Archivs');

    const add = await v.post('/wunschliste', { watch: 'Bayern Werk\nBayern Werk AG\n\nNoch Keine Firma GmbH' }, { from: '/radar' });
    assert.equal(add.status, 303);
    assert.equal(add.location, '/radar?m=wunschliste#wunschkunden');
    const rows = s.app.db.all('SELECT * FROM watchlist WHERE customer_id = ?', s.alle.id);
    assert.equal(rows.length, 2, 'gleiche Firma in zwei Schreibweisen zählt einmal');

    const profil = (await v.get('/radar?m=wunschliste')).text;
    assert.match(profil, /Ihre Wunschkunden/);
    assert.match(profil, /2 von 2\.000/);
    assert.match(profil, /Bayern Werk/);
    assert.match(profil, /Noch Keine Firma GmbH/);
    assert.match(profil, /1 Projekt Ihrer Wunschkunden ansehen/);
    assert.match(profil, /Ihre Wunschkunden sind gespeichert\./);

    const eingang = (await v.get('/eingang')).text;
    assert.ok(eingang.indexOf('Bayern Werk AG') < eingang.indexOf('Hessen Logistik GmbH'), 'der Treffer steht oben');
    assert.match(eingang, /Die Firma ist Ihr Wunschkunde\./);
    const nur = (await v.get('/eingang?wunsch=1')).text;
    assert.match(nur, /<b>1<\/b> von 2 zu prüfen/);
    assert.match(nur, /Werk in Bayern/);
    assert.doesNotMatch(nur, /Lager in Hessen/);
    assert.doesNotMatch((await v.get('/eingang/export.csv?wunsch=1')).text, /Lager in Hessen/);

    // Ein anderer Kunde kann den Eintrag nicht löschen.
    const b = visitor(s.app.url);
    await b.login(s.bayern.email);
    await b.post(`/wunschliste/${rows[0].id}/entfernen`, {}, { from: '/radar' });
    assert.equal(s.app.db.get('SELECT COUNT(*) AS n FROM watchlist WHERE customer_id = ?', s.alle.id).n, 2);

    const weg = await v.post(`/wunschliste/${rows[0].id}/entfernen`, {}, { from: '/radar' });
    assert.equal(weg.location, '/radar?m=wunschliste#wunschkunden');
    assert.equal(s.app.db.get('SELECT COUNT(*) AS n FROM watchlist WHERE customer_id = ?', s.alle.id).n, 1);
    const leer = await v.post('/wunschliste/leeren', {}, { from: '/radar' });
    assert.equal(leer.location, '/radar?m=geleert#wunschkunden');
    assert.equal(s.app.db.get('SELECT COUNT(*) AS n FROM watchlist WHERE customer_id = ?', s.alle.id).n, 0);
    const leerSeite = (await v.get('/radar?m=geleert')).text;
    assert.match(leerSeite, /0 von 2\.000/);
    assert.match(leerSeite, /Alle Wunschkunden sind entfernt\./);
  } finally {
    await s.app.stop();
  }
});

test('Entscheiden: übernehmen, aussortieren mit Grund und zurückholen', async () => {
  const s = await szene();
  try {
    const { db } = s.app;
    const v = visitor(s.app.url);
    await v.login(s.alle.email);
    const hessen = s.hessen.projectId;
    const bayern = s.muenchen.projectId;
    const zahlen = () => navCounts(db, getCustomer(db, s.alle.id));
    assert.deepEqual(zahlen(), { open: 2, taken: 0 });

    // Übernehmen: das Projekt wandert zu "Meine Projekte". Im Eingang bleibt an seiner Stelle eine Zeile.
    const nimm = await v.post(`/projekte/${hessen}/entscheidung`, { status: 'uebernommen', zurueck: '/eingang?zone=now' }, { from: '/eingang' });
    assert.equal(nimm.status, 303);
    assert.equal(nimm.location, `/eingang?zone=now&p=${hessen}#p${hessen}`);
    const danach = (await v.get(`/eingang?zone=now&p=${hessen}`)).text;
    assert.match(danach, /<b>Übernommen\.<\/b> Lager in Hessen liegt jetzt unter/);
    assert.match(danach, /Rückgängig/);
    assert.match(danach, /<b>1<\/b> von 1 zu prüfen/);
    assert.deepEqual(zahlen(), { open: 1, taken: 1 });
    const row = db.get('SELECT * FROM decisions');
    assert.equal(row.status, 'uebernommen');
    assert.equal(row.customer_id, s.alle.id);
    assert.ok(row.user_id);

    const meine = (await v.get('/meine-projekte')).text;
    assert.match(meine, /<b>1<\/b> übernommen/);
    assert.match(meine, /Lager in Hessen/);
    assert.match(meine, /Übernommen am \d\d\.\d\d\.\d{4}/);
    assert.doesNotMatch(meine, /Werk in Bayern/);
    const ohne = (await v.get('/eingang')).text;
    assert.doesNotMatch(ohne, /Lager in Hessen/);
    assert.match((await v.get(`/projekte/${hessen}`)).text, /Übernommen am/);
    assert.match((await v.get('/projekte')).text, /Übernommen/);

    // Excel: jede Liste lädt genau das, was sie zeigt.
    const meineCsv = await v.get('/meine-projekte/export.csv');
    assert.match(meineCsv.headers.get('content-disposition'), /projektradar-meine-projekte-\d{4}-\d\d-\d\d\.csv/);
    assert.match(meineCsv.text, /Lager in Hessen/);
    assert.doesNotMatch(meineCsv.text, /Werk in Bayern/);
    const eingangCsv = await v.get('/eingang/export.csv');
    assert.match(eingangCsv.headers.get('content-disposition'), /projektradar-eingang-\d{4}-\d\d-\d\d\.csv/);
    assert.match(eingangCsv.text, /Werk in Bayern/);
    assert.doesNotMatch(eingangCsv.text, /Lager in Hessen/);

    // Aussortieren: erst ohne Grund, der Grund kommt mit einem zweiten Klick.
    const raus = await v.post(`/projekte/${bayern}/entscheidung`, { status: 'aussortiert', zurueck: '/eingang' }, { from: '/eingang' });
    assert.equal(raus.location, `/eingang?p=${bayern}#p${bayern}`);
    const zeile = (await v.get(`/eingang?p=${bayern}`)).text;
    assert.match(zeile, /<b>Aussortiert\.<\/b> Werk in Bayern/);
    assert.match(zeile, /Warum\?/);
    for (const label of Object.values(REASONS)) assert.ok(zeile.includes(label), label);
    assert.match(zeile, /<b>0<\/b> zu prüfen/);
    await v.post(`/projekte/${bayern}/entscheidung`, { status: 'aussortiert', grund: 'spaet', zurueck: '/eingang' }, { from: '/eingang' });
    assert.equal(db.get('SELECT reason FROM decisions WHERE project_id = ?', bayern).reason, 'spaet');
    assert.match((await v.get(`/eingang?p=${bayern}`)).text, /Grund: Zu spät\. Danke für die Angabe\./);
    // Ein erfundener Grund wird nicht gespeichert.
    await v.post(`/projekte/${bayern}/entscheidung`, { status: 'aussortiert', grund: '<script>', zurueck: '/eingang' }, { from: '/eingang' });
    assert.equal(db.get('SELECT reason FROM decisions WHERE project_id = ?', bayern).reason, '');

    const aussortiert = (await v.get('/eingang?zeige=aussortiert')).text;
    assert.match(aussortiert, /<b>1<\/b> aussortiert/);
    assert.match(aussortiert, /Werk in Bayern/);
    assert.match(aussortiert, /Zurück in den Eingang/);
    assert.match((await v.get('/eingang/export.csv?zeige=aussortiert')).headers.get('content-disposition'), /projektradar-aussortiert-/);
    assert.match((await v.get('/eingang')).text, /Alles geprüft\./);

    // Die Entscheidung gilt nur für diesen Kunden.
    const b = visitor(s.app.url);
    await b.login(s.bayern.email);
    assert.match((await b.get('/eingang')).text, /<b>1<\/b> zu prüfen/);

    // Zurückholen: die Entscheidung ist weg, das Projekt liegt wieder im Eingang.
    const zurueck = await v.post(`/projekte/${bayern}/entscheidung`, { status: '', zurueck: '/eingang?zeige=aussortiert' }, { from: '/eingang' });
    assert.equal(zurueck.location, `/eingang?zeige=aussortiert&p=${bayern}#p${bayern}`);
    assert.match((await v.get(`/eingang?zeige=aussortiert&p=${bayern}`)).text, /<b>Zurück im Eingang\.<\/b> Werk in Bayern/);
    assert.equal(db.get('SELECT COUNT(*) AS n FROM decisions WHERE project_id = ?', bayern).n, 0);
    assert.deepEqual(zahlen(), { open: 1, taken: 1 });

    // Von der Seite des Projekts aus geht es dorthin zurück.
    const vonSeite = await v.post(`/projekte/${hessen}/entscheidung`, { status: '', zurueck: `/projekte/${hessen}` }, { from: `/projekte/${hessen}` });
    assert.equal(vonSeite.location, `/projekte/${hessen}`);
    assert.deepEqual(zahlen(), { open: 2, taken: 0 });
  } finally {
    await s.app.stop();
  }
});

test('Entscheiden: nur im eigenen Gebiet, nur Veröffentlichtes, nur bekannte Antworten', async () => {
  const s = await szene();
  try {
    const { db } = s.app;
    const b = visitor(s.app.url);
    await b.login(s.bayern.email);
    const post = (id, fields, opt = { from: '/eingang' }) => b.post(`/projekte/${id}/entscheidung`, fields, opt);

    assert.equal((await post(s.hessen.projectId, { status: 'uebernommen' })).status, 404, 'außerhalb der Lizenz');
    assert.equal((await post(s.wartet.projectId, { status: 'uebernommen' })).status, 404, 'noch nicht erschienen');
    assert.equal((await post(99999, { status: 'uebernommen' })).status, 404);
    assert.equal((await post(s.muenchen.projectId, { status: 'gekauft' })).status, 404, 'unbekannte Antwort');
    assert.equal((await post(s.muenchen.projectId, { status: 'uebernommen' }, { csrf: null })).status, 403, 'ohne Formular-Geheimnis');
    assert.equal(db.get('SELECT COUNT(*) AS n FROM decisions').n, 0);

    // Das Ziel nach der Entscheidung bleibt in der App.
    for (const ziel of ['https://boese.example/', '//boese.example/eingang', '/redaktion', '/logout', '/abmelden', 'javascript:alert(1)', '']) {
      const res = await post(s.muenchen.projectId, { status: 'uebernommen', zurueck: ziel });
      assert.equal(res.status, 303, ziel);
      assert.equal(res.location, `/eingang?p=${s.muenchen.projectId}#p${s.muenchen.projectId}`, ziel);
    }
    assert.equal(db.get('SELECT COUNT(*) AS n FROM decisions').n, 1, 'eine Entscheidung je Kunde und Projekt');

    assert.equal(backTo('/meine-projekte', 7), '/meine-projekte?p=7#p7');
    assert.equal(backTo('/ausgabe/3', 7), '/ausgabe/3?p=7#p7');
    assert.equal(backTo('/eingang?zone=now&m=eingerichtet&p=4', 7), '/eingang?zone=now&p=7#p7');
    assert.equal(backTo('/projekte/7', 7), '/projekte/7');
    assert.equal(backTo('/projekte', 7), '/eingang?p=7#p7');
    assert.equal(backTo('/eingang/export.csv', 7), '/eingang?p=7#p7');

    // Ein Kunde ohne Zugang entscheidet nichts.
    const fremd = visitor(s.app.url);
    const ohne = await fremd.post(`/projekte/${s.muenchen.projectId}/entscheidung`, { status: 'aussortiert' }, { from: '/login' });
    assert.equal(ohne.location, '/login');
    assert.equal(db.get('SELECT status FROM decisions').status, 'uebernommen');
  } finally {
    await s.app.stop();
  }
});

test('Übernommene Projekte bleiben, auch wenn das Suchprofil enger wird oder das Gebiet schrumpft', async () => {
  const s = await szene();
  try {
    const { db } = s.app;
    const v = visitor(s.app.url);
    await v.login(s.alle.email);
    await v.post(`/projekte/${s.hessen.projectId}/entscheidung`, { status: 'uebernommen' }, { from: '/eingang' });

    // Engeres Suchprofil: das übernommene Projekt bleibt in "Meine Projekte", im Eingang liegt nur noch, was passt.
    saveFilter(db, s.alle.id, { offer: 'Lagertechnik', buyers: 'Betreiber', regions: ['DE-BY'], types: [], min_area: 50000, min_invest: null });
    assert.match((await v.get('/meine-projekte')).text, /Lager in Hessen/);
    assert.match((await v.get('/meine-projekte')).text, /Es liegt außerhalb Ihres Suchprofils\./);
    assert.match((await v.get('/eingang')).text, /Alles geprüft\./);

    // Kleineres Lizenzgebiet: was außerhalb liegt, ist auch als übernommenes Projekt nicht mehr zu sehen.
    db.run('UPDATE customers SET licence = ?, regions = ? WHERE id = ?', '["DE-BY"]', '[]', s.alle.id);
    const meine = (await v.get('/meine-projekte')).text;
    assert.doesNotMatch(meine, /Lager in Hessen/);
    assert.match(meine, /Sie haben noch kein Projekt übernommen\./);
    assert.equal((await v.get(`/projekte/${s.hessen.projectId}`)).status, 404);
    assert.doesNotMatch((await v.get('/meine-projekte/export.csv')).text, /Lager in Hessen/);
  } finally {
    await s.app.stop();
  }
});

test('Eingaben werden als Text gezeigt, nie als Code ausgeführt', async () => {
  const s = await szene();
  try {
    publish(s.app.db, s.admin.id, {
      company: '<img src=x onerror=alert(1)> GmbH', title: '<script>alert(1)</script>', region: 'DE-HE',
      text: '"><svg onload=alert(1)>', summary: '</textarea><script>x</script>',
    });
    closeEdition(s.app.db, '2026-12-21');
    const v = visitor(s.app.url);
    await v.login(s.alle.email);
    await v.post('/wunschliste', { watch: '<b onmouseover=alert(1)>Firma</b>' }, { from: '/radar' });
    const p = s.app.db.get("SELECT id FROM projects WHERE title LIKE '<script>%'").id;
    const pruefe = async (paths) => {
      for (const path of paths) {
        const res = await v.get(path);
        assert.equal(res.status, 200, path);
        assert.doesNotMatch(res.text, /<script>alert|<script>x|<img src=x|<svg onload|<b onmouseover/, path);
      }
    };
    await pruefe(['/eingang', '/projekte', `/projekte/${p}`, '/radar', '/ausgabe/2']);
    assert.match((await v.get('/eingang')).text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match((await v.get('/radar')).text, /&lt;b onmouseover=alert\(1\)&gt;Firma&lt;\/b&gt;/);
    // Auch die Zeile nach einer Entscheidung und die Liste der übernommenen Projekte zeigen nur Text.
    await v.post(`/projekte/${p}/entscheidung`, { status: 'aussortiert', zurueck: '/eingang?zone="><script>alert(1)</script>' }, { from: '/eingang' });
    await pruefe([`/eingang?p=${p}`, '/eingang?zeige=aussortiert', '/eingang?zone="><script>alert(1)</script>']);
    await v.post(`/projekte/${p}/entscheidung`, { status: 'uebernommen' }, { from: '/eingang' });
    await pruefe([`/eingang?p=${p}`, '/meine-projekte', `/meine-projekte?p=${p}`]);
  } finally {
    await s.app.stop();
  }
});

test('Excel-Liste: lesbar für Excel und ohne Formel-Falle', async () => {
  const s = await szene();
  try {
    publish(s.app.db, s.admin.id, { company: '=HYPERLINK("http://x")', title: 'Titel mit; Semikolon und "Zitat"', region: 'DE-HE' });
    const ed = closeEdition(s.app.db, '2026-12-21');
    const v = visitor(s.app.url);
    await v.login(s.alle.email);
    const res = await v.get(`/ausgabe/${ed.id}/export.csv`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/csv/);
    assert.match(res.headers.get('content-disposition'), /projektradar-2026-12-21\.csv/);
    assert.ok(res.text.startsWith('"Firma";"Projekt";"Zeitpunkt"') || res.text.startsWith('\uFEFF"Firma";"Projekt";"Zeitpunkt"'));
    assert.match(res.text, /"'=HYPERLINK\(""http:\/\/x""\)"/);
    assert.match(res.text, /"Titel mit; Semikolon und ""Zitat"""/);
  } finally {
    await s.app.stop();
  }
});

test('Abgeschalteter Kunde verliert den Zugang sofort', async () => {
  const s = await szene();
  try {
    const v = visitor(s.app.url);
    await v.login(s.alle.email);
    assert.equal((await v.get('/eingang')).status, 200);
    s.app.db.run('UPDATE customers SET active = 0 WHERE id = ?', s.alle.id);
    const r = await v.get('/eingang');
    assert.equal(r.status, 403);
    assert.match(r.text, /Ihr Zugang ist abgeschaltet/);
    assert.equal((await v.get('/eingang')).location, '/login');
  } finally {
    await s.app.stop();
  }
});
