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

- **Ausgabe:** die Projekte der Woche, sortiert nach Kaufphase, mit nächstem Schritt.
- **Projekte:** das ganze Archiv mit Suche und Filtern. Jedes Projekt zeigt seinen Verlauf mit Quellen.
- **Wunschliste:** eigene Wunschkunden. Treffer stehen in der Ausgabe ganz oben.
- **Konnektor:** eine Adresse für den eigenen KI-Assistenten (MCP). Der Assistent liest nur.
- **Mein Radar:** fünf Fragen legen fest, was in der Ausgabe steht.

Kunden sehen nur ihr Lizenzgebiet. Sie sehen nur Meldungen aus abgeschlossenen Ausgaben.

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

## Einstellungen

Alle Einstellungen kommen aus der Umgebung. Im Code steht kein Geheimnis.

| Variable | Bedeutung | Standard |
|---|---|---|
| `PORT` | Port der App | `3000` |
| `DATA_DIR` | Ordner für die Datenbank | `./data` |
| `BASE_URL` | Öffentliche Adresse, für Links in Mails und im Konnektor | `http://localhost:PORT` |
| `NODE_ENV` | `production` schaltet sichere Cookies und HSTS ein | leer |
| `SMTP_URL` | Postfach für den Versand, zum Beispiel `smtps://nutzer:passwort@host:465` | leer |
| `MAIL_FROM` | Absender der Montags-Mail | leer |
| `DEMO_PASSWORD` | Passwort für die Beispieldaten. Fehlt es, wird eines erzeugt. | leer |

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

Vier Werkzeuge, alle nur lesend: `mein_filter`, `aktuelle_ausgabe`, `projekte_suchen`, `projekt_details`.

## Sicherheit

- Passwörter sind mit scrypt gehasht. Sitzungen, Einladungen und Schlüssel liegen nur als Hash in der Datenbank.
- Jedes Formular trägt ein Geheimnis gegen fremde Aufrufe (CSRF).
- Die Anmeldung sperrt nach acht Fehlversuchen für 15 Minuten.
- Eine strenge Content-Security-Policy erlaubt nur eigene Skripte und Stile.
- Alle Datenbankabfragen sind vorbereitet. Jede Ausgabe im HTML wird maskiert.
- Kunden sind über ihr Lizenzgebiet getrennt. Das prüfen die Tests.

## Tests

```bash
npm test
```

32 Tests prüfen Anmeldung, Formularschutz, Trennung der Kunden, den Weg einer Meldung, den Leser und den Konnektor.

## Betrieb

- Die App gehört hinter einen Dienst, der HTTPS liefert. Dann `NODE_ENV=production` setzen.
- Alle Daten liegen in einer Datei: `DATA_DIR/projektradar.db`. Diese Datei regelmäßig sichern.
- `/healthz` antwortet mit `ok`, solange die App läuft.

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
src/radar.js           Kunden, Wunschliste, Archiv, Redaktion, Ausgaben
src/mail.js            Montags-Mail und Postausgang
src/mcp.js             Konnektor
src/app.js             Schutz-Header, Sitzung, Routen
src/routes-*.js        Seiten für Kunden, Redaktion und die Annahmestelle
src/views*.js, ui.js   HTML
public/                Stile, Skript, Schriften, Bilder
scripts/               Konto anlegen, Beispieldaten
test/                  Tests
```

## Rechte

Alle Rechte vorbehalten. Der Code ist nicht zur Weitergabe freigegeben.
Die Schriften Inter und Poppins stehen unter der SIL Open Font License. Die Lizenztexte liegen in `public/fonts/`.
