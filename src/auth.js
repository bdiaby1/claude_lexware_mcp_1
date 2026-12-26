// Anmeldung: Passwörter, Sitzungen, Einladungen, Schutz gegen fremde Formulare (CSRF)
// und eine einfache Bremse gegen Passwort-Raten.

import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1 };
const DUMMY_SALT = crypto.randomBytes(16);

export const SESSION_COOKIE = 'pr_session';
export const CSRF_COOKIE = 'pr_csrf';

/**
 * Namen der Cookies. Unter https tragen sie die Vorsilbe __Host-.
 * Der Browser nimmt ein solches Cookie nur von genau dieser Adresse an.
 * Eine andere Seite unter derselben Domain kann es der App dann nicht unterschieben.
 */
export function cookieNames(secure) {
  return secure
    ? { session: `__Host-${SESSION_COOKIE}`, csrf: `__Host-${CSRF_COOKIE}` }
    : { session: SESSION_COOKIE, csrf: CSRF_COOKIE };
}
export const SESSION_DAYS = 14;
export const INVITE_DAYS = 14;
/** Mindestlänge für Passwörter. Die Sperre nach zu vielen Fehlversuchen schützt zusätzlich. */
export const MIN_PASSWORD = 8;
/** Platzhalter für ein Konto ohne nutzbares Passwort. Kein Passwort passt darauf, also meldet sich damit niemand an. */
export const LOCKED_PASSWORD = '!';

export const newToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

export function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(password), salt, 64, SCRYPT);
  return `scrypt$${SCRYPT.N}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(password, stored) {
  const [alg, n, salt, hash] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !salt || !hash) {
    // Gleiche Rechenzeit, auch wenn es das Konto nicht gibt.
    await scrypt(String(password), DUMMY_SALT, 64, SCRYPT);
    return false;
  }
  const key = await scrypt(String(password), Buffer.from(salt, 'base64url'), 64, { ...SCRYPT, N: Number(n) });
  const ref = Buffer.from(hash, 'base64url');
  return key.length === ref.length && crypto.timingSafeEqual(key, ref);
}

export function passwordProblem(pw) {
  const s = String(pw || '');
  if (s.length < MIN_PASSWORD) return `Das Passwort braucht mindestens ${MIN_PASSWORD} Zeichen.`;
  if (s.length > 200) return 'Das Passwort ist zu lang.';
  return null;
}

// ---------------------------------------------------------------------------
// Cookies

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      // unlesbares Cookie ignorieren
    }
  }
  return out;
}

export function setCookie(res, name, value, { maxAge, secure }) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (maxAge != null) parts.push(`Max-Age=${maxAge}`);
  if (secure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

export function clearCookie(res, name, secure) {
  setCookie(res, name, '', { maxAge: 0, secure });
}

// ---------------------------------------------------------------------------
// Sitzungen

const iso = (d) => d.toISOString();
const inDays = (days) => iso(new Date(Date.now() + days * 86400000));

export function createSession(db, userId) {
  const token = newToken();
  const csrf = newToken(18);
  db.run(
    'INSERT INTO sessions (token_hash, user_id, csrf, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
    sha256(token), userId, csrf, iso(new Date()), inDays(SESSION_DAYS),
  );
  db.run('UPDATE users SET last_login = ? WHERE id = ?', iso(new Date()), userId);
  return { token, csrf };
}

export function findSession(db, token) {
  if (!token) return null;
  return db.get(
    `SELECT s.token_hash, s.csrf, u.id, u.email, u.name, u.role, u.customer_id
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`,
    sha256(token), iso(new Date()),
  ) || null;
}

export function destroySession(db, token) {
  if (token) db.run('DELETE FROM sessions WHERE token_hash = ?', sha256(token));
}

export function destroyUserSessions(db, userId) {
  db.run('DELETE FROM sessions WHERE user_id = ?', userId);
}

export function purgeExpired(db) {
  db.run('DELETE FROM sessions WHERE expires_at <= ?', iso(new Date()));
}

// ---------------------------------------------------------------------------
// Einladungen: ein Link, mit dem jemand sein Passwort selbst setzt

export function createInvite(db, userId) {
  const token = newToken();
  db.run('UPDATE users SET invite_hash = ?, invite_expires = ? WHERE id = ?', sha256(token), inDays(INVITE_DAYS), userId);
  return token;
}

export function findInvite(db, token) {
  if (!token) return null;
  return db.get(
    'SELECT * FROM users WHERE invite_hash = ? AND invite_expires > ? AND active = 1',
    sha256(token), iso(new Date()),
  ) || null;
}

// ---------------------------------------------------------------------------
// Bremse gegen Raten: höchstens `max` Versuche je Schlüssel im Zeitfenster

/**
 * Macht aus einer Internet-Adresse den Absender, der gezählt wird.
 * Ein IPv6-Anschluss hat Milliarden eigener Adressen. Gezählt wird deshalb sein Netz (/64).
 */
export function senderKey(ip) {
  const raw = String(ip || '').trim().toLowerCase().split('%')[0];
  if (!raw) return 'unbekannt';
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(raw);
  if (mapped) return mapped[1];
  if (!raw.includes(':')) return raw;
  const [head, tail] = raw.split('::');
  const front = head ? head.split(':') : [];
  const back = tail ? tail.split(':') : [];
  const groups = tail === undefined ? front : [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill('0'), ...back];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

export function createLimiter({ max = 8, windowMs = 15 * 60 * 1000 } = {}) {
  const hits = new Map();
  return {
    blocked(key) {
      const h = hits.get(key);
      return Boolean(h && h.until > Date.now() && h.count >= max);
    },
    fail(key) {
      const now = Date.now();
      const h = hits.get(key);
      if (!h || h.until <= now) hits.set(key, { count: 1, until: now + windowMs });
      else h.count += 1;
      if (hits.size > 5000) for (const [k, v] of hits) if (v.until <= now) hits.delete(k);
      // Feste Obergrenze, damit ein Angriff den Speicher nicht füllt. Die ältesten Einträge gehen zuerst.
      if (hits.size > 20000) for (const k of hits.keys()) { hits.delete(k); if (hits.size <= 15000) break; }
    },
    reset(key) {
      hits.delete(key);
    },
  };
}
