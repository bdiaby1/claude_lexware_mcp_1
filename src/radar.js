// Datenzugriff für Kunden, Redaktion, Ausgaben und Archiv.
// Regel: Kunden sehen nur, was in einer abgeschlossenen Ausgabe steht und in ihrem Lizenzgebiet liegt.

import {
  EVENT_KINDS, REASONS, companyKey, inLicence, isoWeek, keyMatches, matchesFilter, sizeCheck, sortStories, todayBerlin, zoneOf,
} from './core.js';

const nowIso = () => new Date().toISOString();
const parseList = (s) => {
  try {
    const v = JSON.parse(s || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

// ---------------------------------------------------------------------------
// Kunden

export function parseCustomer(row) {
  if (!row) return null;
  return { ...row, licence: parseList(row.licence), regions: parseList(row.regions), types: parseList(row.types) };
}

export function getCustomer(db, id) {
  return parseCustomer(db.get('SELECT * FROM customers WHERE id = ?', id));
}

export function listCustomers(db) {
  return db.all('SELECT * FROM customers ORDER BY active DESC, name COLLATE NOCASE').map(parseCustomer);
}

export function createCustomer(db, { name, licence = [], segment = 'intralogistik' }) {
  const r = db.run(
    'INSERT INTO customers (name, segment, licence, created_at) VALUES (?, ?, ?, ?)',
    name, segment, JSON.stringify(licence), nowIso(),
  );
  return Number(r.lastInsertRowid);
}

export function saveFilter(db, customerId, f) {
  db.run(
    `UPDATE customers SET offer = ?, buyers = ?, regions = ?, types = ?, min_area = ?, min_invest = ?, setup_done = 1
      WHERE id = ?`,
    f.offer, f.buyers, JSON.stringify(f.regions), JSON.stringify(f.types), f.min_area, f.min_invest, customerId,
  );
}

export function customerRecipients(db, customerId) {
  return db.all(
    "SELECT email FROM users WHERE customer_id = ? AND role = 'kunde' AND active = 1 AND password_hash IS NOT NULL ORDER BY id",
    customerId,
  ).map((r) => r.email);
}

// ---------------------------------------------------------------------------
// Wunschliste

export function watchEntries(db, customerId) {
  return db.all('SELECT * FROM watchlist WHERE customer_id = ? ORDER BY company COLLATE NOCASE', customerId);
}

export function watchKeys(db, customerId) {
  return db.all('SELECT company_key FROM watchlist WHERE customer_id = ?', customerId).map((r) => r.company_key);
}

export const WATCH_MAX = 2000;

/** Fügt Firmennamen hinzu. Gibt zurück, wie viele neu waren und wie viele übersprungen wurden. */
export function addWatch(db, customerId, names) {
  let added = 0;
  let skipped = 0;
  db.tx(() => {
    let count = db.get('SELECT COUNT(*) AS n FROM watchlist WHERE customer_id = ?', customerId).n;
    for (const rawName of names) {
      const company = String(rawName || '').trim().replace(/\s+/g, ' ').slice(0, 160);
      const key = companyKey(company);
      if (!key || count >= WATCH_MAX) {
        if (company) skipped += 1;
        continue;
      }
      const r = db.run(
        'INSERT OR IGNORE INTO watchlist (customer_id, company, company_key) VALUES (?, ?, ?)',
        customerId, company, key,
      );
      if (r.changes) {
        added += 1;
        count += 1;
      } else skipped += 1;
    }
  });
  return { added, skipped };
}

export function removeWatch(db, customerId, id) {
  db.run('DELETE FROM watchlist WHERE customer_id = ? AND id = ?', customerId, id);
}

export function clearWatch(db, customerId) {
  db.run('DELETE FROM watchlist WHERE customer_id = ?', customerId);
}

const onWatch = (project, keys) => keys.some((k) => keyMatches(k, project.company_key));

// ---------------------------------------------------------------------------
// Ausgaben

export function latestEdition(db) {
  return db.get('SELECT * FROM editions ORDER BY date DESC, id DESC LIMIT 1') || null;
}

export function getEdition(db, id) {
  return db.get('SELECT * FROM editions WHERE id = ?', id) || null;
}

export function listEditions(db, limit = 60) {
  return db.all('SELECT * FROM editions ORDER BY date DESC, id DESC LIMIT ?', limit);
}

function publishedEvents(db, where, ...params) {
  return db.all(
    `SELECT * FROM events WHERE status = 'freigegeben' AND edition_id IS NOT NULL AND ${where}
      ORDER BY event_date DESC, id DESC`,
    ...params,
  );
}

function projectsById(db, ids) {
  const map = new Map();
  for (const id of new Set(ids)) {
    const p = db.get('SELECT * FROM projects WHERE id = ?', id);
    if (p) map.set(p.id, p);
  }
  return map;
}

/**
 * Meldungen einer Ausgabe für einen Kunden: je Projekt ein Eintrag mit den Ereignissen dieser Ausgabe.
 * personal = true wendet den persönlichen Filter an, sonst gilt nur das Lizenzgebiet.
 */
export function editionItems(db, edition, customer, { personal = true } = {}) {
  const events = publishedEvents(db, 'edition_id = ?', edition.id);
  const projects = projectsById(db, events.map((e) => e.project_id));
  const keys = watchKeys(db, customer.id);
  const byProject = new Map();
  for (const ev of events) {
    const project = projects.get(ev.project_id);
    if (!project) continue;
    if (personal ? !matchesFilter(project, customer) : !inLicence(project, customer)) continue;
    if (!byProject.has(project.id)) {
      byProject.set(project.id, {
        project,
        events: [],
        isNew: project.first_edition_id === edition.id,
        watch: onWatch(project, keys),
        sizeUnknown: sizeCheck(project, customer).unknown,
      });
    }
    byProject.get(project.id).events.push(ev);
  }
  return sortStories([...byProject.values()]);
}

/** Zählt für jede Ausgabe, wie viele Projekte der Kunde darin sieht. */
export function editionCounts(db, editions, customer) {
  return editions.map((ed) => ({ ...ed, count: editionItems(db, ed, customer).length }));
}

// ---------------------------------------------------------------------------
// Archiv

export function archive(db, customer, f = {}) {
  const keys = watchKeys(db, customer.id);
  const q = String(f.q || '').trim().toLowerCase();
  let rows = db.all('SELECT * FROM projects WHERE first_edition_id IS NOT NULL ORDER BY updated_at DESC, id DESC');
  rows = rows.filter((p) => (f.personal === false ? inLicence(p, customer) : matchesFilter(p, customer)));
  if (f.phase) rows = rows.filter((p) => p.phase === Number(f.phase));
  if (f.zone) rows = rows.filter((p) => zoneOf(p.phase) === f.zone);
  if (f.type) rows = rows.filter((p) => p.type === f.type);
  if (f.country) rows = rows.filter((p) => p.country === f.country);
  if (q) {
    rows = rows.filter((p) => [p.title, p.company, p.place, p.sector, p.summary].join(' ').toLowerCase().includes(q));
  }
  const decided = decisionsOf(db, customer.id);
  let items = rows.map((project) => ({ project, watch: onWatch(project, keys), status: decided.get(project.id)?.status || '' }));
  if (f.watch) items = items.filter((i) => i.watch);
  const total = items.length;
  const limit = Math.min(Math.max(Number(f.limit) || 50, 1), 200);
  const offset = Math.max(Number(f.offset) || 0, 0);
  items = items.slice(offset, offset + limit);
  for (const item of items) {
    item.last = db.get(
      `SELECT * FROM events WHERE project_id = ? AND status = 'freigegeben' AND edition_id IS NOT NULL
        ORDER BY event_date DESC, id DESC LIMIT 1`,
      item.project.id,
    ) || null;
  }
  return { items, total, limit, offset };
}

/** Ein Projekt mit seiner veröffentlichten Geschichte. Außerhalb der Lizenz: null. */
export function projectFor(db, customer, id) {
  const project = db.get('SELECT * FROM projects WHERE id = ? AND first_edition_id IS NOT NULL', id);
  if (!project || !inLicence(project, customer)) return null;
  const events = publishedEvents(db, 'project_id = ?', project.id);
  const latest = latestEdition(db);
  return {
    project,
    events,
    watch: onWatch(project, watchKeys(db, customer.id)),
    inFilter: matchesFilter(project, customer),
    isNew: Boolean(latest) && project.first_edition_id === latest.id,
    hasNews: Boolean(latest) && events.some((e) => e.edition_id === latest.id),
    sizeUnknown: sizeCheck(project, customer).unknown,
    ...decisionState(db, customer.id, project.id),
  };
}

function decisionState(db, customerId, projectId) {
  const d = db.get('SELECT status, reason, decided_at FROM decisions WHERE customer_id = ? AND project_id = ?', customerId, projectId);
  return { status: d?.status || '', reason: d?.reason || '', decidedAt: d?.decided_at || '' };
}

// ---------------------------------------------------------------------------
// Eingang: der Kunde prüft jedes Projekt und entscheidet

export const DECISIONS = { uebernommen: 'Übernommen', aussortiert: 'Aussortiert' };

/** Entscheidungen eines Kunden: Projekt-Nummer -> { status, reason, decided_at }. */
export function decisionsOf(db, customerId) {
  const map = new Map();
  for (const row of db.all('SELECT project_id, status, reason, decided_at FROM decisions WHERE customer_id = ?', customerId)) {
    map.set(row.project_id, row);
  }
  return map;
}

/**
 * Speichert die Entscheidung. Ein leerer Status nimmt sie zurück: das Projekt liegt wieder im Eingang.
 * Einen Grund gibt es nur beim Aussortieren. Außerhalb der Lizenz oder unveröffentlicht: false. Dann ändert sich nichts.
 */
export function decide(db, customer, projectId, status, { userId = null, reason = '' } = {}) {
  if (status && !DECISIONS[status]) return false;
  const project = db.get('SELECT * FROM projects WHERE id = ? AND first_edition_id IS NOT NULL', projectId);
  if (!project || !inLicence(project, customer)) return false;
  if (!status) {
    db.run('DELETE FROM decisions WHERE customer_id = ? AND project_id = ?', customer.id, project.id);
    return true;
  }
  const why = status === 'aussortiert' && REASONS[reason] ? reason : '';
  db.run(
    `INSERT INTO decisions (customer_id, project_id, status, reason, user_id, decided_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (customer_id, project_id) DO UPDATE SET
        status = excluded.status, reason = excluded.reason, user_id = excluded.user_id, decided_at = excluded.decided_at`,
    customer.id, project.id, status, why, userId, nowIso(),
  );
  return true;
}

/**
 * Alle Projekte eines Kunden als Karten: mit ganzem Verlauf, Wunschliste und Entscheidung.
 * Dabei ist, was zum Suchprofil passt. Ein entschiedenes Projekt bleibt, auch wenn das Profil sich ändert.
 */
export function workItems(db, customer) {
  const latest = latestEdition(db);
  const keys = watchKeys(db, customer.id);
  const decided = decisionsOf(db, customer.id);
  const byProject = new Map();
  for (const ev of publishedEvents(db, '1 = 1')) {
    if (!byProject.has(ev.project_id)) byProject.set(ev.project_id, []);
    byProject.get(ev.project_id).push(ev);
  }
  const items = [];
  for (const project of db.all('SELECT * FROM projects WHERE first_edition_id IS NOT NULL')) {
    const events = byProject.get(project.id);
    if (!events || !inLicence(project, customer)) continue;
    const d = decided.get(project.id);
    const inFilter = matchesFilter(project, customer);
    if (!inFilter && !d) continue;
    items.push({
      project,
      events,
      watch: onWatch(project, keys),
      inFilter,
      isNew: Boolean(latest) && project.first_edition_id === latest.id,
      hasNews: Boolean(latest) && events.some((e) => e.edition_id === latest.id),
      sizeUnknown: sizeCheck(project, customer).unknown,
      status: d?.status || '',
      reason: d?.reason || '',
      decidedAt: d?.decided_at || '',
    });
  }
  return sortStories(items);
}

/** Zähler für das Menü: was noch zu prüfen ist und was übernommen wurde. */
export function navCounts(db, customer) {
  const items = workItems(db, customer);
  return {
    open: items.filter((i) => !i.status).length,
    taken: items.filter((i) => i.status === 'uebernommen').length,
  };
}

/** Projekte im Lizenzgebiet, deren Firma auf der Wunschliste steht. */
export function watchHits(db, customer) {
  const keys = watchKeys(db, customer.id);
  if (!keys.length) return [];
  return db.all('SELECT * FROM projects WHERE first_edition_id IS NOT NULL ORDER BY updated_at DESC, id DESC')
    .filter((p) => inLicence(p, customer) && onWatch(p, keys));
}

// ---------------------------------------------------------------------------
// Redaktion: Meldungen aufnehmen, prüfen, freigeben

export function dedupeKey({ source_url, company, kind, event_date }) {
  const url = String(source_url || '').trim().toLowerCase().replace(/[#?].*$/, '').replace(/\/+$/, '');
  return url ? `u|${url}|${kind}|${event_date}` : `c|${companyKey(company)}|${kind}|${event_date}`;
}

/**
 * Nimmt einen Entwurf auf. Kennt das Archiv dieselbe Meldung schon (auch eine verworfene),
 * wird nichts angelegt. So kommt nichts doppelt in den Eingang.
 */
export function addDraft(db, d, origin = 'redaktion') {
  const key = dedupeKey({ source_url: d.source_url, company: d.company, kind: d.kind, event_date: d.event_date });
  const known = db.get('SELECT id, status FROM events WHERE dedupe_key = ? LIMIT 1', key);
  if (known) return { id: known.id, duplicate: true };
  const draft = {
    company: d.company, title: d.title, type: d.type, sector: d.sector || '', country: d.country, region: d.region,
    place: d.place || '', area_m2: d.area_m2 ?? null, invest_eur: d.invest_eur ?? null, summary: d.summary || '',
    next_step: d.next_step || '',
  };
  const r = db.run(
    `INSERT INTO events (project_id, kind, phase, event_date, text, source_name, source_url, source_ref, status, origin,
                         draft, dedupe_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'entwurf', ?, ?, ?, ?)`,
    d.project_id ?? null, d.kind, EVENT_KINDS[d.kind].phase, d.event_date, d.text || '', d.source_name || '',
    d.source_url || null, d.source_ref || null, origin, JSON.stringify(draft), key, nowIso(),
  );
  return { id: Number(r.lastInsertRowid), duplicate: false };
}

export function getEvent(db, id) {
  const ev = db.get('SELECT * FROM events WHERE id = ?', id);
  if (!ev) return null;
  let draft = {};
  try {
    draft = JSON.parse(ev.draft || '{}');
  } catch {
    draft = {};
  }
  return { ...ev, draft };
}

/** Projekte, zu denen ein Entwurf gehören könnte: gleiche Firma, gleiches Land. */
export function similarProjects(db, company, country) {
  const key = companyKey(company);
  if (!key) return [];
  return db.all('SELECT * FROM projects WHERE country = ? ORDER BY updated_at DESC', country)
    .filter((p) => keyMatches(key, p.company_key))
    .slice(0, 5);
}

/** Speichert die Angaben eines Entwurfs, ohne ihn freizugeben. */
export function saveDraft(db, id, d) {
  const draft = {
    company: d.company || '', title: d.title || '', type: d.type, sector: d.sector || '', country: d.country || '',
    region: d.region || '', place: d.place || '', area_m2: d.area_m2 ?? null, invest_eur: d.invest_eur ?? null,
    summary: d.summary || '', next_step: d.next_step || '',
  };
  db.run(
    `UPDATE events SET project_id = ?, kind = ?, phase = ?, event_date = ?, text = ?, source_name = ?, source_url = ?,
            source_ref = ?, draft = ?, dedupe_key = ?
      WHERE id = ? AND edition_id IS NULL`,
    d.project_id ?? null, d.kind, EVENT_KINDS[d.kind].phase, d.event_date, d.text || '', d.source_name || '', d.source_url || null,
    d.source_ref || null, JSON.stringify(draft),
    dedupeKey({ source_url: d.source_url, company: d.company, kind: d.kind, event_date: d.event_date }), id,
  );
}

/**
 * Gibt eine Meldung frei. Ohne project_id entsteht ein neues Projekt aus den Angaben.
 * Mit project_id kommt das Ereignis zum bestehenden Projekt; dessen Stammdaten bleiben,
 * nur bisher unbekannte Größen werden ergänzt.
 */
export function releaseEvent(db, id, d, userId) {
  return db.tx(() => {
    saveDraft(db, id, d);
    let projectId = d.project_id ?? null;
    const phase = EVENT_KINDS[d.kind].phase;
    if (projectId) {
      const p = db.get('SELECT * FROM projects WHERE id = ?', projectId);
      if (!p) throw new Error('Projekt nicht gefunden');
      db.run(
        'UPDATE projects SET area_m2 = COALESCE(area_m2, ?), invest_eur = COALESCE(invest_eur, ?) WHERE id = ?',
        d.area_m2 ?? null, d.invest_eur ?? null, projectId,
      );
    } else {
      const r = db.run(
        `INSERT INTO projects (title, company, company_key, type, sector, country, region, place, area_m2, invest_eur,
                               summary, next_step, phase, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        d.title, d.company, companyKey(d.company), d.type, d.sector || '', d.country, d.region, d.place || '',
        d.area_m2 ?? null, d.invest_eur ?? null, d.summary || '', d.next_step || '', phase, nowIso(), nowIso(),
      );
      projectId = Number(r.lastInsertRowid);
    }
    db.run(
      "UPDATE events SET project_id = ?, status = 'freigegeben', checked_by = ?, checked_at = ? WHERE id = ? AND edition_id IS NULL",
      projectId, userId, nowIso(), id,
    );
    return projectId;
  });
}

/** Löst eine noch nicht veröffentlichte Meldung von einem Projekt, das nur durch sie entstand. */
function detachUnpublished(db, id) {
  const ev = db.get('SELECT project_id FROM events WHERE id = ? AND edition_id IS NULL', id);
  if (!ev?.project_id) return;
  const p = db.get('SELECT id, first_edition_id FROM projects WHERE id = ?', ev.project_id);
  if (!p || p.first_edition_id != null) return;
  const others = db.get(
    "SELECT COUNT(*) AS n FROM events WHERE project_id = ? AND id <> ? AND status <> 'verworfen'", p.id, id,
  ).n;
  if (others) return;
  // Verworfene Meldungen bleiben als Gedächtnis im Archiv, nur ohne Projekt.
  db.run('UPDATE events SET project_id = NULL WHERE project_id = ?', p.id);
  db.run('DELETE FROM projects WHERE id = ?', p.id);
}

export function rejectEvent(db, id, userId) {
  db.tx(() => {
    detachUnpublished(db, id);
    db.run(
      "UPDATE events SET status = 'verworfen', checked_by = ?, checked_at = ? WHERE id = ? AND edition_id IS NULL",
      userId, nowIso(), id,
    );
  });
}

export function reopenEvent(db, id) {
  db.tx(() => {
    detachUnpublished(db, id);
    db.run("UPDATE events SET status = 'entwurf' WHERE id = ? AND edition_id IS NULL", id);
  });
}

// ---------------------------------------------------------------------------
// Redaktion: Archiv pflegen

export function adminProjects(db, q = '') {
  const needle = String(q || '').trim().toLowerCase();
  const rows = db.all('SELECT * FROM projects ORDER BY updated_at DESC, id DESC');
  if (!needle) return rows.slice(0, 300);
  return rows.filter((p) => [p.title, p.company, p.place, p.sector, `nr ${p.id}`].join(' ').toLowerCase().includes(needle)).slice(0, 300);
}

export function getProject(db, id) {
  return db.get('SELECT * FROM projects WHERE id = ?', id) || null;
}

export function projectEvents(db, projectId) {
  return db.all(
    `SELECT e.*, ed.week AS ed_week, ed.date AS ed_date FROM events e LEFT JOIN editions ed ON ed.id = e.edition_id
      WHERE e.project_id = ? ORDER BY e.event_date DESC, e.id DESC`,
    projectId,
  );
}

export function updateProject(db, id, d) {
  db.run(
    `UPDATE projects SET title = ?, company = ?, company_key = ?, type = ?, sector = ?, country = ?, region = ?, place = ?,
            area_m2 = ?, invest_eur = ?, summary = ?, next_step = ? WHERE id = ?`,
    d.title, d.company, companyKey(d.company), d.type, d.sector || '', d.region.slice(0, 2), d.region, d.place || '',
    d.area_m2 ?? null, d.invest_eur ?? null, d.summary || '', d.next_step || '', id,
  );
}

export function inbox(db) {
  return db.all("SELECT id FROM events WHERE status = 'entwurf' ORDER BY created_at DESC, id DESC").map((r) => getEvent(db, r.id));
}

export function waitingEvents(db) {
  return db.all(
    `SELECT e.*, p.title AS p_title, p.company AS p_company, p.region AS p_region, p.country AS p_country
       FROM events e JOIN projects p ON p.id = e.project_id
      WHERE e.status = 'freigegeben' AND e.edition_id IS NULL ORDER BY e.checked_at DESC`,
  );
}

/**
 * Schließt eine Ausgabe ab: alle freigegebenen, noch nicht veröffentlichten Meldungen kommen hinein.
 * Erst jetzt werden sie für Kunden sichtbar und die Phase der Projekte rückt nach.
 */
export function closeEdition(db, date = todayBerlin()) {
  return db.tx(() => {
    const waiting = db.all("SELECT id, project_id FROM events WHERE status = 'freigegeben' AND edition_id IS NULL");
    if (!waiting.length) return null;
    const { year, week } = isoWeek(date);
    const r = db.run('INSERT INTO editions (date, year, week, closed_at) VALUES (?, ?, ?, ?)', date, year, week, nowIso());
    const editionId = Number(r.lastInsertRowid);
    for (const ev of waiting) db.run('UPDATE events SET edition_id = ? WHERE id = ?', editionId, ev.id);
    for (const projectId of new Set(waiting.map((e) => e.project_id))) {
      const top = db.get(
        "SELECT MAX(phase) AS phase FROM events WHERE project_id = ? AND status = 'freigegeben' AND edition_id IS NOT NULL",
        projectId,
      );
      db.run(
        `UPDATE projects SET phase = ?, first_edition_id = COALESCE(first_edition_id, ?), last_edition_id = ?, updated_at = ?
          WHERE id = ?`,
        top.phase, editionId, editionId, nowIso(), projectId,
      );
    }
    return getEdition(db, editionId);
  });
}

export function editionEvents(db, editionId) {
  return db.all(
    `SELECT e.*, p.title AS p_title, p.company AS p_company, p.region AS p_region, p.country AS p_country
       FROM events e JOIN projects p ON p.id = e.project_id WHERE e.edition_id = ? ORDER BY p.company, e.event_date`,
    editionId,
  );
}

export function stats(db) {
  const n = (sql, ...p) => db.get(sql, ...p).n;
  return {
    drafts: n("SELECT COUNT(*) AS n FROM events WHERE status = 'entwurf'"),
    waiting: n("SELECT COUNT(*) AS n FROM events WHERE status = 'freigegeben' AND edition_id IS NULL"),
    projects: n('SELECT COUNT(*) AS n FROM projects WHERE first_edition_id IS NOT NULL'),
    customers: n('SELECT COUNT(*) AS n FROM customers WHERE active = 1'),
    editions: n('SELECT COUNT(*) AS n FROM editions'),
  };
}
