// Redaktion: Übersicht, Eingang, Prüfung, Archiv, Ausgaben, Postausgang, Kunden, Leser, Konto.

import express from 'express';
import {
  SESSION_COOKIE, clearCookie, createInvite, destroyUserSessions, hashPassword, newToken, passwordProblem, sha256,
  verifyPassword,
} from './auth.js';
import {
  ALL_REGION_CODES, CHECKLIST, EVENT_KINDS, PROJECT_TYPES, SEGMENTS, cleanAreas, isValidDate, parseIntLoose,
  todayBerlin, withinLicence,
} from './core.js';
import { buildOutbox, mailReady, sendOutbox } from './mail.js';
import {
  addDraft, adminProjects, closeEdition, createCustomer, editionEvents, getCustomer, getEdition, getEvent, getProject,
  inbox, latestEdition, listCustomers, listEditions, projectEvents, rejectEvent, releaseEvent, reopenEvent, saveDraft,
  similarProjects, stats, updateProject, waitingEvents,
} from './radar.js';
import {
  adminAccountPage, adminEditionPage, adminProjectPage, adminProjectsPage, customerPage, customersPage, dashboardPage,
  editionsPage, inboxPage, mailPreviewPage, readerPage, reviewPage,
} from './views-admin.js';

const clean = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const toArray = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
const isEmail = (s) => s.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const nanToNull = (n) => (Number.isNaN(n) ? null : n);

export function isHttpUrl(s) {
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Formular einer Meldung

function readEventForm(db, body) {
  const existing = /^\d+$/.test(String(body.project || '')) ? getProject(db, Number(body.project)) : null;
  const f = {
    project: existing ? existing.id : 'neu',
    kind: EVENT_KINDS[body.kind] ? body.kind : '',
    event_date: clean(body.event_date, 10),
    text: clean(body.text, 600),
    source_name: clean(body.source_name, 160),
    source_url: clean(body.source_url, 500),
    source_ref: clean(body.source_ref, 80),
    company: existing ? existing.company : clean(body.company, 160),
    title: existing ? existing.title : clean(body.title, 140),
    type: existing ? existing.type : PROJECT_TYPES[body.type] ? body.type : 'lager',
    sector: existing ? existing.sector : clean(body.sector, 80),
    region: existing ? existing.region : ALL_REGION_CODES.has(body.region) ? body.region : '',
    place: existing ? existing.place : clean(body.place, 80),
    area_m2: parseIntLoose(body.area_m2),
    invest_eur: parseIntLoose(body.invest_eur),
    summary: existing ? existing.summary : clean(body.summary, 700),
    next_step: existing ? existing.next_step : clean(body.next_step, 300),
    checks: CHECKLIST.map(([k]) => k).filter((k) => body[`check_${k}`] === '1'),
  };
  return { f, existing };
}

function eventProblem(f, { release }) {
  if (!f.kind) return 'Bitte wählen Sie, was passiert ist.';
  if (!isValidDate(f.event_date)) return 'Bitte geben Sie das Datum der Quelle an.';
  if (f.event_date > todayBerlin()) return 'Das Datum der Quelle liegt in der Zukunft.';
  if (Number.isNaN(f.area_m2) || Number.isNaN(f.invest_eur)) return 'Fläche und Investition bitte als ganze Zahl, zum Beispiel 32.000.';
  if (f.source_url && !isHttpUrl(f.source_url)) return 'Der Link zur Quelle muss mit http:// oder https:// beginnen.';
  if (!release) return '';
  if (!f.text) return 'Bitte beschreiben Sie die Meldung in ein bis zwei Sätzen.';
  if (!f.source_name) return 'Ohne Quelle geht keine Meldung raus. Bitte nennen Sie die Quelle.';
  if (f.project === 'neu') {
    if (!f.company) return 'Bitte nennen Sie die Firma.';
    if (!f.title) return 'Bitte geben Sie dem Projekt einen Titel.';
    if (!f.region) return 'Bitte wählen Sie die Region.';
  }
  if (f.checks.length < CHECKLIST.length) return 'Bitte bestätigen Sie alle vier Punkte der Prüfung.';
  return '';
}

const toData = (f) => ({
  project_id: f.project === 'neu' ? null : f.project,
  kind: f.kind,
  event_date: f.event_date,
  text: f.text,
  source_name: f.source_name,
  source_url: f.source_url,
  source_ref: f.source_ref,
  company: f.company,
  title: f.title,
  type: f.type,
  sector: f.sector,
  country: f.region.slice(0, 2),
  region: f.region,
  place: f.place,
  area_m2: nanToNull(f.area_m2),
  invest_eur: nanToNull(f.invest_eur),
  summary: f.summary,
  next_step: f.next_step,
});

function formFromEvent(ev) {
  const d = ev.draft;
  return {
    project: ev.project_id ?? 'neu',
    kind: ev.kind,
    event_date: ev.event_date,
    text: ev.text,
    source_name: ev.source_name,
    source_url: ev.source_url || '',
    source_ref: ev.source_ref || '',
    company: d.company || '',
    title: d.title || '',
    type: PROJECT_TYPES[d.type] ? d.type : 'lager',
    sector: d.sector || '',
    region: d.region || '',
    place: d.place || '',
    area_m2: d.area_m2 ?? null,
    invest_eur: d.invest_eur ?? null,
    summary: d.summary || '',
    next_step: d.next_step || '',
    checks: ev.status === 'freigegeben' ? CHECKLIST.map(([k]) => k) : [],
  };
}

const formFromProject = (p) => ({
  project: p ? p.id : 'neu',
  kind: '',
  event_date: todayBerlin(),
  text: '',
  source_name: '',
  source_url: '',
  source_ref: '',
  company: p?.company || '',
  title: p?.title || '',
  type: p?.type || 'lager',
  sector: p?.sector || '',
  region: p?.region || '',
  place: p?.place || '',
  area_m2: null,
  invest_eur: null,
  summary: p?.summary || '',
  next_step: p?.next_step || '',
  checks: [],
});

// ---------------------------------------------------------------------------

export function adminRoutes({ config, db, send, ctxOf }) {
  const r = express.Router();

  r.use((req, res, next) => {
    if (!req.user) return res.redirect('/anmelden');
    if (req.user.role !== 'admin') return next('router');
    return next();
  });

  const count = (sql, ...p) => db.get(sql, ...p).n;
  const editionRows = (limit) => listEditions(db, limit).map((e) => ({
    ...e,
    events: count('SELECT COUNT(*) AS n FROM events WHERE edition_id = ?', e.id),
    mails: count('SELECT COUNT(*) AS n FROM outbox WHERE edition_id = ?', e.id),
    sent: count('SELECT COUNT(*) AS n FROM outbox WHERE edition_id = ? AND sent_at IS NOT NULL', e.id),
  }));
  const inviteUrl = (userId) => `${config.baseUrl}/einladung/${createInvite(db, userId)}`;
  const emailTaken = (email) => Boolean(db.get('SELECT id FROM users WHERE email = ?', email));

  // --- Übersicht -------------------------------------------------------------
  r.get('/', (req, res) => send(res, dashboardPage(ctxOf(req), {
    stats: stats(db),
    editions: editionRows(5),
    customers: listCustomers(db).filter((c) => c.active).slice(0, 8),
    mailReady: mailReady(config),
  })));

  // --- Eingang und Prüfung ---------------------------------------------------
  r.get('/eingang', (req, res) => send(res, inboxPage(ctxOf(req), { drafts: inbox(db), waiting: waitingEvents(db) })));

  const review = (req, res, { ev = null, f, error = '', status = 200 }) => {
    const attached = f.project === 'neu' ? null : getProject(db, f.project);
    const similar = f.company && f.region ? similarProjects(db, f.company, f.region.slice(0, 2)) : [];
    return send(res, reviewPage(ctxOf(req), { ev, f, similar, attached, error }), status);
  };

  r.get('/meldung/neu', (req, res) => {
    const p = getProject(db, Number(req.query.projekt) || 0);
    return review(req, res, { f: formFromProject(p) });
  });

  r.post('/meldung', (req, res) => {
    const { f } = readEventForm(db, req.body);
    const release = req.body.action === 'freigeben';
    const problem = eventProblem(f, { release });
    if (problem) return review(req, res, { f, error: problem, status: 422 });
    const data = toData(f);
    const { id, duplicate } = addDraft(db, data, 'redaktion');
    if (duplicate) return res.redirect(303, `/redaktion/meldung/${id}?m=bekannt`);
    if (release) {
      releaseEvent(db, id, data, req.user.id);
      return res.redirect(303, '/redaktion/eingang?m=freigegeben');
    }
    return res.redirect(303, '/redaktion/eingang?m=entwurf');
  });

  r.get('/meldung/:id', (req, res, next) => {
    const ev = getEvent(db, Number(req.params.id) || 0);
    if (!ev) return next();
    return review(req, res, { ev, f: formFromEvent(ev) });
  });

  r.post('/meldung/:id', (req, res, next) => {
    const ev = getEvent(db, Number(req.params.id) || 0);
    if (!ev) return next();
    if (ev.edition_id) return res.redirect(303, `/redaktion/meldung/${ev.id}`);
    const { action } = req.body;
    if (action === 'verwerfen') {
      rejectEvent(db, ev.id, req.user.id);
      return res.redirect(303, '/redaktion/eingang?m=verworfen');
    }
    if (action === 'zurueck') {
      reopenEvent(db, ev.id);
      return res.redirect(303, `/redaktion/meldung/${ev.id}?m=zurueck`);
    }
    const { f } = readEventForm(db, req.body);
    const release = action === 'freigeben';
    const problem = eventProblem(f, { release });
    if (problem) return review(req, res, { ev, f, error: problem, status: 422 });
    const data = toData(f);
    // Wechselt eine schon freigegebene Meldung das Projekt, räumt reopenEvent das alte, leere Projekt weg.
    if (ev.status !== 'entwurf' && (!release || ev.project_id !== data.project_id)) reopenEvent(db, ev.id);
    if (release) {
      releaseEvent(db, ev.id, data, req.user.id);
      return res.redirect(303, '/redaktion/eingang?m=freigegeben');
    }
    saveDraft(db, ev.id, data);
    return res.redirect(303, `/redaktion/meldung/${ev.id}?m=entwurf`);
  });

  // --- Archiv ----------------------------------------------------------------
  r.get('/projekte', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    return send(res, adminProjectsPage(ctxOf(req), { projects: adminProjects(db, q), q }));
  });

  r.get('/projekte/:id', (req, res, next) => {
    const project = getProject(db, Number(req.params.id) || 0);
    if (!project) return next();
    return send(res, adminProjectPage(ctxOf(req), { project, events: projectEvents(db, project.id) }));
  });

  r.post('/projekte/:id', (req, res, next) => {
    const project = getProject(db, Number(req.params.id) || 0);
    if (!project) return next();
    const b = req.body;
    const f = {
      company: clean(b.company, 160),
      title: clean(b.title, 140),
      type: PROJECT_TYPES[b.type] ? b.type : project.type,
      sector: clean(b.sector, 80),
      region: ALL_REGION_CODES.has(b.region) ? b.region : '',
      place: clean(b.place, 80),
      area_m2: parseIntLoose(b.area_m2),
      invest_eur: parseIntLoose(b.invest_eur),
      summary: clean(b.summary, 700),
      next_step: clean(b.next_step, 300),
    };
    let error = '';
    if (!f.company || !f.title) error = 'Firma und Titel dürfen nicht leer sein.';
    else if (!f.region) error = 'Bitte wählen Sie die Region.';
    else if (Number.isNaN(f.area_m2) || Number.isNaN(f.invest_eur)) error = 'Fläche und Investition bitte als ganze Zahl.';
    if (error) {
      const shown = { ...f, area_m2: nanToNull(f.area_m2), invest_eur: nanToNull(f.invest_eur) };
      return send(res, adminProjectPage(ctxOf(req), { project, events: projectEvents(db, project.id), f: shown, error }), 422);
    }
    updateProject(db, project.id, f);
    return res.redirect(303, `/redaktion/projekte/${project.id}?m=gespeichert`);
  });

  // --- Ausgaben und Postausgang ----------------------------------------------
  r.get('/ausgaben', (req, res) => send(res, editionsPage(ctxOf(req), {
    editions: editionRows(60), waiting: waitingEvents(db), today: todayBerlin(),
  })));

  r.post('/ausgaben', (req, res) => {
    const date = isValidDate(req.body.date) ? req.body.date : todayBerlin();
    // Ausgaben folgen aufeinander. Ein Datum vor der letzten Ausgabe würde die Reihenfolge für Kunden verdrehen.
    const last = latestEdition(db);
    const latestAllowed = new Date(Date.parse(`${todayBerlin()}T12:00:00Z`) + 7 * 86400000).toISOString().slice(0, 10);
    if ((last && date < last.date) || date > latestAllowed) return res.redirect(303, '/redaktion/ausgaben?m=datum');
    const edition = closeEdition(db, date);
    if (!edition) return res.redirect(303, '/redaktion/ausgaben?m=keine_meldungen');
    buildOutbox(db, edition, config.baseUrl);
    return res.redirect(303, `/redaktion/ausgaben/${edition.id}?m=ausgabe`);
  });

  const outboxRows = (editionId) => db.all(
    `SELECT o.*, c.name AS customer_name FROM outbox o JOIN customers c ON c.id = o.customer_id
      WHERE o.edition_id = ? ORDER BY c.name COLLATE NOCASE`,
    editionId,
  );

  r.get('/ausgaben/:id', (req, res, next) => {
    const edition = getEdition(db, Number(req.params.id) || 0);
    if (!edition) return next();
    return send(res, adminEditionPage(ctxOf(req), {
      edition, events: editionEvents(db, edition.id), outbox: outboxRows(edition.id), mailReady: mailReady(config),
    }));
  });

  r.post('/ausgaben/:id/versenden', async (req, res, next) => {
    const edition = getEdition(db, Number(req.params.id) || 0);
    if (!edition) return next();
    const result = await sendOutbox(db, edition.id, config);
    const m = !result.configured ? 'kein_versand' : result.failed ? 'versand_fehler' : 'versendet';
    return res.redirect(303, `/redaktion/ausgaben/${edition.id}?m=${m}`);
  });

  const outboxRow = (id) => db.get(
    'SELECT o.*, c.name AS customer_name FROM outbox o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?', id,
  );

  r.get('/post/:id', (req, res, next) => {
    const row = outboxRow(Number(req.params.id) || 0);
    if (!row) return next();
    return send(res, mailPreviewPage(ctxOf(req), { row, edition: getEdition(db, row.edition_id) }));
  });

  // Die Mail selbst braucht Stile am Element. Sie läuft deshalb abgeschottet in einem Rahmen ohne Skripte.
  r.get('/post/:id/html', (req, res, next) => {
    const row = outboxRow(Number(req.params.id) || 0);
    if (!row) return next();
    res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; sandbox");
    return res.type('html').send(row.html);
  });

  // --- Kunden ----------------------------------------------------------------
  const customerList = () => listCustomers(db).map((c) => ({
    ...c, users: count("SELECT COUNT(*) AS n FROM users WHERE customer_id = ? AND role = 'kunde'", c.id),
  }));
  const customerUsers = (id) => db.all("SELECT * FROM users WHERE customer_id = ? AND role = 'kunde' ORDER BY id", id);
  const showCustomer = (req, res, id, extra = {}, status = 200) => send(res, customerPage(ctxOf(req), {
    customer: getCustomer(db, id), users: customerUsers(id), ...extra,
  }), status);

  r.get('/kunden', (req, res) => send(res, customersPage(ctxOf(req), { customers: customerList() })));

  r.post('/kunden', (req, res) => {
    const b = req.body;
    const f = {
      name: clean(b.name, 120),
      segment: SEGMENTS[b.segment] ? b.segment : 'intralogistik',
      contact: clean(b.contact, 120),
      email: clean(b.email, 160).toLowerCase(),
      licence: cleanAreas(toArray(b.licence)),
    };
    let error = '';
    if (!f.name) error = 'Bitte nennen Sie die Firma.';
    else if (!isEmail(f.email)) error = 'Bitte geben Sie eine gültige E-Mail-Adresse an.';
    else if (emailTaken(f.email)) error = 'Diese E-Mail-Adresse ist schon vergeben.';
    if (error) return send(res, customersPage(ctxOf(req), { customers: customerList(), f, error }), 422);
    const { id, userId } = db.tx(() => {
      const customerId = createCustomer(db, { name: f.name, licence: f.licence, segment: f.segment });
      const u = db.run(
        "INSERT INTO users (email, name, role, customer_id, created_at) VALUES (?, ?, 'kunde', ?, ?)",
        f.email, f.contact, customerId, new Date().toISOString(),
      );
      return { id: customerId, userId: Number(u.lastInsertRowid) };
    });
    return showCustomer(req, res, id, { inviteUrl: inviteUrl(userId), inviteFor: f.contact || f.email });
  });

  r.get('/kunden/:id', (req, res, next) => {
    const id = Number(req.params.id) || 0;
    if (!getCustomer(db, id)) return next();
    return showCustomer(req, res, id);
  });

  r.post('/kunden/:id', (req, res, next) => {
    const customer = getCustomer(db, Number(req.params.id) || 0);
    if (!customer) return next();
    const name = clean(req.body.name, 120);
    if (!name) return showCustomer(req, res, customer.id, { error: 'Bitte nennen Sie die Firma.' }, 422);
    const licence = cleanAreas(toArray(req.body.licence));
    const active = req.body.active === '1' ? 1 : 0;
    // Ein kleineres Lizenzgebiet kürzt auch den persönlichen Filter des Kunden.
    const regions = customer.regions.filter((c) => withinLicence([c], licence));
    db.run(
      'UPDATE customers SET name = ?, licence = ?, regions = ?, active = ? WHERE id = ?',
      name, JSON.stringify(licence), JSON.stringify(regions), active, customer.id,
    );
    if (!active) for (const u of customerUsers(customer.id)) destroyUserSessions(db, u.id);
    return res.redirect(303, `/redaktion/kunden/${customer.id}?m=gespeichert`);
  });

  r.post('/kunden/:id/nutzer', (req, res, next) => {
    const customer = getCustomer(db, Number(req.params.id) || 0);
    if (!customer) return next();
    const email = clean(req.body.email, 160).toLowerCase();
    const contact = clean(req.body.contact, 120);
    if (!isEmail(email)) return showCustomer(req, res, customer.id, { error: 'Bitte geben Sie eine gültige E-Mail-Adresse an.' }, 422);
    if (emailTaken(email)) return showCustomer(req, res, customer.id, { error: 'Diese E-Mail-Adresse ist schon vergeben.' }, 422);
    const u = db.run(
      "INSERT INTO users (email, name, role, customer_id, created_at) VALUES (?, ?, 'kunde', ?, ?)",
      email, contact, customer.id, new Date().toISOString(),
    );
    return showCustomer(req, res, customer.id, { inviteUrl: inviteUrl(Number(u.lastInsertRowid)), inviteFor: contact || email });
  });

  r.post('/kunden/:id/einladung', (req, res, next) => {
    const customer = getCustomer(db, Number(req.params.id) || 0);
    const user = customer && db.get(
      "SELECT * FROM users WHERE id = ? AND customer_id = ? AND role = 'kunde'", Number(req.body.user) || 0, customer.id,
    );
    if (!user) return next();
    return showCustomer(req, res, customer.id, { inviteUrl: inviteUrl(user.id), inviteFor: user.name || user.email });
  });

  // --- Leser -----------------------------------------------------------------
  const showReader = (req, res, newKey = '') => send(res, readerPage(ctxOf(req), {
    hint: db.setting('ingest_hint'), created: db.setting('ingest_created'), newKey, baseUrl: config.baseUrl,
  }));

  r.get('/leser', (req, res) => showReader(req, res));

  r.post('/leser/schluessel', (req, res) => {
    const key = `prl_${newToken(30)}`;
    db.tx(() => {
      db.setSetting('ingest_hash', sha256(key));
      db.setSetting('ingest_hint', key.slice(-4));
      db.setSetting('ingest_created', new Date().toISOString());
    });
    return showReader(req, res, key);
  });

  // --- Konto und Team --------------------------------------------------------
  const admins = () => db.all("SELECT * FROM users WHERE role = 'admin' AND active = 1 ORDER BY id");
  const showAccount = (req, res, extra = {}, status = 200) => send(res, adminAccountPage(ctxOf(req), { admins: admins(), ...extra }), status);

  r.get('/konto', (req, res) => showAccount(req, res));

  r.post('/konto/team', (req, res) => {
    const email = clean(req.body.email, 160).toLowerCase();
    const contact = clean(req.body.contact, 120);
    if (!isEmail(email)) return showAccount(req, res, { error: 'Bitte geben Sie eine gültige E-Mail-Adresse an.' }, 422);
    if (emailTaken(email)) return showAccount(req, res, { error: 'Diese E-Mail-Adresse ist schon vergeben.' }, 422);
    const u = db.run(
      "INSERT INTO users (email, name, role, created_at) VALUES (?, ?, 'admin', ?)", email, contact, new Date().toISOString(),
    );
    return showAccount(req, res, { inviteUrl: inviteUrl(Number(u.lastInsertRowid)), inviteFor: contact || email });
  });

  r.post('/konto/passwort', async (req, res) => {
    const user = db.get('SELECT * FROM users WHERE id = ?', req.user.id);
    const pw = String(req.body.password || '');
    let problem = '';
    if (!(await verifyPassword(String(req.body.current || ''), user.password_hash))) problem = 'Das aktuelle Passwort stimmt nicht.';
    else problem = passwordProblem(pw) || (pw !== String(req.body.password2 || '') ? 'Die beiden neuen Passwörter sind nicht gleich.' : '');
    if (problem) return showAccount(req, res, { pwError: problem }, 422);
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(pw), user.id);
    destroyUserSessions(db, user.id);
    clearCookie(res, SESSION_COOKIE, req.secureCookies);
    return res.redirect(303, '/anmelden');
  });

  return r;
}
