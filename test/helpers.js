// Hilfen für die Tests: eine App mit leerer Datenbank im Speicher und ein kleiner Browser-Ersatz mit Cookies.

import { hashPassword } from '../src/auth.js';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { addDraft, closeEdition, createCustomer, releaseEvent, saveFilter } from '../src/radar.js';

export const PASSWORD = 'nur-fuer-den-test-1';

export async function startApp(extraConfig = {}) {
  const db = openDb(':memory:');
  const config = {
    root: new URL('..', import.meta.url).pathname.replace(/\/$/, ''),
    port: 0,
    dataDir: '',
    baseUrl: 'http://test.local',
    production: false,
    quiet: true,
    smtpUrl: '',
    mailFrom: '',
    product: 'Projektradar',
    ...extraConfig,
  };
  const app = createApp({ config, db });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    db,
    config,
    url,
    async stop() {
      await new Promise((resolve) => server.close(resolve));
      db.close();
    },
  };
}

/**
 * Ein Besucher mit eigenem Cookie-Speicher. Folgt Weiterleitungen nicht von selbst.
 * `extraHeaders` gehen bei jeder Anfrage mit, zum Beispiel der Absender hinter einem Proxy.
 */
export function visitor(base, extraHeaders = {}) {
  const jar = new Map();
  const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const store = (res) => {
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i).trim();
      const value = pair.slice(i + 1).trim();
      if (/Max-Age=0/i.test(line) || value === '') jar.delete(name);
      else jar.set(name, value);
    }
  };
  const v = {
    jar,
    async get(path) {
      const res = await fetch(base + path, { headers: { ...extraHeaders, cookie: cookieHeader() }, redirect: 'manual' });
      store(res);
      return { status: res.status, location: res.headers.get('location'), headers: res.headers, text: await res.text() };
    },
    /** Sendet ein Formular. Das Formular-Geheimnis kommt von der Seite `from` (oder wird direkt übergeben). */
    async post(path, fields = {}, { from = null, csrf = undefined } = {}) {
      let token = csrf;
      if (token === undefined) {
        const page = await v.get(from || path);
        token = /name="_csrf" value="([^"]+)"/.exec(page.text)?.[1] || '';
      }
      const body = new URLSearchParams();
      if (token !== null) body.set('_csrf', token);
      for (const [k, val] of Object.entries(fields)) {
        if (Array.isArray(val)) for (const x of val) body.append(k, x);
        else body.set(k, val);
      }
      const res = await fetch(base + path, {
        method: 'POST',
        headers: { ...extraHeaders, cookie: cookieHeader(), 'content-type': 'application/x-www-form-urlencoded' },
        body,
        redirect: 'manual',
      });
      store(res);
      return { status: res.status, location: res.headers.get('location'), headers: res.headers, text: await res.text() };
    },
    async login(email, password = PASSWORD) {
      return v.post('/anmelden', { email, password });
    },
  };
  return v;
}

export async function addAdmin(db, email = 'redaktion@test.example') {
  const r = db.run(
    "INSERT INTO users (email, name, role, password_hash, created_at) VALUES (?, 'Redaktion', 'admin', ?, ?)",
    email, await hashPassword(PASSWORD), new Date().toISOString(),
  );
  return { id: Number(r.lastInsertRowid), email };
}

/** Legt einen fertig eingerichteten Kunden mit einem Nutzer an. */
export async function addCustomer(db, { name, email, licence = [], filter = {} }) {
  const id = createCustomer(db, { name, licence });
  db.run(
    "INSERT INTO users (email, name, role, customer_id, password_hash, created_at) VALUES (?, ?, 'kunde', ?, ?, ?)",
    email, name, id, await hashPassword(PASSWORD), new Date().toISOString(),
  );
  saveFilter(db, id, { offer: 'Lagertechnik', buyers: 'Betreiber', regions: [], types: [], min_area: null, min_invest: null, ...filter });
  return { id, email };
}

let counter = 0;

/** Eine Meldung wie aus dem Formular der Redaktion. */
export function meldung(over = {}) {
  counter += 1;
  return {
    project_id: null,
    company: `Muster Firma ${counter} GmbH`,
    title: `Neues Lager ${counter}`,
    type: 'lager',
    sector: 'Handel',
    country: (over.region || 'DE-HE').slice(0, 2),
    region: 'DE-HE',
    place: 'Raum Test',
    area_m2: 20000,
    invest_eur: 30000000,
    summary: 'Ein Testprojekt.',
    next_step: '',
    kind: 'bauantrag',
    event_date: '2026-12-10',
    text: 'Der Bauantrag ist gestellt.',
    source_name: 'Amtsblatt (Test)',
    source_url: '',
    source_ref: `T-${counter}`,
    ...over,
  };
}

/** Nimmt eine Meldung auf, gibt sie frei und liefert die Nummer des Projekts. */
export function publish(db, adminId, over = {}) {
  const d = meldung(over);
  const { id } = addDraft(db, d, 'redaktion');
  return { eventId: id, projectId: releaseEvent(db, id, d, adminId) };
}

export { closeEdition };
