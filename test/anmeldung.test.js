import assert from 'node:assert/strict';
import test from 'node:test';
import { PASSWORD, addAdmin, addCustomer, startApp, visitor } from './helpers.js';

test('Ohne Anmeldung führt jede Seite zur Anmeldung', async () => {
  const app = await startApp();
  try {
    const v = visitor(app.url);
    for (const path of ['/', '/ausgabe', '/projekte/1', '/redaktion', '/redaktion/kunden', '/gibt-es-nicht']) {
      const r = await v.get(path);
      assert.equal(r.status, 302, path);
      assert.equal(r.location, '/anmelden', path);
    }
  } finally {
    await app.stop();
  }
});

test('Schutz-Header und Cookies sind gesetzt', async () => {
  const app = await startApp();
  try {
    const res = await fetch(`${app.url}/anmelden`);
    const csp = res.headers.get('content-security-policy');
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'/);
    assert.doesNotMatch(csp, /unsafe-inline/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.match(res.headers.getSetCookie()[0], /^pr_csrf=.+HttpOnly; SameSite=Lax/);
    const html = await res.text();
    assert.doesNotMatch(html, / style="/, 'keine Stile am Element, sonst greift der Schutz nicht');
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/, 'kein Skript direkt in der Seite');
  } finally {
    await app.stop();
  }
});

test('Anmeldung: falsches Passwort, unbekanntes Konto, dann richtig', async () => {
  const app = await startApp();
  try {
    const admin = await addAdmin(app.db);
    const v = visitor(app.url);

    const falsch = await v.login(admin.email, 'falsches-passwort');
    assert.equal(falsch.status, 401);
    assert.match(falsch.text, /E-Mail oder Passwort stimmt nicht/);

    const unbekannt = await v.login('niemand@test.example', PASSWORD);
    assert.equal(unbekannt.status, 401);
    assert.match(unbekannt.text, /E-Mail oder Passwort stimmt nicht/);

    const ok = await v.login(admin.email);
    assert.equal(ok.status, 303);
    assert.match(ok.headers.getSetCookie().join('\n'), /pr_session=.+HttpOnly; SameSite=Lax/);
    assert.equal((await v.get('/')).location, '/redaktion');
    assert.equal((await v.get('/redaktion')).status, 200);

    // In der Datenbank steht weder das Passwort noch das Sitzungs-Cookie im Klartext.
    const user = app.db.get('SELECT password_hash FROM users WHERE id = ?', admin.id);
    assert.match(user.password_hash, /^scrypt\$/);
    assert.equal(app.db.get('SELECT COUNT(*) AS n FROM sessions WHERE token_hash = ?', v.jar.get('pr_session')).n, 0);

    const raus = await v.post('/abmelden', {}, { from: '/redaktion' });
    assert.equal(raus.status, 303);
    assert.equal((await v.get('/redaktion')).location, '/anmelden');
  } finally {
    await app.stop();
  }
});

test('Formulare ohne gültiges Geheimnis werden abgelehnt', async () => {
  const app = await startApp();
  try {
    const admin = await addAdmin(app.db);
    const v = visitor(app.url);
    await v.login(admin.email);

    const ohne = await v.post('/redaktion/leser/schluessel', {}, { csrf: null });
    assert.equal(ohne.status, 403);
    const falsch = await v.post('/redaktion/leser/schluessel', {}, { csrf: 'x'.repeat(24) });
    assert.equal(falsch.status, 403);
    assert.equal(app.db.setting('ingest_hash'), null);

    const richtig = await v.post('/redaktion/leser/schluessel', {}, { from: '/redaktion/leser' });
    assert.equal(richtig.status, 200);
    assert.ok(app.db.setting('ingest_hash'));
  } finally {
    await app.stop();
  }
});

test('Nach acht Fehlversuchen ist die Anmeldung für das Konto gesperrt', async () => {
  const app = await startApp();
  try {
    const admin = await addAdmin(app.db);
    const v = visitor(app.url);
    for (let i = 0; i < 8; i += 1) assert.equal((await v.login(admin.email, `falsch-${i}-xxxxx`)).status, 401);
    const gesperrt = await v.login(admin.email);
    assert.equal(gesperrt.status, 429);
    assert.match(gesperrt.text, /Zu viele Versuche/);
  } finally {
    await app.stop();
  }
});

test('Einladung: Kunde anlegen, Passwort setzen, Radar einrichten', async () => {
  const app = await startApp();
  try {
    const admin = await addAdmin(app.db);
    const red = visitor(app.url);
    await red.login(admin.email);

    const angelegt = await red.post('/redaktion/kunden', {
      name: 'Neu & Söhne GmbH', segment: 'intralogistik', contact: 'Vera Vertrieb', email: 'vera@neu.example', licence: ['DE-BY', 'AT'],
    });
    assert.equal(angelegt.status, 200);
    assert.match(angelegt.text, /Neu &amp; Söhne GmbH/);
    const token = /http:\/\/test\.local\/einladung\/([\w-]+)/.exec(angelegt.text)?.[1];
    assert.ok(token, 'der Einladungslink steht auf der Seite');

    // Der Link steht nur als Hash in der Datenbank.
    const user = app.db.get("SELECT * FROM users WHERE email = 'vera@neu.example'");
    assert.equal(user.password_hash, null);
    assert.notEqual(user.invite_hash, token);

    const doppelt = await red.post('/redaktion/kunden', { name: 'Zweite Firma', email: 'VERA@neu.example' });
    assert.equal(doppelt.status, 422);
    assert.match(doppelt.text, /schon vergeben/);

    const kunde = visitor(app.url);
    assert.equal((await kunde.get(`/einladung/${token}`)).status, 200);
    const kurz = await kunde.post(`/einladung/${token}`, { password: 'kurz', password2: 'kurz' });
    assert.equal(kurz.status, 422);
    const ungleich = await kunde.post(`/einladung/${token}`, { password: 'ein-langes-passwort', password2: 'ein-anderes-passwort' });
    assert.equal(ungleich.status, 422);
    const gesetzt = await kunde.post(`/einladung/${token}`, { password: 'ein-langes-passwort', password2: 'ein-langes-passwort' });
    assert.equal(gesetzt.status, 303);

    assert.equal((await kunde.get('/')).location, '/ausgabe');
    assert.equal((await kunde.get('/ausgabe')).location, '/einrichtung');

    const draussen = await kunde.post('/einrichtung', { offer: 'Regale', buyers: 'Lagerleiter', regions: ['DE-HE'] });
    assert.equal(draussen.status, 422, 'Hessen liegt nicht im Lizenzgebiet');

    const fertig = await kunde.post('/einrichtung', {
      offer: 'Regale', buyers: 'Lagerleiter', regions: ['DE-BY'], min_area: '5.000', min_invest: '', watch: 'Muster Logistik GmbH\nBeispiel AG',
    });
    assert.equal(fertig.status, 303);
    assert.equal(fertig.location, '/ausgabe?m=eingerichtet');
    const c = app.db.get('SELECT * FROM customers WHERE id = ?', user.customer_id);
    assert.equal(c.setup_done, 1);
    assert.equal(c.min_area, 5000);
    assert.equal(c.min_invest, null);
    assert.equal(c.regions, '["DE-BY"]');
    assert.equal(app.db.get('SELECT COUNT(*) AS n FROM watchlist WHERE customer_id = ?', c.id).n, 2);
    assert.equal((await kunde.get('/ausgabe')).status, 200);

    // Der Link gilt nur einmal.
    assert.equal((await visitor(app.url).get(`/einladung/${token}`)).status, 410);
  } finally {
    await app.stop();
  }
});

test('Passwort ändern meldet überall ab', async () => {
  const app = await startApp();
  try {
    const k = await addCustomer(app.db, { name: 'Kunde A', email: 'a@test.example' });
    const v = visitor(app.url);
    await v.login(k.email);
    const falsch = await v.post('/radar/passwort', { current: 'stimmt-nicht', password: 'neues-passwort-1', password2: 'neues-passwort-1' }, { from: '/radar' });
    assert.equal(falsch.status, 422);
    const ok = await v.post('/radar/passwort', { current: PASSWORD, password: 'neues-passwort-1', password2: 'neues-passwort-1' }, { from: '/radar' });
    assert.equal(ok.status, 303);
    assert.equal(app.db.get('SELECT COUNT(*) AS n FROM sessions').n, 0);
    assert.equal((await v.login(k.email, PASSWORD)).status, 401);
    assert.equal((await v.login(k.email, 'neues-passwort-1')).status, 303);
  } finally {
    await app.stop();
  }
});
