// Kundenbereich: Einrichtung, Ausgabe, Archiv, Projekt, Wunschliste, Konnektor, Mein Radar.

import express from 'express';
import {
  clearCookie, destroySession, destroyUserSessions, hashPassword, passwordProblem, verifyPassword,
} from './auth.js';
import {
  COUNTRIES, EVENT_KINDS, PHASES, PROJECT_TYPES, ZONES, cleanAreas, fmtDate, nextStepOf, parseIntLoose, regionName,
  withinLicence, zoneOf,
} from './core.js';
import { issueToken, revokeToken } from './mcp.js';
import {
  WATCH_MAX, addWatch, archive, clearWatch, editionCounts, editionItems, getCustomer, getEdition, latestEdition,
  listEditions, projectFor, removeWatch, saveFilter, watchEntries, watchHits,
} from './radar.js';
import { messagePage } from './ui.js';
import {
  archivePage, connectorPage, editionPage, noEditionPage, passwordCard, projectPage, setupPage, watchPage,
} from './views.js';

const clean = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const toArray = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
const linesOf = (v) => String(v ?? '').split(/\r?\n|;/).map((s) => s.trim()).filter(Boolean);

/** Liest das Formular der fünf Fragen. Gibt Werte und, falls nötig, einen Fehlertext zurück. */
export function parseFilterForm(body, customer, { first }) {
  const f = {
    offer: clean(body.offer, 200),
    buyers: clean(body.buyers, 200),
    regions: cleanAreas(toArray(body.regions)),
    types: first ? customer.types : toArray(body.types).filter((t) => PROJECT_TYPES[t]),
    min_area: parseIntLoose(body.min_area),
    min_invest: parseIntLoose(body.min_invest),
    mail_enabled: first ? 1 : body.mail_enabled === '1' ? 1 : 0,
  };
  let error = '';
  if (!f.offer) error = 'Bitte sagen Sie uns in einem Satz, was Sie verkaufen.';
  else if (!f.buyers) error = 'Bitte sagen Sie uns, an wen Sie verkaufen.';
  else if (Number.isNaN(f.min_area) || Number.isNaN(f.min_invest)) error = 'Bitte geben Sie die Größe als ganze Zahl an, zum Beispiel 5.000.';
  else if (!withinLicence(f.regions, customer.licence)) error = 'Das gewählte Gebiet gehört nicht zu Ihrem Paket.';
  if (Number.isNaN(f.min_area)) f.min_area = null;
  if (Number.isNaN(f.min_invest)) f.min_invest = null;
  return { f, error };
}

const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export function editionCsv(items, baseUrl) {
  // Firma und Zeitpunkt stehen vorn: danach sortiert der Vertrieb die Liste.
  const head = ['Firma', 'Projekt', 'Zeitpunkt', 'Was ist neu', 'Datum', 'Quelle', 'Aktenzeichen', 'Link zur Quelle',
    'Art', 'Branche', 'Land', 'Region', 'Ort', 'Fläche m²', 'Investition €', 'Schritt', 'Nächster Schritt',
    'Wunschkunde', 'Neu entdeckt', 'Link'];
  const rows = items.map(({ project: p, events, watch, isNew }) => {
    const ev = events[0];
    return [p.company, p.title, ZONES[zoneOf(p.phase)].label, EVENT_KINDS[ev.kind]?.label || ev.kind, fmtDate(ev.event_date),
      ev.source_name, ev.source_ref, ev.source_url, PROJECT_TYPES[p.type] || p.type, p.sector, COUNTRIES[p.country] || p.country,
      regionName(p.region), p.place, p.area_m2, p.invest_eur, `${p.phase} von 4 · ${PHASES[p.phase].name}`,
      nextStepOf(p), watch ? 'ja' : '', isNew ? 'ja' : '', `${baseUrl}/projekte/${p.id}`];
  });
  return `\uFEFF${[head, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n')}\r\n`;
}

export function customerRoutes({ config, db, send, ctxOf }) {
  const r = express.Router();

  r.use((req, res, next) => {
    if (!req.user) return res.redirect('/anmelden');
    if (req.user.role !== 'kunde') return next('router');
    const customer = getCustomer(db, req.user.customer_id);
    if (!customer || !customer.active) {
      destroySession(db, req.sessionToken);
      clearCookie(res, req.cookieNames.session, req.secureCookies);
      return send(res, messagePage(ctxOf(req), {
        title: 'Ihr Zugang ist abgeschaltet',
        text: 'Bitte melden Sie sich bei uns, wenn das ein Versehen ist.',
        link: '/anmelden',
        linkLabel: 'Zur Anmeldung',
      }), 403);
    }
    req.customer = customer;
    if (!customer.setup_done && req.path !== '/einrichtung') return res.redirect('/einrichtung');
    return next();
  });

  // --- Einrichtung ----------------------------------------------------------
  r.get('/einrichtung', (req, res) => {
    if (req.customer.setup_done) return res.redirect('/radar');
    return send(res, setupPage(ctxOf(req), { customer: req.customer, first: true }));
  });

  r.post('/einrichtung', (req, res) => {
    if (req.customer.setup_done) return res.redirect(303, '/radar');
    const { f, error } = parseFilterForm(req.body, req.customer, { first: true });
    if (error) return send(res, setupPage(ctxOf(req), { customer: req.customer, form: f, error, first: true }), 422);
    saveFilter(db, req.customer.id, f);
    addWatch(db, req.customer.id, linesOf(req.body.watch));
    return res.redirect(303, '/ausgabe?m=eingerichtet');
  });

  // --- Ausgabe --------------------------------------------------------------
  const showEdition = (req, res, edition, latest) => {
    const items = editionItems(db, edition, req.customer);
    const editions = editionCounts(db, listEditions(db, 12), req.customer);
    return send(res, editionPage(ctxOf(req), { edition, items, customer: req.customer, editions, latest }));
  };

  r.get('/ausgabe', (req, res) => {
    const edition = latestEdition(db);
    if (!edition) return send(res, noEditionPage(ctxOf(req)));
    return showEdition(req, res, edition, true);
  });

  r.get('/ausgabe/:id', (req, res, next) => {
    const edition = getEdition(db, Number(req.params.id) || 0);
    if (!edition) return next();
    return showEdition(req, res, edition, latestEdition(db).id === edition.id);
  });

  r.get('/ausgabe/:id/export.csv', (req, res, next) => {
    const edition = getEdition(db, Number(req.params.id) || 0);
    if (!edition) return next();
    const items = editionItems(db, edition, req.customer);
    res.set('Content-Disposition', `attachment; filename="projektradar-${edition.date}.csv"`);
    return res.type('text/csv; charset=utf-8').send(editionCsv(items, config.baseUrl));
  });

  // --- Archiv und Projekt ---------------------------------------------------
  r.get('/projekte', (req, res) => {
    const q = req.query;
    const one = (v) => (typeof v === 'string' ? v : '');
    const f = {
      q: one(q.q).slice(0, 120),
      zone: ZONES[one(q.zone)] ? one(q.zone) : '',
      phase: [1, 2, 3, 4].includes(Number(q.phase)) ? Number(q.phase) : '',
      type: PROJECT_TYPES[one(q.type)] ? one(q.type) : '',
      country: COUNTRIES[one(q.country)] ? one(q.country) : '',
      watch: q.watch === '1',
      all: q.all === '1',
      offset: Math.max(0, Number(q.offset) || 0),
    };
    const result = archive(db, req.customer, { ...f, personal: !f.all });
    return send(res, archivePage(ctxOf(req), { result, f, customer: req.customer }));
  });

  r.get('/projekte/:id', (req, res, next) => {
    const data = projectFor(db, req.customer, Number(req.params.id) || 0);
    if (!data) return next();
    return send(res, projectPage(ctxOf(req), { data }));
  });

  // --- Wunschliste ----------------------------------------------------------
  r.get('/wunschliste', (req, res) => send(res, watchPage(ctxOf(req), {
    entries: watchEntries(db, req.customer.id), hits: watchHits(db, req.customer), max: WATCH_MAX,
  })));

  r.post('/wunschliste', (req, res) => {
    addWatch(db, req.customer.id, linesOf(req.body.watch));
    res.redirect(303, '/wunschliste?m=wunschliste');
  });

  r.post('/wunschliste/leeren', (req, res) => {
    clearWatch(db, req.customer.id);
    res.redirect(303, '/wunschliste?m=geleert');
  });

  r.post('/wunschliste/:id/entfernen', (req, res) => {
    removeWatch(db, req.customer.id, Number(req.params.id) || 0);
    res.redirect(303, '/wunschliste?m=wunschliste');
  });

  // --- Konnektor ------------------------------------------------------------
  r.get('/konnektor', (req, res) => send(res, connectorPage(ctxOf(req), { customer: req.customer })));

  r.post('/konnektor/zugang', (req, res) => {
    const token = issueToken(db, req.customer.id);
    return send(res, connectorPage(ctxOf(req), {
      customer: getCustomer(db, req.customer.id), newUrl: `${config.baseUrl}/mcp/${token}`,
    }));
  });

  r.post('/konnektor/abschalten', (req, res) => {
    revokeToken(db, req.customer.id);
    res.redirect(303, '/konnektor?m=zugang_aus');
  });

  // --- Mein Radar -----------------------------------------------------------
  const radarPage = (req, res, { form, error = '', pwError = '', status = 200 } = {}) => send(res, setupPage(ctxOf(req), {
    customer: req.customer,
    form,
    error,
    first: false,
    watchCount: watchEntries(db, req.customer.id).length,
    extra: passwordCard(ctxOf(req), { action: '/radar/passwort', error: pwError }),
  }), status);

  r.get('/radar', (req, res) => radarPage(req, res));

  r.post('/radar', (req, res) => {
    const { f, error } = parseFilterForm(req.body, req.customer, { first: false });
    if (error) return radarPage(req, res, { form: f, error, status: 422 });
    saveFilter(db, req.customer.id, f);
    db.run('UPDATE customers SET mail_enabled = ? WHERE id = ?', f.mail_enabled, req.customer.id);
    return res.redirect(303, '/radar?m=gespeichert');
  });

  r.post('/radar/passwort', async (req, res) => {
    const user = db.get('SELECT * FROM users WHERE id = ?', req.user.id);
    const pw = String(req.body.password || '');
    let problem = '';
    if (!(await verifyPassword(String(req.body.current || ''), user.password_hash))) problem = 'Das aktuelle Passwort stimmt nicht.';
    else problem = passwordProblem(pw) || (pw !== String(req.body.password2 || '') ? 'Die beiden neuen Passwörter sind nicht gleich.' : '');
    if (problem) return radarPage(req, res, { pwError: problem, status: 422 });
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(pw), user.id);
    destroyUserSessions(db, user.id);
    clearCookie(res, req.cookieNames.session, req.secureCookies);
    return res.redirect(303, '/anmelden');
  });

  return r;
}
