// Legt ein Konto für die Redaktion an und zeigt den Einladungslink.
// Aufruf: npm run admin -- name@firma.de "Vorname Nachname"
// Es gibt kein Standard-Passwort. Die Person setzt ihr Passwort über den Link selbst.

import path from 'node:path';
import { createInvite } from '../src/auth.js';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db.js';

const [email, name = ''] = process.argv.slice(2);
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Bitte eine E-Mail-Adresse angeben: npm run admin -- name@firma.de "Vorname Nachname"');
  process.exit(1);
}

const config = loadConfig();
const db = openDb(path.join(config.dataDir, 'projektradar.db'));
const address = email.toLowerCase();

let user = db.get('SELECT * FROM users WHERE email = ?', address);
if (user && user.role !== 'admin') {
  console.error('Diese E-Mail-Adresse gehört schon zu einem Kunden.');
  db.close();
  process.exit(1);
}
if (!user) {
  const r = db.run(
    "INSERT INTO users (email, name, role, created_at) VALUES (?, ?, 'admin', ?)", address, name, new Date().toISOString(),
  );
  user = { id: Number(r.lastInsertRowid) };
  console.log(`Konto für die Redaktion angelegt: ${address}`);
} else {
  console.log(`Das Konto gibt es schon. Neuer Link zum Setzen des Passworts für: ${address}`);
}

console.log('');
console.log(`  ${config.baseUrl}/einladung/${createInvite(db, user.id)}`);
console.log('');
console.log('Der Link gilt 14 Tage und nur einmal.');
db.close();
