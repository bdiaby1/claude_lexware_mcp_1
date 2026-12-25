// Startet den Projektradar.

import path from 'node:path';
import { createApp } from './src/app.js';
import { loadConfig } from './src/config.js';
import { openDb } from './src/db.js';

const config = loadConfig();
const db = openDb(path.join(config.dataDir, 'projektradar.db'));
const app = createApp({ config, db });

const server = app.listen(config.port, () => {
  console.log(`Projektradar läuft: ${config.baseUrl}`);
  console.log(`Daten liegen in: ${config.dataDir}`);
  const admins = db.get("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").n;
  if (!admins) console.log('Noch kein Konto für die Redaktion. Anlegen mit: npm run admin -- name@firma.de "Vorname Nachname"');
});

function stop() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
