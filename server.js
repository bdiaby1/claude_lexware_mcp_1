// Startet den Projektradar.

import path from 'node:path';
import { createApp, createMovedApp } from './src/app.js';
import { MIN_SETUP_TOKEN, loadConfig } from './src/config.js';
import { openDb } from './src/db.js';
import { isFresh, seedDemo } from './src/demo.js';

const config = loadConfig();
let db = null;
let app;

if (config.movedTo) {
  // Diese Adresse ist umgezogen. Die App leitet nur weiter und öffnet keine Datenbank.
  app = createMovedApp({ config });
} else {
  db = openDb(path.join(config.dataDir, 'projektradar.db'));

  // DEMO_DATA=1 füllt eine leere Datenbank einmal mit erfundenen Beispielen. Konten mit Passwort entstehen dabei nicht.
  if (config.demoData && isFresh(db)) {
    seedDemo(db, { baseUrl: config.baseUrl });
    console.log('Beispieldaten sind angelegt. Alles darin ist erfunden.');
  }

  app = createApp({ config, db });
}

const server = app.listen(config.port, () => {
  if (config.movedTo) {
    console.log(`Diese Adresse ist umgezogen. Jede Anfrage geht weiter an: ${config.movedTo}`);
    return;
  }
  console.log(`Projektradar läuft: ${config.baseUrl}`);
  console.log(`Daten liegen in: ${config.dataDir}`);
  if (config.setupTokenTooShort) console.log(`SETUP_TOKEN ist zu kurz und gilt nicht. Er braucht mindestens ${MIN_SETUP_TOKEN} Zeichen.`);
  const admins = db.get("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").n;
  if (!admins) {
    // Der Schlüssel selbst erscheint nie im Protokoll.
    console.log(config.setupToken
      ? 'Noch kein Konto für die Redaktion. Die Ersteinrichtung ist offen: BASE_URL/ersteinrichtung/SETUP_TOKEN'
      : 'Noch kein Konto für die Redaktion. Anlegen mit: npm run admin -- name@firma.de "Vorname Nachname"');
  }
});

function stop() {
  server.close(() => {
    db?.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
