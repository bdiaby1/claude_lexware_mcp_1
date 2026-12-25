import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Liest die Einstellungen aus der Umgebung. Geheimnisse stehen nie im Code. */
export function loadConfig(env = process.env) {
  const port = Number(env.PORT || 3000);
  return {
    root,
    port,
    dataDir: env.DATA_DIR ? path.resolve(env.DATA_DIR) : path.join(root, 'data'),
    baseUrl: (env.BASE_URL || `http://localhost:${port}`).replace(/\/+$/, ''),
    production: env.NODE_ENV === 'production',
    smtpUrl: env.SMTP_URL || '',
    mailFrom: env.MAIL_FROM || '',
    product: 'Projektradar',
  };
}
