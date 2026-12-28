// Baut die App zusammen: Schutz-Header, Sitzung, Formularschutz, Routen.

import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  SESSION_DAYS, clearCookie, cookieNames, createLimiter, createSession, destroySession, findInvite,
  senderKey,
  findSession, hashPassword, newToken, parseCookies, passwordProblem, purgeExpired, safeEqual, setCookie, sha256, verifyPassword,
} from './auth.js';
import { mcpHandler, mcpMethodNotAllowed } from './mcp.js';
import { navCounts } from './radar.js';
import { apiRoutes } from './routes-api.js';
import { customerRoutes } from './routes-kunde.js';
import { adminRoutes } from './routes-redaktion.js';
import { firstAdminPage, invitePage, loginPage } from './views.js';
import { messagePage } from './ui.js';

const CSP = [
  "default-src 'self'", "img-src 'self' data:", "style-src 'self'", "script-src 'self'", "font-src 'self'",
  "frame-src 'self'", "frame-ancestors 'self'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join('; ');

/**
 * Die App ist an eine neue Adresse umgezogen (MOVED_TO).
 * Dann leitet sie jede Anfrage dorthin weiter und öffnet keine Datenbank.
 */
export function createMovedApp({ config }) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res) => {
    const target = req.originalUrl.startsWith('/') ? req.originalUrl : '/';
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
    res.redirect(307, config.movedTo + target);
  });
  return app;
}

export function createApp({ config, db }) {
  const app = express();
  const pkg = JSON.parse(fs.readFileSync(path.join(config.root, 'package.json'), 'utf8'));
  const version = config.production ? pkg.version : `${pkg.version}-${Date.now().toString(36)}`;
  const loginLimiter = createLimiter();
  // Zweite Grenze je Absender, damit niemand viele Konten nacheinander durchprobiert.
  const ipLimiter = createLimiter({ max: 40 });
  // Dritte Grenze je Konto, egal von wo. Sie hält auch, wenn ein Angreifer viele Absender hat.
  const accountLimiter = createLimiter({ max: 20 });

  app.disable('x-powered-by');
  app.set('trust proxy', (config.trustProxy ?? (config.production ? 1 : 0)) || false);

  // Hinter einem Proxy kommt die Anfrage bei der App ohne Verschlüsselung an.
  // Gilt für die App eine https-Adresse, bekommen Cookies deshalb immer das Kennzeichen Secure.
  const httpsOnly = config.baseUrl.startsWith('https://');
  app.use((req, res, next) => {
    req.secureCookies = httpsOnly || req.secure;
    req.cookieNames = cookieNames(req.secureCookies);
    next();
  });

  const send = (res, page, status = 200) => res.status(status).type('html').send(String(page));
  // Protokoll für den Betreiber. Es nennt den Absender, aber nie E-Mail oder Passwort.
  const warn = config.quiet ? () => {} : (text) => console.warn(text);
  const origin = (req) => {
    const chain = String(req.headers['x-forwarded-for'] || '').split(',').filter((s) => s.trim()).length;
    return `Absender: ${req.ip}, Proxys davor: ${chain}`;
  };
  const ctxOf = (req) => ({
    user: req.user,
    csrf: req.csrf,
    version,
    baseUrl: config.baseUrl,
    demo: db.setting('demo') === '1',
    message: typeof req.query.m === 'string' ? req.query.m : '',
    badge: req.user?.role === 'admin' ? db.get("SELECT COUNT(*) AS n FROM events WHERE status = 'entwurf'").n : 0,
    // Name der Firma im Menü. Bei Kunden setzt der Kundenbereich req.customer, bevor eine Seite entsteht.
    workspace: req.customer?.name || '',
    // Zahlen im Menü des Kunden: was zu prüfen ist und was übernommen wurde.
    counts: req.customer?.setup_done ? navCounts(db, req.customer) : null,
  });
  const tools = { config, db, send, ctxOf };

  // --- Schutz-Header ------------------------------------------------------
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Frame-Options': 'SAMEORIGIN',
      'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
      // Ein Bereich hinter einer Anmeldung gehört in keine Suchmaschine.
      'X-Robots-Tag': 'noindex, nofollow',
    });
    if (config.production) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });

  app.use('/static', express.static(path.join(config.root, 'public'), {
    index: false, maxAge: config.production ? '7d' : 0,
  }));
  app.get('/healthz', (req, res) => res.type('text').send('ok'));
  app.get('/robots.txt', (req, res) => res.type('text').send('User-agent: *\nDisallow: /\n'));

  // --- Schnittstellen mit Schlüssel (ohne Cookies) --------------------------
  app.use('/api', express.json({ limit: '2mb' }), apiRoutes(tools));
  app.post(['/mcp', '/mcp/:token'], express.json({ limit: '1mb' }), mcpHandler(tools));
  app.all(['/mcp', '/mcp/:token'], mcpMethodNotAllowed);

  // --- Seiten mit Sitzung ---------------------------------------------------
  app.use(express.urlencoded({ extended: false, limit: '300kb' }));
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    req.cookies = parseCookies(req.headers.cookie);
    req.sessionToken = req.cookies[req.cookieNames.session] || '';
    const s = findSession(db, req.sessionToken);
    req.user = s ? { id: s.id, email: s.email, name: s.name, role: s.role, customer_id: s.customer_id } : null;
    if (s) {
      req.csrf = s.csrf;
    } else {
      let anon = req.cookies[req.cookieNames.csrf];
      if (!anon || !/^[\w-]{20,60}$/.test(anon)) {
        anon = newToken(18);
        setCookie(res, req.cookieNames.csrf, anon, { maxAge: 86400, secure: req.secureCookies });
      }
      req.csrf = anon;
    }
    next();
  });

  // Jedes Formular muss das Geheimnis der Sitzung mitschicken.
  app.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (safeEqual(req.body?._csrf, req.csrf)) return next();
    return send(res, messagePage(ctxOf(req), {
      title: 'Die Seite ist abgelaufen',
      text: 'Bitte laden Sie die Seite neu und versuchen Sie es noch einmal.',
      link: req.user ? '/' : '/login',
      linkLabel: 'Neu laden',
    }), 403);
  });

  const startSession = (req, res, userId) => {
    destroySession(db, req.sessionToken);
    const { token } = createSession(db, userId);
    setCookie(res, req.cookieNames.session, token, { maxAge: SESSION_DAYS * 86400, secure: req.secureCookies });
    clearCookie(res, req.cookieNames.csrf, req.secureCookies);
  };

  app.get('/', (req, res) => {
    if (!req.user) return res.redirect('/login');
    return res.redirect(req.user.role === 'admin' ? '/redaktion' : '/eingang');
  });

  app.get('/login', (req, res) => {
    if (req.user) return res.redirect('/');
    return send(res, loginPage(ctxOf(req)));
  });

  // Die frühere Adresse führt weiter. Ein Formular von einer noch offenen alten Seite kommt trotzdem an.
  app.get('/anmelden', (req, res) => res.redirect(301, '/login'));

  app.post(['/login', '/anmelden'], async (req, res) => {
    const email = String(req.body.email || '').trim().slice(0, 200);
    const password = String(req.body.password || '');
    const sender = senderKey(req.ip);
    const account = email.toLowerCase();
    const key = `${sender}|${account}`;
    if (loginLimiter.blocked(key) || ipLimiter.blocked(sender) || accountLimiter.blocked(account)) {
      warn(`Anmeldung gesperrt, zu viele Versuche. ${origin(req)}`);
      return send(res, loginPage(ctxOf(req), { email, error: 'Zu viele Versuche. Bitte warten Sie 15 Minuten.' }), 429);
    }
    const user = db.get('SELECT * FROM users WHERE email = ? AND active = 1', email);
    const ok = await verifyPassword(password, user?.password_hash);
    if (!user || !ok) {
      loginLimiter.fail(key);
      ipLimiter.fail(sender);
      accountLimiter.fail(account);
      warn(`Anmeldung fehlgeschlagen. ${origin(req)}`);
      return send(res, loginPage(ctxOf(req), { email, error: 'E-Mail oder Passwort stimmt nicht.' }), 401);
    }
    loginLimiter.reset(key);
    purgeExpired(db);
    startSession(req, res, user.id);
    return res.redirect(303, '/');
  });

  app.post(['/logout', '/abmelden'], (req, res) => {
    destroySession(db, req.sessionToken);
    clearCookie(res, req.cookieNames.session, req.secureCookies);
    res.redirect(303, '/login');
  });

  const inviteGone = (req, res) => send(res, messagePage(ctxOf(req), {
    title: 'Dieser Link gilt nicht mehr',
    text: 'Der Einladungslink ist abgelaufen oder wurde schon benutzt. Bitte fordern Sie einen neuen an.',
    link: '/login',
    linkLabel: 'Zur Anmeldung',
  }), 410);

  app.get('/einladung/:token', (req, res) => {
    const user = findInvite(db, req.params.token);
    if (!user) return inviteGone(req, res);
    return send(res, invitePage(ctxOf(req), { token: req.params.token, user }));
  });

  app.post('/einladung/:token', async (req, res) => {
    const user = findInvite(db, req.params.token);
    if (!user) return inviteGone(req, res);
    const pw = String(req.body.password || '');
    const problem = passwordProblem(pw) || (pw !== String(req.body.password2 || '') ? 'Die beiden Passwörter sind nicht gleich.' : null);
    if (problem) return send(res, invitePage(ctxOf(req), { token: req.params.token, user, error: problem }), 422);
    db.run('UPDATE users SET password_hash = ?, invite_hash = NULL, invite_expires = NULL WHERE id = ?', await hashPassword(pw), user.id);
    db.run('DELETE FROM sessions WHERE user_id = ?', user.id);
    startSession(req, res, user.id);
    return res.redirect(303, '/');
  });

  // --- Ersteinrichtung: das erste Konto der Redaktion -------------------------
  // Der Link ist nur offen, solange SETUP_TOKEN gesetzt ist und es noch kein Konto der Redaktion gibt.
  // Danach gilt er nie wieder. So braucht niemand ein Standard-Passwort und niemand einen Zugang zum Server.
  const noAdminYet = () => db.get("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").n === 0;
  const setupOpen = (token) => Boolean(config.setupToken)
    && safeEqual(sha256(token), sha256(config.setupToken))
    && noAdminYet();

  app.get('/ersteinrichtung/:token', (req, res) => {
    if (!setupOpen(req.params.token)) return inviteGone(req, res);
    return send(res, firstAdminPage(ctxOf(req), { token: req.params.token }));
  });

  app.post('/ersteinrichtung/:token', async (req, res) => {
    const { token } = req.params;
    if (!setupOpen(token)) return inviteGone(req, res);
    const form = {
      name: String(req.body.name || '').trim().slice(0, 120),
      email: String(req.body.email || '').trim().toLowerCase().slice(0, 160),
    };
    const pw = String(req.body.password || '');
    let problem = null;
    if (!form.name) problem = 'Bitte geben Sie Ihren Namen an.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) problem = 'Bitte geben Sie eine gültige E-Mail-Adresse an.';
    else if (db.get('SELECT 1 AS x FROM users WHERE email = ?', form.email)) problem = 'Diese E-Mail-Adresse ist schon vergeben.';
    else problem = passwordProblem(pw) || (pw !== String(req.body.password2 || '') ? 'Die beiden Passwörter sind nicht gleich.' : null);
    if (problem) return send(res, firstAdminPage(ctxOf(req), { token, form, error: problem }), 422);

    const hash = await hashPassword(pw);
    // Die Prüfung läuft in der Transaktion noch einmal. Zwei gleichzeitige Aufrufe ergeben so nur ein Konto.
    const userId = db.tx(() => {
      if (!noAdminYet()) return null;
      const r = db.run(
        "INSERT INTO users (email, name, role, password_hash, created_at) VALUES (?, ?, 'admin', ?, ?)",
        form.email, form.name, hash, new Date().toISOString(),
      );
      return Number(r.lastInsertRowid);
    });
    if (!userId) return inviteGone(req, res);
    startSession(req, res, userId);
    return res.redirect(303, '/redaktion');
  });

  app.use('/redaktion', adminRoutes(tools));
  app.use('/', customerRoutes(tools));

  app.use((req, res) => send(res, messagePage(ctxOf(req), {
    title: 'Diese Seite gibt es nicht',
    text: 'Der Link ist falsch oder die Seite wurde verschoben.',
  }), 404));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error(err);
    if (req.path.startsWith('/api') || req.path.startsWith('/mcp')) {
      return res.status(status).json({ fehler: status === 400 ? 'Die Anfrage ist kein gültiges JSON.' : 'Interner Fehler' });
    }
    if (res.headersSent) return undefined;
    return send(res, messagePage({ version, demo: false }, {
      title: status === 413 ? 'Die Eingabe ist zu groß' : 'Das hat nicht geklappt',
      text: status === 413 ? 'Bitte teilen Sie die Liste in kleinere Teile.' : 'Es ist ein Fehler aufgetreten. Bitte versuchen Sie es noch einmal.',
    }), status);
  });

  return app;
}
