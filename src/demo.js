// Beispieldaten: füllen eine LEERE Datenbank, damit man das Produkt ansehen kann.
// Alle Firmen, Projekte, Quellen und Adressen sind erfunden. Nichts davon ist ein echtes Vorhaben.

import { LOCKED_PASSWORD } from './auth.js';
import { buildOutbox } from './mail.js';
import { issueToken } from './mcp.js';
import { addDraft, addWatch, closeEdition, createCustomer, releaseEvent, saveFilter } from './radar.js';

export const DEMO_ADMIN = 'redaktion@projektradar.example';
export const DEMO_KUNDE = 'vertrieb@muster-foerdertechnik.example';

/** Beispieldaten gibt es nur für eine Datenbank ohne Konten und ohne Projekte. */
export function isFresh(db) {
  return !db.get('SELECT COUNT(*) AS n FROM users').n && !db.get('SELECT COUNT(*) AS n FROM projects').n;
}

/**
 * Legt die Beispieldaten an. Alles läuft in einer Transaktion: ganz oder gar nicht.
 *
 * Mit `passwordHash` entstehen zwei fertige Konten zum Ausprobieren (Redaktion und Kunde) und ein Schlüssel
 * für den Konnektor. Das ist für den eigenen Rechner gedacht.
 * Ohne `passwordHash` entsteht kein Konto mit Passwort und kein Schlüssel. Die Redaktion kommt dann über die
 * Ersteinrichtung, Kunden kommen über einen Einladungslink aus der Redaktion. Der erste Beispielkunde gilt trotzdem
 * als eingeladen, damit die Montags-Mails der Beispiele im Postausgang liegen. Anmelden kann er sich damit nicht.
 */
export function seedDemo(db, { baseUrl, passwordHash = null }) {
  if (!isFresh(db)) throw new Error('Die Datenbank ist nicht leer. Beispieldaten gibt es nur für eine leere Datenbank.');
  const now = () => new Date().toISOString();

  return db.tx(() => {
    // --- Konten ---------------------------------------------------------------
    const adminId = passwordHash
      ? Number(db.run(
        "INSERT INTO users (email, name, role, password_hash, created_at) VALUES (?, ?, 'admin', ?, ?)",
        DEMO_ADMIN, 'Redaktion Demo', passwordHash, now(),
      ).lastInsertRowid)
      : null;

    const kunde1 = createCustomer(db, { name: 'Muster Fördertechnik GmbH', licence: [] });
    db.run(
      "INSERT INTO users (email, name, role, customer_id, password_hash, created_at) VALUES (?, ?, 'kunde', ?, ?, ?)",
      DEMO_KUNDE, 'Vertriebsleitung Demo', kunde1, passwordHash || LOCKED_PASSWORD, now(),
    );
    saveFilter(db, kunde1, {
      offer: 'Fördertechnik und Lagerautomation',
      buyers: 'Betreiber von Lagern und Werken',
      regions: [],
      types: [],
      min_area: 5000,
      min_invest: 5000000,
    });
    addWatch(db, kunde1, ['Muster Logistik', 'Beispiel Verpackung AG', 'Demo Handel SE', 'Muster Automobil GmbH', 'Beispiel Chemie AG']);

    // Ein zweiter Kunde mit kleinerem Gebiet und offener Einladung.
    const kunde2 = createCustomer(db, { name: 'Beispiel Regaltechnik AG', licence: ['DE-BY', 'DE-BW', 'AT'] });
    db.run(
      "INSERT INTO users (email, name, role, customer_id, created_at) VALUES (?, ?, 'kunde', ?, ?)",
      'leitung@beispiel-regaltechnik.example', 'Leitung Demo', kunde2, now(),
    );

    // --- Projekte und Meldungen ---------------------------------------------------
    // Deutsche Bauanträge sind nicht öffentlich. Die Beispiele nutzen darum nur Spuren, die es wirklich gibt:
    // Meldungen der Firmen, Presse, Bebauungspläne, Umweltprüfungen, Stellen und Ausschreibungen.
    const Q = {
      amt: 'Amtsblatt der Gemeinde (Muster)',
      kanton: 'Kantonales Amtsblatt (Muster)',
      presse: 'Pressemitteilung der Firma (Muster)',
      gu: 'Pressemitteilung des Generalunternehmers (Muster)',
      lokal: 'Lokalzeitung (Muster)',
      stelle: 'Stellenportal der Firma (Muster)',
      uvp: 'Portal für Umweltprüfungen (Muster)',
      foerder: 'Förderdatenbank des Landes (Muster)',
      vergabe: 'Vergabeportal (Muster)',
    };

    const P = {
      kassel: {
        company: 'Muster Logistik GmbH', title: 'Logistikzentrum mit Kühlbereich, 32.000 m²', type: 'lager',
        sector: 'Lebensmittel-Großhandel', region: 'DE-HE', place: 'Raum Kassel', area_m2: 32000, invest_eur: 45000000,
        summary: 'Neubau eines Logistikzentrums mit Kühlbereich für die Belieferung von Märkten in der Mitte Deutschlands.',
      },
      heilbronn: {
        company: 'Beispiel Maschinenbau AG', title: 'Werkserweiterung Montagehalle, 12.000 m²', type: 'erweiterung',
        sector: 'Maschinenbau', region: 'DE-BW', place: 'Raum Heilbronn', area_m2: 12000, invest_eur: 28000000,
        summary: 'Die Firma erweitert ihr Stammwerk um eine Montagehalle mit eigenem Materialfluss.',
      },
      dortmund: {
        company: 'Demo Handel SE', title: 'Neues Distributionszentrum, 48.000 m²', type: 'lager',
        sector: 'Handel', region: 'DE-NW', place: 'Raum Dortmund', area_m2: 48000, invest_eur: 70000000,
        summary: 'Ein neues Distributionszentrum soll zwei ältere Standorte ersetzen.',
      },
      basel: {
        company: 'Muster Pharma AG', title: 'Hochregallager am Stammwerk', type: 'lager',
        sector: 'Pharma', region: 'CH-BS', place: 'Raum Basel', invest_eur: 60000000,
        summary: 'Am Stammwerk entsteht ein automatisches Hochregallager für Fertigware.',
      },
      ingolstadt: {
        company: 'Beispiel Fahrzeugtechnik GmbH', title: 'Verlagerung der Ersatzteillogistik, 18.000 m²', type: 'verlagerung',
        sector: 'Fahrzeugbau', region: 'DE-BY', place: 'Raum Ingolstadt', area_m2: 18000,
        summary: 'Die Ersatzteillogistik zieht aus einem gemieteten Lager in einen eigenen Neubau.',
      },
      leipzig: {
        company: 'Demo Energie GmbH', title: 'Neues Werk für Batteriekomponenten, 25.000 m²', type: 'werk',
        sector: 'Elektrotechnik', region: 'DE-SN', place: 'Raum Leipzig', area_m2: 25000, invest_eur: 120000000,
        summary: 'Neubau eines Werks für Batteriekomponenten mit angeschlossenem Versandlager.',
      },
      aarau: {
        company: 'Muster Frische AG', title: 'Kühllager, Erweiterung um 9.000 m²', type: 'erweiterung',
        sector: 'Lebensmittel', region: 'CH-AG', place: 'Raum Aarau', area_m2: 9000, invest_eur: 22000000,
        summary: 'Das bestehende Kühllager wird um einen Tiefkühlbereich erweitert.',
      },
      linz: {
        company: 'Beispiel Baustoffe GmbH', title: 'Zentrallager für Baustoffe, 21.000 m²', type: 'lager',
        sector: 'Baustoffhandel', region: 'AT-4', place: 'Raum Linz', area_m2: 21000, invest_eur: 30000000,
        summary: 'Ein Zentrallager bündelt künftig die Belieferung der Niederlassungen.',
      },
      erfurt: {
        company: 'Demo Präzisionsteile GmbH', title: 'Erweiterung der Fertigung, 4.000 m²', type: 'erweiterung',
        sector: 'Metallverarbeitung', region: 'DE-TH', place: 'Raum Erfurt', area_m2: 4000, invest_eur: 3500000,
        summary: 'Die Fertigung wächst um eine Halle für zwei neue Bearbeitungszentren.',
      },
      hannover: {
        company: 'Muster Versand GmbH', title: 'Logistikzentrum Nord, 40.000 m²', type: 'lager',
        sector: 'Versandhandel', region: 'DE-NI', place: 'Raum Hannover', area_m2: 40000, invest_eur: 55000000,
        summary: 'Für den Norden entsteht ein eigenes Logistikzentrum mit Retourenbereich.',
      },
      augsburg: {
        company: 'Beispiel Verpackung AG', title: 'Neues Werk für Verpackungen, 16.000 m²', type: 'werk',
        sector: 'Verpackung', region: 'DE-BY', place: 'Raum Augsburg', area_m2: 16000, invest_eur: 38000000,
        summary: 'Das neue Werk bekommt ein automatisches Lager für Rollenware und Fertigware.',
      },
      hamburg: {
        company: 'Demo Spedition GmbH', title: 'Umschlaglager am Hafen, 14.000 m²', type: 'lager',
        sector: 'Spedition', region: 'DE-HH', place: 'Hamburg', area_m2: 14000,
        summary: 'Ein Umschlaglager für Stückgut mit direktem Anschluss an den Hafen.',
      },
      graz: {
        company: 'Muster Klimatechnik GmbH', title: 'Produktionshalle für Wärmepumpen', type: 'werk',
        sector: 'Heiztechnik', region: 'AT-6', place: 'Raum Graz', invest_eur: 85000000,
        summary: 'Die Firma baut eine Produktionshalle für Wärmepumpen samt Versandlager.',
      },
      koblenz: {
        company: 'Beispiel Landtechnik AG', title: 'Verlagerung des Ersatzteillagers', type: 'verlagerung',
        sector: 'Landtechnik', region: 'DE-RP', place: 'Raum Koblenz',
        summary: 'Das Ersatzteillager soll an einen größeren Standort an der Autobahn ziehen.',
      },
      stuttgart: {
        company: 'Muster Antriebstechnik GmbH', title: 'Neues Ersatzteilzentrum, 19.000 m²', type: 'lager',
        sector: 'Antriebstechnik', region: 'DE-BW', place: 'Raum Stuttgart', area_m2: 19000, invest_eur: 26000000,
        summary: 'Ein neues Ersatzteilzentrum soll die Lieferzeit für Servicekunden halbieren.',
      },
    };

    const ids = {};
    let ref = 400;
    const AMTLICH = new Set([Q.amt, Q.kanton, Q.uvp, Q.foerder, Q.vergabe]);

    /** Nimmt eine Meldung auf und gibt sie frei, so wie es die Redaktion in der App tut. */
    function release(key, kind, date, text, source) {
      const p = P[key];
      ref += 7;
      const d = {
        ...p,
        country: p.region.slice(0, 2),
        project_id: ids[key] ?? null,
        kind,
        event_date: date,
        text,
        source_name: source,
        source_url: '',
        // Ein Aktenzeichen haben nur amtliche Quellen.
        source_ref: AMTLICH.has(source) ? `M-2026-0${ref}` : '',
      };
      const { id } = addDraft(db, d, 'leser');
      ids[key] = releaseEvent(db, id, d, adminId);
    }

    function edition(date) {
      const ed = closeEdition(db, date);
      db.run('UPDATE editions SET closed_at = ? WHERE id = ?', `${date}T05:30:00.000Z`, ed.id);
      buildOutbox(db, ed, baseUrl);
      return ed;
    }

    // Ausgabe KW 50
    release('kassel', 'grundstueck', '2026-11-26', 'Die Firma hat ein Grundstück im Gewerbegebiet gekauft.', Q.lokal);
    release('heilbronn', 'investition', '2026-11-30', 'Der Vorstand hat die Erweiterung des Stammwerks beschlossen.', Q.presse);
    release('dortmund', 'bebauungsplan', '2026-12-01', 'Der Bebauungsplan für das Gelände liegt öffentlich aus.', Q.amt);
    release('basel', 'investition', '2026-11-27', 'Die Firma kündigt den Bau eines Hochregallagers an.', Q.presse);
    release('ingolstadt', 'grundstueck', '2026-11-24', 'Die Firma hat ein Grundstück für den Neubau gekauft.', Q.lokal);
    const ed1 = edition('2026-12-07');

    // Ausgabe KW 51
    release('kassel', 'investition', '2026-12-09', 'Die Firma kündigt den Neubau eines Logistikzentrums an.', Q.presse);
    release('dortmund', 'investition', '2026-12-10', 'Die Firma kündigt den Bau des Distributionszentrums an.', Q.presse);
    release('ingolstadt', 'planer', '2026-12-08', 'Ein Generalplaner ist mit dem Neubau beauftragt.', Q.presse);
    release('leipzig', 'foerderung', '2026-12-07', 'Das Land hat einen Förderbescheid für das neue Werk erteilt.', Q.foerder);
    release('aarau', 'baugenehmigung', '2026-12-09', 'Die Baugenehmigung für die Erweiterung ist erteilt.', Q.kanton);
    release('linz', 'planer', '2026-12-04', 'Ein Generalplaner ist mit dem Zentrallager beauftragt.', Q.presse);
    release('erfurt', 'investition', '2026-12-08', 'Die Firma kündigt eine Erweiterung der Fertigung an.', Q.presse);
    const ed2 = edition('2026-12-14');

    // Ausgabe KW 52
    release('kassel', 'planer', '2026-12-16', 'Ein Generalunternehmer ist mit dem Logistikzentrum beauftragt.', Q.gu);
    release('heilbronn', 'stelle', '2026-12-17', 'Die Firma sucht eine Projektleitung für die Werkserweiterung.', Q.stelle);
    release('basel', 'umweltpruefung', '2026-12-15', 'Die Unterlagen zur Umweltprüfung liegen öffentlich aus.', Q.uvp);
    release('leipzig', 'umweltpruefung', '2026-12-18', 'Der Antrag auf Genehmigung der Anlage liegt öffentlich aus.', Q.uvp);
    release('linz', 'ausschreibung', '2026-12-16', 'Die Lagertechnik ist öffentlich ausgeschrieben.', Q.vergabe);
    release('hannover', 'bebauungsplan', '2026-12-14', 'Der Gemeinderat hat den Bebauungsplan für das Logistikzentrum beschlossen.', Q.amt);
    release('augsburg', 'stelle', '2026-12-15', 'Die Firma sucht eine Leitung Intralogistik für das neue Werk.', Q.stelle);
    release('hamburg', 'baubeginn', '2026-12-11', 'Der Bau des Umschlaglagers hat begonnen.', Q.presse);
    release('graz', 'investition', '2026-12-17', 'Die Firma kündigt den Bau einer Produktionshalle an.', Q.presse);
    release('koblenz', 'grundstueck', '2026-12-12', 'Die Firma hat ein Grundstück für das neue Lager gekauft.', Q.lokal);
    edition('2026-12-21');

    // Die ersten beiden Ausgaben gelten in der Demo als versendet.
    for (const ed of [ed1, ed2]) db.run('UPDATE outbox SET sent_at = ? WHERE edition_id = ?', `${ed.date}T06:00:00.000Z`, ed.id);

    // Freigegeben, wartet auf die nächste Ausgabe
    release('dortmund', 'planer', '2026-12-22', 'Ein Generalunternehmer ist mit dem Distributionszentrum beauftragt.', Q.gu);
    release('stuttgart', 'planer', '2026-12-21', 'Ein Generalplaner ist mit dem Ersatzteilzentrum beauftragt.', Q.presse);

    // Im Eingang: wartet auf die Prüfung
    addDraft(db, {
      ...P.kassel, country: 'DE', kind: 'baubeginn', event_date: '2026-12-22',
      text: 'Der erste Spatenstich für das Logistikzentrum ist gesetzt.', source_name: Q.presse,
    }, 'leser');
    addDraft(db, {
      company: 'Demo Getränke GmbH', title: 'Neues Hochregallager, 11.000 m²', type: 'lager', sector: 'Getränke',
      country: 'DE', region: 'DE-HE', place: 'Raum Fulda', area_m2: 11000, invest_eur: 19000000,
      summary: 'Am Abfüllstandort entsteht ein Hochregallager für Leergut und Vollgut.',
      kind: 'bebauungsplan', event_date: '2026-12-21', text: 'Der Bebauungsplan für das Gelände liegt öffentlich aus.',
      source_name: Q.amt, source_ref: 'M-2026-0618',
    }, 'leser');
    addDraft(db, {
      company: 'Beispiel Kunststoff AG', title: 'Werkserweiterung, 7.500 m²', type: 'erweiterung', sector: 'Kunststoff',
      country: 'AT', region: 'AT-3', place: 'Raum St. Pölten', area_m2: 7500,
      summary: 'Die Firma erweitert ihr Werk um eine Halle für den Spritzguss.',
      kind: 'investition', event_date: '2026-12-22', text: 'Die Firma kündigt die Erweiterung ihres Werks an.',
      source_name: Q.presse,
    }, 'redaktion');

    db.setSetting('demo', '1');
    return { connectorToken: passwordHash ? issueToken(db, kunde1) : null };
  });
}
