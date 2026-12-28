import assert from 'node:assert/strict';
import test from 'node:test';
import { createLimiter, passwordProblem, senderKey } from '../src/auth.js';
import { PASSWORD, addAdmin, addCustomer, startApp, visitor } from './helpers.js';

test('Ohne Anmeldung führt jede Seite zur Anmeldung', async () => {
  const app = await startApp();
  try {
    const v = visitor(app.url);
    for (const path of ['/', '/ausgabe', '/projekte/1', '/redaktion', '/redaktion/kunden', '/gibt-es-nicht']) {
      const r = await v.get(path);
      assert.equal(r.status, 302, path);
      assert.equal(r.location, '/login', path);
    }
  } finally {
    await app.stop();
  }
});

test('Schutz-Header und Cookies sind gesetzt', async () => {
  const app = await startApp();
  try {
    const res = await fetch(`${app.url}/login`);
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

    const raus = await v.post('/logout', {}, { from: '/redaktion' });
    assert.equal(raus.status, 303);
    assert.equal((await v.get('/redaktion')).location, '/login');
  } finally {
    await app.stop();
  }
});

test('Die früheren Adressen /anmelden und /abmelden gelten weiter', async () => {
  const app = await startApp();
  try {
    const admin = await addAdmin(app.db);
    const v = visitor(app.url);

    // Ein altes Lesezeichen führt zur neuen Adresse.
    const alt = await v.get('/anmelden');
    assert.equal(alt.status, 301);
    assert.equal(alt.location, '/login');
    assert.match((await v.get('/login')).text, /action="\/login"/);

    // Ein Formular von einer noch offenen alten Seite meldet trotzdem an und wieder ab.
    const rein = await v.post('/anmelden', { email: admin.email, password: PASSWORD }, { from: '/login' });
    assert.equal(rein.status, 303);
    assert.equal(rein.location, '/');
    const seite = await v.get('/redaktion');
    assert.equal(seite.status, 200);
    assert.match(seite.text, /action="\/logout"/);
    const raus = await v.post('/abmelden', {}, { from: '/redaktion' });
    assert.equal(raus.status, 303);
    assert.equal(raus.location, '/login');
    assert.equal((await v.get('/redaktion')).location, '/login');

    // Auch die alte Adresse nimmt kein Formular ohne Geheimnis an.
    assert.equal((await v.post('/anmelden', { email: admin.email, password: PASSWORD }, { csrf: null })).status, 403);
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
    // Sieben Zeichen sind eines zu wenig.
    const sieben = await kunde.post(`/einladung/${token}`, { password: 'abc-123', password2: 'abc-123' });
    assert.equal(sieben.status, 422);
    assert.match(sieben.text, /mindestens 8 Zeichen/);
    const ungleich = await kunde.post(`/einladung/${token}`, { password: 'ein-langes-passwort', password2: 'ein-anderes-passwort' });
    assert.equal(ungleich.status, 422);
    const gesetzt = await kunde.post(`/einladung/${token}`, { password: 'ein-langes-passwort', password2: 'ein-langes-passwort' });
    assert.equal(gesetzt.status, 303);

    assert.equal((await kunde.get('/')).location, '/eingang');
    assert.equal((await kunde.get('/eingang')).location, '/einrichtung');

    const draussen = await kunde.post('/einrichtung', { offer: 'Regale', buyers: 'Lagerleiter', regions: ['DE-HE'] });
    assert.equal(draussen.status, 422, 'Hessen liegt nicht im Lizenzgebiet');

    const fertig = await kunde.post('/einrichtung', {
      offer: 'Regale', buyers: 'Lagerleiter', regions: ['DE-BY'], min_area: '5.000', min_invest: '', watch: 'Muster Logistik GmbH\nBeispiel AG',
    });
    assert.equal(fertig.status, 303);
    assert.equal(fertig.location, '/eingang?m=eingerichtet');
    const c = app.db.get('SELECT * FROM customers WHERE id = ?', user.customer_id);
    assert.equal(c.setup_done, 1);
    assert.equal(c.min_area, 5000);
    assert.equal(c.min_invest, null);
    assert.equal(c.regions, '["DE-BY"]');
    assert.equal(app.db.get('SELECT COUNT(*) AS n FROM watchlist WHERE customer_id = ?', c.id).n, 2);
    const start = await kunde.get('/eingang?m=eingerichtet');
    assert.equal(start.status, 200);
    assert.match(start.text, /Ihr Radar läuft\. Hier liegen Ihre Projekte\./);
    // Die Wunschkunden aus der Einrichtung stehen im Suchprofil.
    const profil = (await kunde.get('/radar')).text;
    assert.match(profil, /Ihre Wunschkunden/);
    assert.match(profil, /Muster Logistik GmbH/);
    assert.match(profil, /2 von 2\.000/);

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

test('Absender: IPv4 zählt als Adresse, IPv6 als Netz', () => {
  assert.equal(senderKey('203.0.113.7'), '203.0.113.7');
  assert.equal(senderKey('::ffff:203.0.113.7'), '203.0.113.7');
  assert.equal(senderKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), '2001:db8:1:2::/64');
  assert.equal(senderKey('2001:DB8:1:2::5'), '2001:db8:1:2::/64');
  assert.equal(senderKey('2001:0db8:0001:0002::1'), '2001:db8:1:2::/64');
  assert.equal(senderKey('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(senderKey('fe80::1%eth0'), 'fe80:0:0:0::/64');
  assert.equal(senderKey('::1'), '0:0:0:0::/64');
  assert.equal(senderKey(''), 'unbekannt');
  assert.equal(senderKey(undefined), 'unbekannt');
});

test('Wechselnde IPv6-Adressen aus einem Netz umgehen die Sperre nicht', async () => {
  const app = await startApp({ trustProxy: 1 });
  try {
    const admin = await addAdmin(app.db);
    for (let i = 0; i < 8; i += 1) {
      const v = visitor(app.url, { 'x-forwarded-for': `2001:db8:1:2::${i + 1}` });
      assert.equal((await v.login(admin.email, `falsch-${i}-xxxxx`)).status, 401);
    }
    const gleichesNetz = visitor(app.url, { 'x-forwarded-for': '2001:db8:1:2:ffff::99' });
    assert.equal((await gleichesNetz.login(admin.email)).status, 429);

    // Ein anderes Netz ist ein anderer Absender.
    const anderesNetz = visitor(app.url, { 'x-forwarded-for': '2001:db8:1:3::1' });
    assert.equal((await anderesNetz.login(admin.email)).status, 303);
  } finally {
    await app.stop();
  }
});

test('Nach zwanzig Fehlversuchen ist ein Konto für jeden Absender gesperrt', async () => {
  const app = await startApp({ trustProxy: 1 });
  try {
    const admin = await addAdmin(app.db);
    const zweites = await addAdmin(app.db, 'zweite@test.example');
    const von = (n) => visitor(app.url, { 'x-forwarded-for': `198.51.100.${n}` });

    // Zwanzig Absender, je ein Versuch: Keine Grenze je Absender greift.
    for (let i = 1; i <= 20; i += 1) assert.equal((await von(i).login(admin.email, `falsch-${i}-xxxxx`)).status, 401);

    // Der nächste Absender kommt nicht mehr durch, auch nicht mit dem richtigen Passwort.
    assert.equal((await von(21).login(admin.email)).status, 429);

    // Ein anderes Konto ist nicht betroffen.
    assert.equal((await von(22).login(zweites.email)).status, 303);

    // Eine Adresse ohne Konto verhält sich genauso. So verrät die Sperre nicht, wen es gibt.
    for (let i = 1; i <= 20; i += 1) assert.equal((await von(100 + i).login('niemand@test.example', 'falsch-xxxxx-1')).status, 401);
    assert.equal((await von(121).login('niemand@test.example', 'falsch-xxxxx-1')).status, 429);
  } finally {
    await app.stop();
  }
});

test('Die Sperre vergisst die ältesten Einträge, bevor der Speicher wächst', () => {
  const limiter = createLimiter({ max: 2 });
  for (let i = 0; i < 20001; i += 1) limiter.fail(`absender-${i}`);
  limiter.fail('absender-20000');
  // Der jüngste Eintrag zählt weiter, der älteste ist vergessen.
  assert.equal(limiter.blocked('absender-20000'), true);
  limiter.fail('absender-0');
  assert.equal(limiter.blocked('absender-0'), false);
});

test('Passwort: acht Zeichen reichen, sieben nicht', () => {
  assert.match(passwordProblem('abc-123'), /mindestens 8 Zeichen/);
  assert.equal(passwordProblem('abc-1234'), null);
  assert.match(passwordProblem(''), /mindestens 8 Zeichen/);
  assert.match(passwordProblem(undefined), /mindestens 8 Zeichen/);
  assert.equal(passwordProblem('x'.repeat(200)), null);
  assert.match(passwordProblem('x'.repeat(201)), /zu lang/);
});
