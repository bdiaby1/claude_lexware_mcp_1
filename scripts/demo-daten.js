// Füllt eine LEERE Datenbank mit Beispieldaten und zwei fertigen Konten zum Ausprobieren.
// Alle Firmen, Projekte, Quellen und Adressen sind erfunden. Nichts davon ist ein echtes Vorhaben.
// Aufruf: DATA_DIR=./demo-daten npm run demo
// Das Passwort kommt aus DEMO_PASSWORD. Fehlt die Angabe, wird eines erzeugt und einmal angezeigt.
// Für eine Adresse im Internet ist das nicht gedacht: Dort legt DEMO_DATA=1 die Beispieldaten ohne Passwort an.

import path from 'node:path';
import { hashPassword, newToken } from '../src/auth.js';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';
import { DEMO_ADMIN, DEMO_KUNDE, isFresh, seedDemo } from '../src/demo.js';

const config = loadConfig();
const db = openDb(path.join(config.dataDir, 'projektradar.db'));

if (!isFresh(db)) {
  console.error('Die Datenbank ist nicht leer. Beispieldaten gibt es nur für eine leere Datenbank.');
  console.error('Nutzen Sie einen eigenen Ordner, zum Beispiel: DATA_DIR=./demo-daten npm run demo');
  db.close();
  process.exit(1);
}

const password = process.env.DEMO_PASSWORD || newToken(9);
const { connectorToken } = seedDemo(db, { baseUrl: config.baseUrl, passwordHash: await hashPassword(password) });
db.close();

console.log('Beispieldaten sind angelegt. Alles darin ist erfunden.');
console.log('');
console.log(`  Kunde:      ${DEMO_KUNDE}`);
console.log(`  Redaktion:  ${DEMO_ADMIN}`);
console.log(process.env.DEMO_PASSWORD ? '  Passwort:   wie in DEMO_PASSWORD angegeben' : `  Passwort:   ${password}`);
console.log('');
console.log(`  Konnektor des Demo-Kunden: ${config.baseUrl}/mcp/${connectorToken}`);
