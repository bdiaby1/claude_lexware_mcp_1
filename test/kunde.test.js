import assert from 'node:assert/strict';
import test from 'node:test';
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
    const ausgabeA = (await a.get('/ausgabe')).text;
    assert.match(ausgabeA, /Lager in Hessen/);
    assert.match(ausgabeA, /Werk in Bayern/);
    assert.doesNotMatch(ausgabeA, /Noch nicht erschienen/);

    const b = visitor(s.app.url);
    await b.login(s.bayern.email);
    const ausgabeB = (await b.get('/ausgabe')).text;
    assert.match(ausgabeB, /Werk in Bayern/);
    assert.doesNotMatch(ausgabeB, /Hessen/);

    // Direkter Aufruf einer fremden oder unveröffentlichten Nummer: nicht gefunden.
    assert.equal((await b.get(`/projekte/${s.hessen.projectId}`)).status, 404);
    assert.equal((await b.get(`/projekte/${s.wartet.projectId}`)).status, 404);
    assert.equal((await a.get(`/projekte/${s.wartet.projectId}`)).status, 404);
    assert.equal((await b.get(`/projekte/${s.muenchen.projectId}`)).status, 200);
    assert.equal((await a.get(`/projekte/${s.hessen.projectId}`)).status, 200);

    // Archiv, auch mit dem Schalter "Ganzes Lizenzgebiet", und die Excel-Liste bleiben in der Lizenz.
    for (const path of ['/projekte', '/projekte?all=1', '/projekte?q=Hessen&all=1', `/ausgabe/${s.edition.id}/export.csv`, '/wunschliste']) {
      const text = (await b.get(path)).text;
      assert.doesNotMatch(text, /Hessen Logistik|Lager in Hessen|Noch nicht erschienen/, path);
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
    const versuch = await k.post('/redaktion/ausgaben', { date: '2026-12-21' }, { from: '/ausgabe' });
    assert.equal(versuch.status, 404);
    assert.equal(s.app.db.get('SELECT COUNT(*) AS n FROM editions').n, 1);

    const r = visitor(s.app.url);
    await r.login(s.admin.email);
    assert.equal((await r.get('/ausgabe')).status, 404);
    assert.equal((await r.get('/konnektor')).status, 404);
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
    const ausgabe = (await v.get('/ausgabe')).text;
    assert.match(ausgabe, /Großes Lager/);
    assert.match(ausgabe, /Lager ohne Größe/, 'unbekannte Größe bleibt drin');
    assert.doesNotMatch(ausgabe, /Noch nicht erschienen/);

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

test('Wunschliste: hinzufügen, Treffer oben in der Ausgabe, entfernen', async () => {
  const s = await szene();
  try {
    const v = visitor(s.app.url);
    await v.login(s.alle.email);
    const add = await v.post('/wunschliste', { watch: 'Bayern Werk\nBayern Werk AG\n\nNoch Keine Firma GmbH' });
    assert.equal(add.status, 303);
    const rows = s.app.db.all('SELECT * FROM watchlist WHERE customer_id = ?', s.alle.id);
    assert.equal(rows.length, 2, 'gleiche Firma in zwei Schreibweisen zählt einmal');

    const seite = (await v.get('/wunschliste')).text;
    assert.match(seite, /Werk in Bayern/);
    const ausgabe = (await v.get('/ausgabe')).text;
    assert.match(ausgabe, /Ihre Wunschkunden in dieser Woche/);
    assert.ok(ausgabe.indexOf('Werk in Bayern') < ausgabe.indexOf('Lager in Hessen'), 'der Treffer steht oben');

    // Ein anderer Kunde kann den Eintrag nicht löschen.
    const b = visitor(s.app.url);
    await b.login(s.bayern.email);
    await b.post(`/wunschliste/${rows[0].id}/entfernen`, {}, { from: '/wunschliste' });
    assert.equal(s.app.db.get('SELECT COUNT(*) AS n FROM watchlist WHERE customer_id = ?', s.alle.id).n, 2);

    await v.post(`/wunschliste/${rows[0].id}/entfernen`, {}, { from: '/wunschliste' });
    assert.equal(s.app.db.get('SELECT COUNT(*) AS n FROM watchlist WHERE customer_id = ?', s.alle.id).n, 1);
    await v.post('/wunschliste/leeren', {}, { from: '/wunschliste' });
    assert.equal(s.app.db.get('SELECT COUNT(*) AS n FROM watchlist WHERE customer_id = ?', s.alle.id).n, 0);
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
    await v.post('/wunschliste', { watch: '<b onmouseover=alert(1)>Firma</b>' });
    const p = s.app.db.get("SELECT id FROM projects WHERE title LIKE '<script>%'").id;
    for (const path of ['/ausgabe', '/projekte', `/projekte/${p}`, '/wunschliste']) {
      const text = (await v.get(path)).text;
      assert.doesNotMatch(text, /<script>alert|<img src=x|<svg onload|<b onmouseover/, path);
    }
    assert.match((await v.get('/ausgabe')).text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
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
    assert.equal((await v.get('/ausgabe')).status, 200);
    s.app.db.run('UPDATE customers SET active = 0 WHERE id = ?', s.alle.id);
    const r = await v.get('/ausgabe');
    assert.equal(r.status, 403);
    assert.match(r.text, /Ihr Zugang ist abgeschaltet/);
    assert.equal((await v.get('/ausgabe')).location, '/anmelden');
  } finally {
    await s.app.stop();
  }
});
