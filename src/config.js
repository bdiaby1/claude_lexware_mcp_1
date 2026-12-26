import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Kürzer darf der Schlüssel für die Ersteinrichtung nicht sein. Sonst könnte man ihn erraten. */
export const MIN_SETUP_TOKEN = 32;

/** Liest die Einstellungen aus der Umgebung. Geheimnisse stehen nie im Code. */
export function loadConfig(env = process.env) {
  // Manche Hoster geben statt einer Nummer einen Socket-Pfad vor.
  const rawPort = String(env.PORT || '3000').trim();
  const port = /^\d+$/.test(rawPort) ? Number(rawPort) : rawPort;
  const production = env.NODE_ENV === 'production';

  // Ist die App an eine neue Adresse umgezogen, leitet sie nur noch weiter. Gültig ist nur eine reine Adresse ohne Pfad.
  const rawMoved = String(env.MOVED_TO || '').trim().replace(/\/+$/, '');
  const movedTo = /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(rawMoved) ? rawMoved : '';

  // Im Betrieb liegt der Code oft in einem Ordner, den der Webserver ausliefert.
  // Die Datenbank darf dort nie landen. Deshalb muss der Ordner ausdrücklich gesetzt sein.
  // Wer nur weiterleitet, braucht keine Datenbank.
  if (production && !env.DATA_DIR && !movedTo) {
    throw new Error('Im Betrieb (NODE_ENV=production) muss DATA_DIR gesetzt sein: ein Ordner außerhalb des Code-Ordners.');
  }

  const hops = Number(env.TRUST_PROXY ?? (production ? 1 : 0));
  const setupToken = String(env.SETUP_TOKEN || '').trim();

  return {
    root,
    port,
    dataDir: env.DATA_DIR ? path.resolve(env.DATA_DIR) : path.join(root, 'data'),
    baseUrl: (env.BASE_URL || `http://localhost:${typeof port === 'number' ? port : 3000}`).replace(/\/+$/, ''),
    production,
    // Zahl der Proxys vor der App. Daraus liest die App die echte Adresse des Besuchers.
    trustProxy: Number.isInteger(hops) && hops >= 0 ? hops : 0,
    // Schlüssel für den Link, über den das erste Konto der Redaktion entsteht. Zu kurze Schlüssel gelten nicht.
    setupToken: setupToken.length >= MIN_SETUP_TOKEN ? setupToken : '',
    setupTokenTooShort: Boolean(setupToken) && setupToken.length < MIN_SETUP_TOKEN,
    demoData: env.DEMO_DATA === '1',
    // Neue Adresse nach einem Umzug. Dann leitet die App jede Anfrage dorthin weiter.
    movedTo,
    smtpUrl: env.SMTP_URL || '',
    mailFrom: env.MAIL_FROM || '',
    product: 'Projektradar',
  };
}
