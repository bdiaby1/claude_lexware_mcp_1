// Baut die App zusammen: Schutz-Header, Sitzung, Formularschutz, Routen.

import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  CSRF_COOKIE, SESSION_COOKIE, SESSION_DAYS, clearCookie, createLimiter, createSession, destroySession, findInvite,
  findSession, hashPassword, newToken, parseCookies, passwordProblem, purgeExpired, safeEqual, setCookie, verifyPassword,
} from './auth.js';
import { mcpHandler, mcpMethodNotAllowed } from './mcp.js';
import { apiRoutes } from './routes-api.js';
import { customerRoutes } from './routes-kunde.js';
import { adminRoutes } from './routes-redaktion.js';
import { invitePage, loginPage } from './views.js';
import { messagePage } from './ui.js';

const CSP = [
  "default-src 'self'", "img-src 'self' data:", "style-src 'self'", "script-src 'self'", "font-src 'self'",
  "frame-src 'self'", "frame-ancestors 'self'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join('; ');

export function createApp({ config, db }) {
  const app = express();
  const pkg = JSON.parse(fs.readFileSync(path.join(config.root, 'package.json'), 'utf8'));
  const version = config.production ? pkg.version : `${pkg.version}-${Date.now().toString(36)}`;
  const loginLimiter = createLimiter();
  // Zweite Grenze je Absender, damit niemand viele Konten nacheinander durchprobiert.
  const ipLimiter = createLimiter({ max: 40 });

  app.disable('x-powered-by');
  app.set('trust proxy', config.production ? 1 : false);

  const send = (res, page, status = 200) => res.status(status).type('html').send(String(page));
  const ctxOf = (req) => ({
    user: req.user,
    csrf: req.csrf,
    version,
    baseUrl: config.baseUrl,
    demo: db.setting('demo') === '1',
    message: typeof req.query.m === 'string' ? req.query.m : '',
    badge: req.user?.role === 'admin' ? db.get("SELECT COUNT(*) AS n FROM events WHERE status = 'entwurf'").n : 0,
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
    });
    if (config.production) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });

  app.use('/static', express.static(path.join(config.root, 'public'), {
    index: false, maxAge: config.production ? '7d' : 0,
  }));
  app.get('/healthz', (req, res) => res.type('text').send('ok'));

  // --- Schnittstellen mit Schlüssel (ohne Cookies) --------------------------
  app.use('/api', express.json({ limit: '2mb' }), apiRoutes(tools));
  app.post(['/mcp', '/mcp/:token'], express.json({ limit: '1mb' }), mcpHandler(tools));
  app.all(['/mcp', '/mcp/:token'], mcpMethodNotAllowed);

  // --- Seiten mit Sitzung ---------------------------------------------------
  app.use(express.urlencoded({ extended: false, limit: '300kb' }));
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    req.cookies = parseCookies(req.headers.cookie);
    req.sessionToken = req.cookies[SESSION_COOKIE] || '';
    const s = findSession(db, req.sessionToken);
    req.user = s ? { id: s.id, email: s.email, name: s.name, role: s.role, customer_id: s.customer_id } : null;
    if (s) {
      req.csrf = s.csrf;
    } else {
      let anon = req.cookies[CSRF_COOKIE];
      if (!anon || !/^[\w-]{20,60}$/.test(anon)) {
        anon = newToken(18);
        setCookie(res, CSRF_COOKIE, anon, { maxAge: 86400, secure: req.secure });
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
      link: req.user ? '/' : '/anmelden',
      linkLabel: 'Neu laden',
    }), 403);
  });

  const startSession = (req, res, userId) => {
    destroySession(db, req.sessionToken);
    const { token } = createSession(db, userId);
    setCookie(res, SESSION_COOKIE, token, { maxAge: SESSION_DAYS * 86400, secure: req.secure });
    clearCookie(res, CSRF_COOKIE, req.secure);
  };

  app.get('/', (req, res) => {
    if (!req.user) return res.redirect('/anmelden');
    return res.redirect(req.user.role === 'admin' ? '/redaktion' : '/ausgabe');
  });

  app.get('/anmelden', (req, res) => {
    if (req.user) return res.redirect('/');
    return send(res, loginPage(ctxOf(req)));
  });

  app.post('/anmelden', async (req, res) => {
    const email = String(req.body.email || '').trim().slice(0, 200);
    const password = String(req.body.password || '');
    const key = `${req.ip}|${email.toLowerCase()}`;
    if (loginLimiter.blocked(key) || ipLimiter.blocked(req.ip)) {
      return send(res, loginPage(ctxOf(req), { email, error: 'Zu viele Versuche. Bitte warten Sie 15 Minuten.' }), 429);
    }
    const user = db.get('SELECT * FROM users WHERE email = ? AND active = 1', email);
    const ok = await verifyPassword(password, user?.password_hash);
    if (!user || !ok) {
      loginLimiter.fail(key);
      ipLimiter.fail(req.ip);
      return send(res, loginPage(ctxOf(req), { email, error: 'E-Mail oder Passwort stimmt nicht.' }), 401);
    }
    loginLimiter.reset(key);
    purgeExpired(db);
    startSession(req, res, user.id);
    return res.redirect(303, '/');
  });

  app.post('/abmelden', (req, res) => {
    destroySession(db, req.sessionToken);
    clearCookie(res, SESSION_COOKIE, req.secure);
    res.redirect(303, '/anmelden');
  });

  const inviteGone = (req, res) => send(res, messagePage(ctxOf(req), {
    title: 'Dieser Link gilt nicht mehr',
    text: 'Der Einladungslink ist abgelaufen oder wurde schon benutzt. Bitte fordern Sie einen neuen an.',
    link: '/anmelden',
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
