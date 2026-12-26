# Projektradar

Jeden Montag neue Investitionsprojekte für den Industrievertrieb.
Jede Meldung ist von einem Menschen geprüft und nennt ihre Quelle.

Die App hat einen Bereich für Kunden und einen für die Redaktion.

## Die vier Bausteine

| Baustein | Was er tut | Stand |
|---|---|---|
| **Leser** | Liest Quellen und schickt Entwürfe an die App. | Die Annahmestelle ist fertig. Der Leser selbst ist noch nicht gebaut. |
| **Archiv** | Eigene Datenbank. Merkt sich jede Meldung, auch verworfene. | Fertig. |
| **Prüfung** | Die Redaktion prüft jeden Entwurf mit vier Haken und gibt frei. | Fertig. |
| **Ausgabe** | Eine Ausgabe je Woche: als Mail, in der App und im KI-Assistenten. | Fertig. Der Mail-Versand braucht noch ein Postfach. |

## Was Kunden sehen

- **Eingang:** jedes Projekt, das zum Suchprofil passt, als Karte. Der Kunde entscheidet je Karte: übernehmen oder aussortieren.
- **Meine Projekte:** was der Kunde übernommen hat. Kommt eine neue Meldung dazu, steht es dort.
- **Alle Projekte:** jedes Projekt mit Suche. Jedes Projekt zeigt seinen Verlauf mit Quellen.
- **Suchprofil:** fünf Fragen legen fest, welche Projekte im Eingang landen. Die fünfte Frage sind die Wunschkunden. Baut einer davon, liegt sein Projekt im Eingang ganz oben.
- **KI-Assistent:** eine Adresse für den eigenen KI-Assistenten (MCP). Der Assistent liest nur.

Kunden sehen nur ihr Lizenzgebiet. Sie sehen nur Meldungen aus abgeschlossenen Ausgaben.
Eine Entscheidung gilt je Kunde und Projekt. Sie lässt sich jederzeit zurücknehmen.

Die Idee in einem Satz: Jeden Montag zeigt der Projektradar, welche Firmen im Markt des Kunden bauen und bei welchen sich jetzt der Anruf lohnt.

## Was die Redaktion tut

1. Meldungen kommen in den **Eingang**. Vom Leser oder von Hand.
2. Die Redaktion öffnet die Quelle und gleicht jede Angabe ab.
3. Mit vier Haken gibt sie die Meldung frei.
4. **Ausgabe abschließen** macht alle freigegebenen Meldungen für Kunden sichtbar. Die Mails liegen dann im Postausgang.

## Starten

Voraussetzung: Node.js ab Version 22.13.

```bash
npm install
npm run demo     # legt erfundene Beispieldaten an und zeigt die Zugänge einmal an
npm start        # http://localhost:3000
```

Ohne Beispieldaten legt dieser Befehl das erste Konto der Redaktion an:

```bash
npm run admin -- name@firma.de "Vorname Nachname"
```

Der Befehl zeigt einen Einladungslink. Dort setzt die Person ihr Passwort. Es gibt kein Standard-Passwort.

Auf einem Server ohne Kommandozeile geht es über die Ersteinrichtung, siehe [Betrieb](#betrieb).

## Einstellungen

Alle Einstellungen kommen aus der Umgebung. Im Code steht kein Geheimnis.

| Variable | Bedeutung | Standard |
|---|---|---|
| `PORT` | Port der App | `3000` |
| `DATA_DIR` | Ordner für die Datenbank. Im Betrieb Pflicht. Er liegt außerhalb des Code-Ordners. | `./data` |
| `BASE_URL` | Öffentliche Adresse, für Links in Mails und im Konnektor | `http://localhost:PORT` |
| `NODE_ENV` | `production` schaltet den Betrieb ein: HSTS, Proxy, Pflicht für `DATA_DIR` | leer |
| `TRUST_PROXY` | Zahl der Proxys vor der App | im Betrieb `1`, sonst `0` |
| `SETUP_TOKEN` | Schlüssel für die Ersteinrichtung, mindestens 32 Zeichen | leer |
| `DEMO_DATA` | `1` füllt eine leere Datenbank beim Start mit erfundenen Beispielen, ohne Passwörter | leer |
| `MOVED_TO` | Neue Adresse nach einem Umzug. Die App leitet dann nur noch dorthin weiter | leer |
| `SMTP_URL` | Postfach für den Versand, zum Beispiel `smtps://nutzer:passwort@host:465` | leer |
| `MAIL_FROM` | Absender der Montags-Mail | leer |
| `DEMO_PASSWORD` | Passwort für `npm run demo`. Fehlt es, wird eines erzeugt. | leer |

Ohne `SMTP_URL` und `MAIL_FROM` bleibt jede Mail im Postausgang. Die Vorschau funktioniert trotzdem.

## Leser anschließen

Die Redaktion erzeugt unter **Leser** einen Schlüssel. Er wird einmal angezeigt.
Der Leser schickt Entwürfe an `POST /api/meldungen`:

```bash
curl -X POST "$BASE_URL/api/meldungen" \
  -H "Authorization: Bearer $LESER_SCHLUESSEL" \
  -H "Content-Type: application/json" \
  -d '{"meldungen":[{
    "firma":"Muster Logistik GmbH",
    "titel":"Logistikzentrum, 32.000 m²",
    "typ":"lager",
    "region":"DE-HE",
    "ort":"Raum Kassel",
    "flaeche_m2":32000,
    "ereignis":{
      "art":"baugenehmigung",
      "datum":"2026-12-16",
      "text":"Die Baugenehmigung ist erteilt.",
      "quelle_name":"Amtsblatt der Gemeinde",
      "quelle_url":"https://example.org/amtsblatt",
      "aktenzeichen":"2026-0491"
    }
  }]}'
```

Die Antwort nennt, wie viele Meldungen angenommen, schon bekannt oder abgelehnt sind.
Jede Meldung landet als Entwurf im Eingang. Nichts erscheint ohne Freigabe.

## Konnektor (MCP)

Jeder Kunde erzeugt unter **Konnektor** seine eigene Adresse: `BASE_URL/mcp/<Schlüssel>`.
Der Schlüssel geht auch als `Authorization: Bearer <Schlüssel>` an `BASE_URL/mcp`.

Fünf Werkzeuge, alle nur lesend: `mein_filter`, `aktuelle_ausgabe`, `projekte_suchen`, `projekt_details`, `meine_projekte`.
`meine_projekte` liefert, was der Kunde in der App übernommen hat. Auf Wunsch auch, was noch im Eingang liegt oder aussortiert ist.

## Sicherheit

- Passwörter sind mit scrypt gehasht. Sitzungen, Einladungen und Schlüssel liegen nur als Hash in der Datenbank.
- Jedes Formular trägt ein Geheimnis gegen fremde Aufrufe (CSRF).
- Die Anmeldung sperrt für 15 Minuten: nach acht Fehlversuchen je Absender und Konto, nach 40 je Absender und nach 20 je Konto, egal von wo.
- Bei IPv6 zählt das Netz (/64) als ein Absender. Wechselnde Adressen aus einem Anschluss umgehen die Sperre nicht.
- Die Grenze je Konto hat einen Preis: Wer die E-Mail kennt, kann das Konto mit 20 falschen Versuchen für 15 Minuten aussperren. Wer schon angemeldet ist, merkt davon nichts.
- Eine strenge Content-Security-Policy erlaubt nur eigene Skripte und Stile.
- Alle Datenbankabfragen sind vorbereitet. Jede Ausgabe im HTML wird maskiert.
- Kunden sind über ihr Lizenzgebiet getrennt. Das prüfen die Tests.
- Gilt eine https-Adresse, tragen alle Cookies das Kennzeichen `Secure` und die Vorsilbe `__Host-`. Eine andere Seite unter derselben Domain kann der App dann kein Cookie unterschieben.
- Suchmaschinen bleiben draußen: `robots.txt` und `X-Robots-Tag`.
- Die Datenbank-Datei gehört nur dem eigenen Konto (Rechte `600`).
- Fehlgeschlagene Anmeldungen stehen im Protokoll, mit Absender, aber ohne E-Mail und ohne Passwort.

## Tests

```bash
npm test
```

51 Tests prüfen Anmeldung, Formularschutz, Trennung der Kunden, den Weg einer Meldung, den Leser, den Konnektor und den Betrieb.

## Betrieb

- Die App gehört hinter einen Dienst, der HTTPS liefert. Dann `NODE_ENV=production` und `BASE_URL` mit `https://` setzen.
- `DATA_DIR` zeigt auf einen Ordner außerhalb des Code-Ordners. Viele Hoster liefern den Code-Ordner als Website aus. Die Datenbank darf dort nie liegen.
- Alle Daten liegen in einer Datei: `DATA_DIR/projektradar.db`. Diese Datei regelmäßig sichern.
- `/healthz` antwortet mit `ok`, solange die App läuft.
- Die App läuft auf Node.js 22 (ab 22.13) und 24.
- `TRUST_PROXY` muss zur Zahl der Proxys vor der App passen. Sonst sieht die Sperre gegen Passwort-Raten nicht den Besucher, sondern den Proxy. Das Protokoll hilft beim Einstellen: Nach einer falschen Anmeldung nennt es den Absender, den die App sieht.

### Ersteinrichtung

So entsteht das erste Konto der Redaktion ohne Kommandozeile und ohne Standard-Passwort:

1. `SETUP_TOKEN` auf einen langen Zufallswert setzen, zum Beispiel mit `openssl rand -base64 32 | tr '+/' '-_' | tr -d '='`.
2. `BASE_URL/ersteinrichtung/SETUP_TOKEN` öffnen. Name, E-Mail und Passwort eintragen.
3. Fertig. Der Link gilt nur, solange es noch kein Konto der Redaktion gibt. Danach ist er für immer zu.

### Beispieldaten im Internet

`DEMO_DATA=1` füllt eine leere Datenbank beim ersten Start mit den erfundenen Beispielen. Dabei entsteht kein Konto mit Passwort.
Die Redaktion kommt über die Ersteinrichtung. Für die Sicht eines Kunden erzeugt sie unter **Kunden** einen Einladungslink.
Für einen Neuanfang ohne Beispiele: `DEMO_DATA` entfernen und mit einem leeren `DATA_DIR` starten.

### Umzug auf eine neue Adresse

1. Die App unter der neuen Adresse starten: gleicher `DATA_DIR`, neue `BASE_URL`.
2. Unter der alten Adresse `MOVED_TO` auf die neue Adresse setzen, zum Beispiel `https://app.firma.de`. Die alte Adresse leitet dann jede Anfrage weiter und öffnet keine Datenbank mehr.
3. Nach dem Umzug melden sich alle neu an. Sitzungen gelten nur für eine Adresse.

## Noch offen

- Der Leser selbst: welche Quellen er liest und ob das rechtlich sauber ist.
- Echte Projekte. Die Beispieldaten sind erfunden.
- Ein Postfach für den Versand.
- Passwort zurücksetzen per Mail. Bis dahin erzeugt die Redaktion einen neuen Einladungslink.
- Anmeldung des Konnektors per OAuth. Bis dahin gilt die Adresse mit Schlüssel.

## Aufbau

```
server.js              Start
src/core.js            Regeln: Phasen, Gebiete, Filter, Formate
src/db.js              Datenbank und Tabellen
src/auth.js            Passwörter, Sitzungen, Einladungen, Sperre
src/radar.js           Kunden, Wunschkunden, Entscheidungen, Archiv, Redaktion, Ausgaben
src/demo.js            Erfundene Beispieldaten
src/mail.js            Montags-Mail und Postausgang
src/mcp.js             Konnektor
src/app.js             Schutz-Header, Sitzung, Ersteinrichtung, Routen
src/routes-*.js        Seiten für Kunden, Redaktion und die Annahmestelle
src/views*.js, ui.js   HTML
public/                Stile, Skript, Schriften, Bilder
scripts/               Konto anlegen, Beispieldaten
test/                  Tests
```

## Oberfläche

Der Rahmen steht in `src/ui.js`, die Stile stehen in `public/css/app.css`.

- Das Menü steht links. Rechts liegt die Arbeitsfläche mit Pfadleiste. Die wichtigste Aktion der Seite sitzt oben rechts.
- Die Startseite der Kunden ist der Eingang: eine Liste von Projektkarten. Sie ist ein Arbeitsplatz, keine Übersichtsfolie.
- Jede Karte hat denselben Aufbau. Oben: Titel, Zeitpunkt und drei Zeilen (Schritt und Ort, Firma, Meldungen und Quellen). Darunter drei Ansichten: „Auf einen Blick“, „Worum es geht“, „Verlauf“. Unten die Entscheidung.
- „Auf einen Blick“ hat vier Zeilen: Passt, Warum jetzt, Größe, Quelle. Die Sätze baut `assess` in `src/core.js` aus geprüften Angaben und dem Suchprofil. Kein Sprachmodell schreibt sie.
- Die drei Ansichten schalten ohne Skript um: drei unsichtbare Schalter und ihre Beschriftungen.
- Nach einer Entscheidung bleibt an der Stelle der Karte eine schmale Zeile mit „Rückgängig“. Beim Aussortieren fragt sie mit einem Klick nach dem Grund (`REASONS`).
- Kunden lesen drei Zeitpunkte: „Noch früh“, „Jetzt ansprechen“, „Spät dran“. Sie stehen in `ZONES` in `src/core.js`. Die vier Phasen sind das genaue Maß dahinter. Kunden sehen sie nur auf der Seite des Projekts.
- Kunden lesen keine Fachwörter. „KW“, „Ausgabe“, „Archiv“, „Phase 2“ und „Filter“ stehen nur in der Redaktion. Das gilt auch für die Montags-Mail und die Excel-Liste.
- Die Montags-Mail nennt die Woche in einem Satz. Er kommt aus `weekFacts`, `weekTask` und `weekSentences` in `src/core.js`. Ihr Knopf führt zur Wochenseite der App, dort liegen dieselben Projekte als Karten.
- Farbe hat eine Bedeutung. Gelb heißt „jetzt handeln“. Blau ist ein Link. Grün ist erledigt. Rot ist ein Fehler.
- Die erste Einrichtung zeigt kein Menü. Der Kunde beantwortet fünf Fragen und ist fertig.
- Auf dem Handy fährt das Menü von links herein. Das geht auch ohne Skript.
- Die App liefert keine Stile und kein Skript im HTML mit. Die Schutz-Header verbieten das. Neue Stile gehören in die Stil-Datei, neues Verhalten in `public/js/app.js`.
- Strg+K oder Cmd+K springt in die Suche. Esc schließt das Menü.

Nach einer Änderung an Stilen oder Skript die Versionsnummer in `package.json` erhöhen. Sie hängt an jeder Datei-Adresse. So laden Browser die neue Fassung.

## Rechte

Alle Rechte vorbehalten. Der Code ist nicht zur Weitergabe freigegeben.
Die Schriften Inter und Poppins stehen unter der SIL Open Font License. Die Lizenztexte liegen in `public/fonts/`.
