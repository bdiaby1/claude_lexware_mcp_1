// Datenbank: eine einzige SQLite-Datei. Sie ist das Archiv.
// Die Datei liegt in DATA_DIR und gehört nicht in den Code-Ordner eines Deployments.

import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  segment TEXT NOT NULL DEFAULT 'intralogistik',
  active INTEGER NOT NULL DEFAULT 1,
  licence TEXT NOT NULL DEFAULT '[]',
  offer TEXT NOT NULL DEFAULT '',
  buyers TEXT NOT NULL DEFAULT '',
  regions TEXT NOT NULL DEFAULT '[]',
  types TEXT NOT NULL DEFAULT '[]',
  min_area INTEGER,
  min_invest INTEGER,
  setup_done INTEGER NOT NULL DEFAULT 0,
  mail_enabled INTEGER NOT NULL DEFAULT 1,
  mcp_token_hash TEXT,
  mcp_token_hint TEXT,
  mcp_token_created TEXT,
  mcp_last_used TEXT,
  mcp_calls INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('admin', 'kunde')),
  customer_id INTEGER REFERENCES customers(id) ON DELETE CASCADE,
  password_hash TEXT,
  invite_hash TEXT,
  invite_expires TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  last_login TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS editions (
  id INTEGER PRIMARY KEY,
  date TEXT NOT NULL,
  year INTEGER NOT NULL,
  week INTEGER NOT NULL,
  closed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  company TEXT NOT NULL,
  company_key TEXT NOT NULL,
  type TEXT NOT NULL,
  sector TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL,
  region TEXT NOT NULL,
  place TEXT NOT NULL DEFAULT '',
  area_m2 INTEGER,
  invest_eur INTEGER,
  summary TEXT NOT NULL DEFAULT '',
  next_step TEXT NOT NULL DEFAULT '',
  phase INTEGER NOT NULL DEFAULT 1,
  first_edition_id INTEGER REFERENCES editions(id),
  last_edition_id INTEGER REFERENCES editions(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS projects_company_key ON projects(company_key);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  phase INTEGER NOT NULL,
  event_date TEXT NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  source_name TEXT NOT NULL DEFAULT '',
  source_url TEXT,
  source_ref TEXT,
  status TEXT NOT NULL DEFAULT 'entwurf' CHECK (status IN ('entwurf', 'freigegeben', 'verworfen')),
  origin TEXT NOT NULL DEFAULT 'redaktion' CHECK (origin IN ('redaktion', 'leser')),
  draft TEXT NOT NULL DEFAULT '{}',
  dedupe_key TEXT NOT NULL,
  checked_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  checked_at TEXT,
  edition_id INTEGER REFERENCES editions(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_project ON events(project_id);
CREATE INDEX IF NOT EXISTS events_edition ON events(edition_id);
CREATE INDEX IF NOT EXISTS events_status ON events(status);
CREATE INDEX IF NOT EXISTS events_dedupe ON events(dedupe_key);

CREATE TABLE IF NOT EXISTS watchlist (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  company TEXT NOT NULL,
  company_key TEXT NOT NULL,
  UNIQUE (customer_id, company_key)
);

-- Entscheidung des Kunden zu einem Projekt. Ohne Zeile liegt das Projekt im Eingang.
CREATE TABLE IF NOT EXISTS decisions (
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('uebernommen', 'aussortiert')),
  reason TEXT NOT NULL DEFAULT '',
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  decided_at TEXT NOT NULL,
  PRIMARY KEY (customer_id, project_id)
);

CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  edition_id INTEGER NOT NULL REFERENCES editions(id) ON DELETE CASCADE,
  recipients TEXT NOT NULL,
  subject TEXT NOT NULL,
  html TEXT NOT NULL,
  text TEXT NOT NULL,
  items INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  error TEXT,
  UNIQUE (customer_id, edition_id)
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

function norm(v) {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
}

export function openDb(file) {
  // Ordner und Datei gehören nur dem eigenen Konto. Das zählt auf einem Server, den sich mehrere Kunden teilen.
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const raw = new DatabaseSync(file);
  if (file !== ':memory:') {
    try {
      fs.chmodSync(file, 0o600);
    } catch {
      // Manche Dateisysteme kennen keine Rechte. Dann bleibt es beim Standard.
    }
  }
  raw.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  raw.exec(SCHEMA);

  const cache = new Map();
  const stmt = (sql) => {
    let s = cache.get(sql);
    if (!s) {
      s = raw.prepare(sql);
      cache.set(sql, s);
    }
    return s;
  };

  let depth = 0;
  const db = {
    get: (sql, ...p) => stmt(sql).get(...p.map(norm)),
    all: (sql, ...p) => stmt(sql).all(...p.map(norm)),
    run: (sql, ...p) => stmt(sql).run(...p.map(norm)),
    exec: (sql) => raw.exec(sql),
    /** Führt fn in einer Transaktion aus. Verschachtelte Aufrufe laufen in der äußeren mit. */
    tx(fn) {
      if (depth > 0) return fn();
      raw.exec('BEGIN IMMEDIATE');
      depth += 1;
      try {
        const out = fn();
        raw.exec('COMMIT');
        return out;
      } catch (err) {
        raw.exec('ROLLBACK');
        throw err;
      } finally {
        depth -= 1;
      }
    },
    setting(key, fallback = null) {
      const row = db.get('SELECT value FROM settings WHERE key = ?', key);
      return row ? row.value : fallback;
    },
    setSetting(key, value) {
      db.run(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        key, String(value),
      );
    },
    close() {
      cache.clear();
      raw.close();
    },
  };
  return db;
}
