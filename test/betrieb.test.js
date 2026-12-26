// Betrieb im Internet: Einstellungen, Ersteinrichtung, Beispieldaten ohne Passwort, sichere Cookies.

import assert from 'node:assert/strict';
import test from 'node:test';
import { createMovedApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { loadConfig } from '../src/config.js';
import { DEMO_ADMIN, DEMO_KUNDE, isFresh, seedDemo } from '../src/demo.js';
import { PASSWORD, addAdmin, startApp, visitor } from './helpers.js';

const TOKEN = 'einrichtung-0123456789-abcdefghij-XYZ';
const PATH = `/ersteinrichtung/${TOKEN}`;
const KONTO = { name: 'Erste Redaktion', email: 'Erste@Redaktion.example', password: PASSWORD, password2: PASSWORD };
const admins = (db) => db.get("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").n;

test('Einstellungen: Port, Datenordner, Proxy, Schlüssel und Beispieldaten', () => {
  assert.equal(loadConfig({}).port, 3000);
  assert.equal(loadConfig({ PORT: '8080' }).port, 8080);
  assert.equal(loadConfig({ PORT: '8080' }).baseUrl, 'http://localhost:8080');
  // Ein Socket-Pfad statt einer Nummer bleibt, wie er ist.
  assert.equal(loadConfig({ PORT: '/tmp/app.sock' }).port, '/tmp/app.sock');
  assert.equal(loadConfig({ PORT: '/tmp/app.sock' }).baseUrl, 'http://localhost:3000');

  // Im Betrieb muss der Datenordner ausdrücklich gesetzt sein.
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /DATA_DIR/);
  const prod = loadConfig({ NODE_ENV: 'production', DATA_DIR: '/srv/daten', BASE_URL: 'https://radar.example/' });
  assert.equal(prod.production, true);
  assert.equal(prod.dataDir, '/srv/daten');
  assert.equal(prod.baseUrl, 'https://radar.example');
  assert.equal(prod.trustProxy, 1);

  assert.equal(loadConfig({}).trustProxy, 0);
  assert.equal(loadConfig({ NODE_ENV: 'production', DATA_DIR: '/srv/daten', TRUST_PROXY: '2' }).trustProxy, 2);
  assert.equal(loadConfig({ TRUST_PROXY: 'viele' }).trustProxy, 0);
  assert.equal(loadConfig({ TRUST_PROXY: '-1' }).trustProxy, 0);

  // Ein kurzer Schlüssel gilt nicht.
  assert.equal(loadConfig({}).setupToken, '');
  assert.equal(loadConfig({}).setupTokenTooShort, false);
  assert.equal(loadConfig({ SETUP_TOKEN: 'admin' }).setupToken, '');
  assert.equal(loadConfig({ SETUP_TOKEN: 'admin' }).setupTokenTooShort, true);
  assert.equal(loadConfig({ SETUP_TOKEN: ` ${TOKEN} ` }).setupToken, TOKEN);

  assert.equal(loadConfig({ DEMO_DATA: '1' }).demoData, true);
  assert.equal(loadConfig({ DEMO_DATA: 'ja' }).demoData, false);
  assert.equal(loadConfig({}).demoData, false);
});

test('Ersteinrichtung: ohne Schlüssel und mit falschem Schlüssel bleibt sie zu', async () => {
  const zu = await startApp();
  try {
    const v = visitor(zu.url);
    assert.equal((await v.get(PATH)).status, 410);
    assert.equal((await v.post(PATH, KONTO, { from: '/anmelden' })).status, 410);
    assert.equal(admins(zu.db), 0);
  } finally {
    await zu.stop();
  }

  const app = await startApp({ setupToken: TOKEN });
  try {
    const v = visitor(app.url);
    for (const falsch of ['falsch', `${TOKEN}x`, TOKEN.slice(0, -1), TOKEN.toUpperCase()]) {
      assert.equal((await v.get(`/ersteinrichtung/${falsch}`)).status, 410, falsch);
      assert.equal((await v.post(`/ersteinrichtung/${falsch}`, KONTO, { from: '/anmelden' })).status, 410, falsch);
    }
    assert.equal(admins(app.db), 0);

    const offen = await v.get(PATH);
    assert.equal(offen.status, 200);
    assert.match(offen.text, /Ersteinrichtung/);
    assert.match(offen.text, new RegExp(`action="${PATH}"`));
  } finally {
    await app.stop();
  }
});

test('Ersteinrichtung: legt genau ein Konto an und gilt danach nie wieder', async () => {
  const app = await startApp({ setupToken: TOKEN });
  try {
    const v = visitor(app.url);

    // Ohne das Geheimnis des Formulars geht nichts.
    assert.equal((await v.post(PATH, KONTO, { csrf: null })).status, 403);

    const ohneName = await v.post(PATH, { ...KONTO, name: ' ' });
    assert.equal(ohneName.status, 422);
    assert.match(ohneName.text, /Bitte geben Sie Ihren Namen an/);

    const keineAdresse = await v.post(PATH, { ...KONTO, email: 'keine-adresse' });
    assert.equal(keineAdresse.status, 422);
    assert.match(keineAdresse.text, /gültige E-Mail-Adresse/);
    assert.match(keineAdresse.text, /value="Erste Redaktion"/, 'der Name bleibt im Formular stehen');

    const zuKurz = await v.post(PATH, { ...KONTO, password: 'kurz', password2: 'kurz' });
    assert.equal(zuKurz.status, 422);
    assert.match(zuKurz.text, /mindestens 8 Zeichen/);
    assert.match(zuKurz.text, /minlength="8"/, 'das Formular nennt dieselbe Länge wie die Prüfung');
    assert.match(zuKurz.text, /Mindestens 8 Zeichen\./);

    const ungleich = await v.post(PATH, { ...KONTO, password2: 'ein-anderes-passwort-1' });
    assert.equal(ungleich.status, 422);
    assert.match(ungleich.text, /nicht gleich/);
    assert.doesNotMatch(ungleich.text, new RegExp(PASSWORD), 'das Passwort steht nie wieder in der Seite');
    assert.equal(admins(app.db), 0);

    const ok = await v.post(PATH, KONTO);
    assert.equal(ok.status, 303);
    assert.equal(ok.location, '/redaktion');
    const user = app.db.get('SELECT * FROM users');
    assert.equal(user.role, 'admin');
    assert.equal(user.email, 'erste@redaktion.example');
    assert.equal(user.name, 'Erste Redaktion');
    assert.match(user.password_hash, /^scrypt\$/);
    assert.doesNotMatch(JSON.stringify(user), new RegExp(PASSWORD));
    assert.equal((await v.get('/redaktion')).status, 200);

    // Danach ist der Link für immer zu, auch mit dem richtigen Schlüssel.
    const fremd = visitor(app.url);
    assert.equal((await fremd.get(PATH)).status, 410);
    const zweite = await fremd.post(PATH, { ...KONTO, email: 'zweite@redaktion.example' }, { from: '/anmelden' });
    assert.equal(zweite.status, 410);
    assert.equal(admins(app.db), 1);
    assert.equal((await fremd.get('/redaktion')).location, '/anmelden');

    // Das neue Konto meldet sich ganz normal an.
    const neu = visitor(app.url);
    const login = await neu.login('erste@redaktion.example');
    assert.equal(login.status, 303);
    assert.equal((await neu.get('/redaktion')).status, 200);
  } finally {
    await app.stop();
  }
});

test('Ersteinrichtung: zwei gleichzeitige Aufrufe ergeben nur ein Konto', async () => {
  const app = await startApp({ setupToken: TOKEN });
  try {
    const a = visitor(app.url);
    const b = visitor(app.url);
    const results = await Promise.all([
      a.post(PATH, KONTO),
      b.post(PATH, { ...KONTO, email: 'zweite@redaktion.example' }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [303, 410]);
    assert.equal(admins(app.db), 1);
  } finally {
    await app.stop();
  }
});

test('Ersteinrichtung: gibt es schon eine Redaktion, bleibt der Link zu', async () => {
  const app = await startApp({ setupToken: TOKEN });
  try {
    await addAdmin(app.db);
    const v = visitor(app.url);
    assert.equal((await v.get(PATH)).status, 410);
    assert.equal((await v.post(PATH, KONTO, { from: '/anmelden' })).status, 410);
    assert.equal(admins(app.db), 1);
  } finally {
    await app.stop();
  }
});

test('Beispieldaten ohne Passwort: niemand kann sich anmelden, bis die Redaktion eingerichtet ist', async () => {
  const app = await startApp({ setupToken: TOKEN });
  try {
    assert.equal(isFresh(app.db), true);
    const out = seedDemo(app.db, { baseUrl: app.config.baseUrl });
    assert.equal(out.connectorToken, null);
    assert.equal(isFresh(app.db), false);
    assert.throws(() => seedDemo(app.db, { baseUrl: app.config.baseUrl }), /nicht leer/);

    const n = (sql) => app.db.get(sql).n;
    assert.equal(n("SELECT COUNT(*) AS n FROM users WHERE password_hash LIKE 'scrypt%'"), 0, 'kein Konto hat ein nutzbares Passwort');
    assert.equal(n('SELECT COUNT(*) AS n FROM users WHERE invite_hash IS NOT NULL'), 0);
    assert.equal(n('SELECT COUNT(*) AS n FROM customers WHERE mcp_token_hash IS NOT NULL'), 0);
    assert.equal(admins(app.db), 0);
    assert.equal(n('SELECT COUNT(*) AS n FROM editions'), 3);
    assert.equal(n("SELECT COUNT(*) AS n FROM events WHERE status = 'entwurf'"), 3);
    assert.equal(n("SELECT COUNT(*) AS n FROM events WHERE status = 'freigegeben' AND edition_id IS NULL"), 2);
    assert.equal(n('SELECT COUNT(*) AS n FROM outbox'), 3, 'je Ausgabe eine Mail an den ersten Beispielkunden');
    assert.equal(app.db.setting('demo'), '1');

    // Kein Demo-Konto hat ein Passwort. Auch das Test-Passwort öffnet nichts.
    const v = visitor(app.url);
    assert.equal((await v.login(DEMO_KUNDE)).status, 401);
    assert.equal((await v.login(DEMO_ADMIN)).status, 401);

    // Eine Adresse, die es schon gibt, nimmt die Ersteinrichtung nicht.
    const vergeben = await v.post(PATH, { ...KONTO, email: DEMO_KUNDE });
    assert.equal(vergeben.status, 422);
    assert.match(vergeben.text, /schon vergeben/);

    // Die Redaktion richtet sich ein und sieht die Beispieldaten samt Hinweis.
    assert.equal((await v.post(PATH, KONTO)).status, 303);
    const start = await v.get('/redaktion');
    assert.equal(start.status, 200);
    assert.match(start.text, /Demo-Daten\. Alle Projekte, Firmen und Quellen sind erfunden\./);
    assert.match((await v.get('/redaktion/eingang')).text, /Neues Hochregallager, 11\.000 m²/);

    // Für die Sicht des Kunden erzeugt die Redaktion einen Einladungslink.
    const kunde = app.db.get('SELECT id, customer_id FROM users WHERE email = ?', DEMO_KUNDE);
    const seite = await v.post(`/redaktion/kunden/${kunde.customer_id}/einladung`, { user: kunde.id }, { from: `/redaktion/kunden/${kunde.customer_id}` });
    assert.equal(seite.status, 200);
    const link = /value="http:\/\/test\.local(\/einladung\/[\w-]+)"/.exec(seite.text)?.[1];
    assert.ok(link, 'der Einladungslink steht in der Seite');

    const gast = visitor(app.url);
    const gesetzt = await gast.post(link, { password: PASSWORD, password2: PASSWORD });
    assert.equal(gesetzt.status, 303);
    // Die alte Startseite führt weiter in den Eingang.
    assert.equal((await gast.get('/ausgabe')).location, '/eingang');
    const eingang = await gast.get('/eingang');
    assert.equal(eingang.status, 200);
    assert.match(eingang.text, /zu prüfen/);
    assert.match(eingang.text, /Woche vom 21\.12\.2026/);
    assert.match(eingang.text, /Logistikzentrum mit Kühlbereich/);
    assert.equal((await gast.get('/redaktion')).status, 404, 'die Redaktion bleibt für Kunden unsichtbar');
  } finally {
    await app.stop();
  }
});

test('Beispieldaten mit Passwort: beide Konten zum Ausprobieren können sich anmelden', async () => {
  const app = await startApp();
  try {
    const { connectorToken } = seedDemo(app.db, { baseUrl: app.config.baseUrl, passwordHash: await hashPassword(PASSWORD) });
    assert.match(connectorToken, /^pr_/);
    assert.equal(admins(app.db), 1);
    for (const [email, ziel] of [[DEMO_ADMIN, '/redaktion'], [DEMO_KUNDE, '/eingang']]) {
      const v = visitor(app.url);
      assert.equal((await v.login(email)).status, 303, email);
      assert.equal((await v.get('/')).location, ziel, email);
    }
  } finally {
    await app.stop();
  }
});

test('Gilt eine https-Adresse, tragen alle Cookies das Kennzeichen Secure', async () => {
  const app = await startApp({ baseUrl: 'https://radar.test.example' });
  try {
    await addAdmin(app.db);
    const res = await fetch(`${app.url}/anmelden`);
    assert.match(res.headers.getSetCookie()[0], /^__Host-pr_csrf=[\w-]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=86400; Secure$/);
    const v = visitor(app.url);
    const login = await v.login('redaktion@test.example');
    assert.equal(login.status, 303);
    const cookies = login.headers.getSetCookie();
    assert.ok(cookies.length >= 2);
    for (const c of cookies) assert.match(c, /; Secure$/, c);
    const raus = await v.post('/abmelden', {}, { from: '/redaktion' });
    for (const c of raus.headers.getSetCookie()) assert.match(c, /; Secure$/, c);
  } finally {
    await app.stop();
  }

  // Ohne https-Adresse und ohne Proxy bleibt das Kennzeichen weg, sonst ginge die Anmeldung am eigenen Rechner nicht.
  const lokal = await startApp();
  try {
    const res = await fetch(`${lokal.url}/anmelden`);
    assert.doesNotMatch(res.headers.getSetCookie()[0], /Secure/);
  } finally {
    await lokal.stop();
  }
});

test('Unter https gelten nur Cookies, die keine Nachbar-Seite unterschieben kann', async () => {
  const app = await startApp({ baseUrl: 'https://app.test.example' });
  try {
    await addAdmin(app.db);
    const v = visitor(app.url);
    const login = await v.login('redaktion@test.example');
    assert.equal(login.status, 303);

    // Der Name beginnt mit __Host-. Dazu gehören Secure, Path=/ und kein Domain. Sonst lehnt der Browser das Cookie ab.
    const sitzung = login.headers.getSetCookie().find((c) => c.startsWith('__Host-pr_session='));
    assert.match(sitzung, /^__Host-pr_session=[\w-]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/);
    for (const c of login.headers.getSetCookie()) assert.doesNotMatch(c, /Domain=/i);
    const token = v.jar.get('__Host-pr_session');

    // Mit dem richtigen Namen gilt die Sitzung.
    const drin = await fetch(`${app.url}/redaktion`, { headers: { cookie: `__Host-pr_session=${token}` }, redirect: 'manual' });
    assert.equal(drin.status, 200);

    // Dasselbe Geheimnis unter dem alten Namen zählt nicht. So ein Cookie könnte eine Nachbar-Seite gesetzt haben.
    const fremd = await fetch(`${app.url}/redaktion`, { headers: { cookie: `pr_session=${token}` }, redirect: 'manual' });
    assert.equal(fremd.status, 302);
    assert.equal(fremd.headers.get('location'), '/anmelden');

    // Auch das Formular-Geheimnis kommt nur aus dem geschützten Cookie.
    const body = new URLSearchParams({ _csrf: 'untergeschoben-0123456789abc', email: 'redaktion@test.example', password: PASSWORD });
    const formular = await fetch(`${app.url}/anmelden`, {
      method: 'POST', body, redirect: 'manual',
      headers: { cookie: 'pr_csrf=untergeschoben-0123456789abc', 'content-type': 'application/x-www-form-urlencoded' },
    });
    assert.equal(formular.status, 403);
  } finally {
    await app.stop();
  }
});

test('Ohne https bleiben die einfachen Namen, damit die App auch lokal läuft', async () => {
  const app = await startApp();
  try {
    await addAdmin(app.db);
    const v = visitor(app.url);
    assert.equal((await v.login('redaktion@test.example')).status, 303);
    assert.ok(v.jar.has('pr_session'));
    assert.equal(v.jar.has('__Host-pr_session'), false);
  } finally {
    await app.stop();
  }
});

test('Umzug: Mit MOVED_TO leitet die App jede Anfrage an die neue Adresse weiter', async () => {
  // Wer nur weiterleitet, braucht auch im Betrieb keinen Datenordner.
  const config = loadConfig({ NODE_ENV: 'production', MOVED_TO: 'https://app.neu.example/' });
  assert.equal(config.movedTo, 'https://app.neu.example');

  // Eine Adresse mit Pfad oder ohne Protokoll gilt nicht. Dann greift wieder die Pflicht zum Datenordner.
  assert.equal(loadConfig({ MOVED_TO: 'https://app.neu.example/pfad' }).movedTo, '');
  assert.equal(loadConfig({ MOVED_TO: 'app.neu.example' }).movedTo, '');
  assert.equal(loadConfig({}).movedTo, '');
  assert.throws(() => loadConfig({ NODE_ENV: 'production', MOVED_TO: 'kaputt' }), /DATA_DIR/);

  const server = await new Promise((resolve) => {
    const s = createMovedApp({ config }).listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const seite = await fetch(`${base}/redaktion/kunden?seite=2`, { redirect: 'manual' });
    assert.equal(seite.status, 307);
    assert.equal(seite.headers.get('location'), 'https://app.neu.example/redaktion/kunden?seite=2');
    assert.equal(seite.headers.get('x-robots-tag'), 'noindex, nofollow');

    const start = await fetch(`${base}/`, { redirect: 'manual' });
    assert.equal(start.headers.get('location'), 'https://app.neu.example/');

    // Auch ein Formular geht weiter. Die neue Adresse lehnt es dann selbst ab.
    const formular = await fetch(`${base}/anmelden`, { method: 'POST', body: 'x=1', redirect: 'manual' });
    assert.equal(formular.status, 307);
    assert.equal(formular.headers.get('location'), 'https://app.neu.example/anmelden');

    // Ein Pfad mit zwei Schrägstrichen bleibt auf der neuen Adresse und führt nicht woanders hin.
    const doppelt = await fetch(`${base}//boese.example/x`, { redirect: 'manual' });
    assert.ok(doppelt.headers.get('location').startsWith('https://app.neu.example//boese.example/'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Fehlgeschlagene Anmeldungen stehen im Protokoll, ohne E-Mail und ohne Passwort', async () => {
  const lines = [];
  const original = console.warn;
  console.warn = (...parts) => lines.push(parts.join(' '));
  const app = await startApp({ quiet: false });
  try {
    await addAdmin(app.db);
    const v = visitor(app.url);
    await v.login('niemand@test.example', 'ein-falsches-passwort');
    assert.equal(lines.length, 1);
    assert.match(lines[0], /^Anmeldung fehlgeschlagen\. Absender: (::ffff:)?127\.0\.0\.1, Proxys davor: 0$/);
    assert.doesNotMatch(lines[0], /niemand|falsches/);

    // Eine gelungene Anmeldung schreibt nichts.
    assert.equal((await v.login('redaktion@test.example')).status, 303);
    assert.equal(lines.length, 1);

    // Nach acht Fehlversuchen meldet das Protokoll die Sperre.
    const w = visitor(app.url);
    for (let i = 0; i < 9; i += 1) await w.login('redaktion@test.example', 'ein-falsches-passwort');
    assert.equal(lines.filter((l) => l.startsWith('Anmeldung fehlgeschlagen')).length, 9);
    assert.equal(lines.filter((l) => l.startsWith('Anmeldung gesperrt')).length, 1);
  } finally {
    console.warn = original;
    await app.stop();
  }
});

test('Suchmaschinen bleiben draußen', async () => {
  const app = await startApp();
  try {
    const robots = await fetch(`${app.url}/robots.txt`);
    assert.equal(robots.status, 200);
    assert.equal(await robots.text(), 'User-agent: *\nDisallow: /\n');
    for (const path of ['/anmelden', '/healthz', '/static/css/app.css', PATH]) {
      const res = await fetch(`${app.url}${path}`, { redirect: 'manual' });
      assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow', path);
    }
  } finally {
    await app.stop();
  }
});
