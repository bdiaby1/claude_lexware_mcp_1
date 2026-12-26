// Fachlogik ohne Datenbank und ohne HTTP: Kataloge, Regionen, Kalenderwochen,
// Firmenschlüssel, Filterregeln und Formatierung. Alles hier ist rein und testbar.

export const PHASES = {
  1: { nr: 1, name: 'Ankündigung', kurz: 'Beobachten, Kontakt aufbauen.' },
  2: { nr: 2, name: 'Genehmigung', kurz: 'Jetzt ansprechen.' },
  3: { nr: 3, name: 'Projektteam', kurz: 'Verantwortliche ansprechen.' },
  4: { nr: 4, name: 'Vergabe und Bau', kurz: 'Angebot abgeben oder vormerken.' },
};

// Phasen 2 und 3 gelten als bestes Fenster für die Ansprache.
export const BEST_WINDOW = new Set([2, 3]);

/**
 * Drei Zeitpunkte für den Vertrieb. So steht es auf den Seiten für Kunden: früh, jetzt, spät.
 * Die vier Phasen bleiben das genaue Maß. Sie stehen auf der Seite des Projekts.
 */
export const ZONES = {
  early: {
    label: 'Noch früh',
    hint: 'Wir behalten sie für Sie im Blick.',
    text: 'Die Firma hat ihr Vorhaben erst angekündigt. Wir behalten es für Sie im Blick.',
  },
  now: {
    label: 'Jetzt ansprechen',
    hint: 'Ihr bestes Zeitfenster.',
    text: 'Die Genehmigung läuft oder das Projektteam steht. Die Technik ist meist noch nicht vergeben.',
  },
  late: {
    label: 'Spät dran',
    hint: 'Jetzt zählt ein schnelles Angebot.',
    text: 'Die Ausschreibung läuft oder der Bau hat begonnen. Jetzt zählt ein schnelles Angebot.',
  },
};
export const zoneOf = (phase) => (BEST_WINDOW.has(phase) ? 'now' : phase === 1 ? 'early' : 'late');

export const EVENT_KINDS = {
  investition: { label: 'Investition angekündigt', phase: 1 },
  grundstueck: { label: 'Grundstück gekauft', phase: 1 },
  foerderung: { label: 'Förderbescheid erteilt', phase: 1 },
  bebauungsplan: { label: 'Bebauungsplan', phase: 2 },
  bauantrag: { label: 'Bauantrag gestellt', phase: 2 },
  baugenehmigung: { label: 'Baugenehmigung erteilt', phase: 2 },
  umweltpruefung: { label: 'Umweltprüfung', phase: 2 },
  stelle: { label: 'Stelle ausgeschrieben', phase: 3 },
  planer: { label: 'Planer oder Generalunternehmer beauftragt', phase: 3 },
  standortleitung: { label: 'Standortleitung neu besetzt', phase: 3 },
  baubeginn: { label: 'Baubeginn', phase: 4 },
  ausschreibung: { label: 'Ausschreibung', phase: 4 },
  vergabe: { label: 'Lieferant gewählt', phase: 4 },
};

export const PROJECT_TYPES = {
  lager: 'Neues Lager',
  werk: 'Neues Werk',
  erweiterung: 'Erweiterung',
  verlagerung: 'Verlagerung',
};

export const SEGMENTS = {
  intralogistik: 'Intralogistik',
};

// Vorschlag für den nächsten Schritt je Phase. Die Redaktion kann ihn je Projekt ändern.
export const NEXT_STEP_DEFAULT = {
  1: 'Beobachten und Kontakt aufbauen. Die Entscheidung über die Technik fällt später.',
  2: 'Jetzt ansprechen. Die Technik ist meist noch nicht vergeben.',
  3: 'Die Projektverantwortlichen ansprechen und einen Termin anbieten.',
  4: 'Angebot abgeben oder für Nachrüstung vormerken. Für neue Anbieter ist es oft spät.',
};

/** Nächster Schritt eines Projekts: der Text der Redaktion, sonst der Standard der aktuellen Phase. */
export const nextStepOf = (project) => project.next_step || NEXT_STEP_DEFAULT[project.phase] || '';

// Prüfregeln der Redaktion. Ohne alle vier Haken wird keine Meldung freigegeben.
export const CHECKLIST = [
  ['quelle', 'Ich habe die Quelle geöffnet und gelesen.'],
  ['fakten', 'Firma, Ort und Datum stimmen mit der Quelle überein.'],
  ['groesse', 'Fläche und Investition sind belegt oder leer gelassen.'],
  ['personen', 'Der Text nennt keine Personen mit Namen.'],
];

export const COUNTRIES = { DE: 'Deutschland', AT: 'Österreich', CH: 'Schweiz' };

export const REGIONS = {
  DE: {
    'DE-BW': 'Baden-Württemberg', 'DE-BY': 'Bayern', 'DE-BE': 'Berlin', 'DE-BB': 'Brandenburg',
    'DE-HB': 'Bremen', 'DE-HH': 'Hamburg', 'DE-HE': 'Hessen', 'DE-MV': 'Mecklenburg-Vorpommern',
    'DE-NI': 'Niedersachsen', 'DE-NW': 'Nordrhein-Westfalen', 'DE-RP': 'Rheinland-Pfalz', 'DE-SL': 'Saarland',
    'DE-SN': 'Sachsen', 'DE-ST': 'Sachsen-Anhalt', 'DE-SH': 'Schleswig-Holstein', 'DE-TH': 'Thüringen',
  },
  AT: {
    'AT-1': 'Burgenland', 'AT-2': 'Kärnten', 'AT-3': 'Niederösterreich', 'AT-4': 'Oberösterreich',
    'AT-5': 'Salzburg', 'AT-6': 'Steiermark', 'AT-7': 'Tirol', 'AT-8': 'Vorarlberg', 'AT-9': 'Wien',
  },
  CH: {
    'CH-AG': 'Aargau', 'CH-AI': 'Appenzell Innerrhoden', 'CH-AR': 'Appenzell Ausserrhoden', 'CH-BE': 'Bern',
    'CH-BL': 'Basel-Landschaft', 'CH-BS': 'Basel-Stadt', 'CH-FR': 'Freiburg', 'CH-GE': 'Genf', 'CH-GL': 'Glarus',
    'CH-GR': 'Graubünden', 'CH-JU': 'Jura', 'CH-LU': 'Luzern', 'CH-NE': 'Neuenburg', 'CH-NW': 'Nidwalden',
    'CH-OW': 'Obwalden', 'CH-SG': 'St. Gallen', 'CH-SH': 'Schaffhausen', 'CH-SO': 'Solothurn', 'CH-SZ': 'Schwyz',
    'CH-TG': 'Thurgau', 'CH-TI': 'Tessin', 'CH-UR': 'Uri', 'CH-VD': 'Waadt', 'CH-VS': 'Wallis', 'CH-ZG': 'Zug',
    'CH-ZH': 'Zürich',
  },
};

export const ALL_REGION_CODES = new Set(Object.values(REGIONS).flatMap((r) => Object.keys(r)));

export function regionName(code) {
  if (COUNTRIES[code]) return COUNTRIES[code];
  const country = String(code || '').slice(0, 2);
  return REGIONS[country]?.[code] || code || '';
}

export function isAreaCode(code) {
  return Boolean(COUNTRIES[code]) || ALL_REGION_CODES.has(code);
}

/** Liest eine Liste von Gebiets-Codes, verwirft Unbekanntes und Doppeltes.
 *  Ist ein ganzes Land gewählt, entfallen dessen einzelne Regionen. */
export function cleanAreas(input) {
  const list = (Array.isArray(input) ? input : input == null ? [] : [input]).map(String).filter(isAreaCode);
  const countries = new Set(list.filter((c) => COUNTRIES[c]));
  const out = [];
  for (const c of list) {
    if (!COUNTRIES[c] && countries.has(c.slice(0, 2))) continue;
    if (!out.includes(c)) out.push(c);
  }
  return out;
}

/** Beschreibt eine Gebietsliste in Worten. Leere Liste bedeutet: alles. */
export function describeAreas(areas, emptyLabel = 'Deutschland, Österreich, Schweiz') {
  if (!areas || !areas.length) return emptyLabel;
  return areas.map(regionName).join(', ');
}

/** Liegt ein Ort (Land plus Region) in einer Gebietsliste? Leere Liste bedeutet: überall. */
export function areaCovers(areas, country, region) {
  if (!areas || !areas.length) return true;
  return areas.includes(country) || areas.includes(region);
}

/** Ist jedes gewählte Gebiet von der Lizenz gedeckt? */
export function withinLicence(chosen, licence) {
  if (!licence || !licence.length) return true;
  return chosen.every((c) => licence.includes(c) || licence.includes(c.slice(0, 2)));
}

// ---------------------------------------------------------------------------
// Kalender

export function todayBerlin(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now);
}

export function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** ISO-Kalenderwoche eines Datums im Format JJJJ-MM-TT. */
export function isoWeek(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / 86400000 + 1) / 7);
  return { year: date.getUTCFullYear(), week };
}

const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

export function fmtDate(s) {
  if (!s) return '';
  const [y, m, d] = String(s).slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
}

export function fmtDateLong(s) {
  if (!s) return '';
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAYS[wd]}, ${d}. ${MONTHS[m - 1]} ${y}`;
}

/** Datum in Worten, ohne Wochentag: 21. Dezember 2026. */
export function fmtDay(s) {
  if (!s) return '';
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return `${d}. ${MONTHS[m - 1]} ${y}`;
}

export function fmtDateTime(iso) {
  if (!iso) return '';
  const parts = new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso));
  return parts.replace(',', '');
}

export function editionLabel(edition) {
  return `KW ${edition.week} · ${fmtDate(edition.date)}`;
}

// ---------------------------------------------------------------------------
// Zahlen

export function fmtInt(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Zahl für ein Eingabefeld: mit Tausenderpunkten, leer bei fehlendem Wert. */
export function fmtInput(v) {
  if (v == null || v === '') return '';
  return Number.isFinite(Number(v)) ? fmtInt(Number(v)) : String(v);
}

export function fmtArea(n) {
  return n == null ? '' : `${fmtInt(n)} m²`;
}

export function fmtInvest(n) {
  if (n == null) return '';
  const dec = (x) => String(Math.round(x * 10) / 10).replace('.', ',');
  if (n >= 1e9) return `${dec(n / 1e9)} Mrd. €`;
  if (n >= 1e6) return `${dec(n / 1e6)} Mio. €`;
  return `${fmtInt(n)} €`;
}

export function fmtSize(project) {
  return [fmtArea(project.area_m2), fmtInvest(project.invest_eur)].filter(Boolean).join(' · ');
}

/** Liest eine ganze Zahl aus Eingaben wie "5.000", "5 000" oder "5000". Leer ergibt null. */
export function parseIntLoose(v) {
  const s = String(v ?? '').replace(/[\s.']/g, '').replace(/,\d*$/, '');
  if (!s) return null;
  if (!/^\d{1,12}$/.test(s)) return NaN;
  return Number(s);
}

// ---------------------------------------------------------------------------
// Firmenschlüssel: macht Schreibweisen vergleichbar

const LEGAL_FORMS = new Set([
  'gmbh', 'ag', 'se', 'kg', 'kgaa', 'ohg', 'ug', 'mbh', 'co', 'gbr', 'sa', 'sarl', 'sas', 'ltd', 'inc', 'plc',
  'bv', 'nv', 'spa', 'srl', 'holding', 'gruppe', 'group', 'und',
]);

export function companyKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\be\.\s?k\.?(?=\s|$)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((t) => t && !LEGAL_FORMS.has(t))
    .join(' ');
}

/** Zwei Schlüssel passen, wenn sie gleich sind oder der kürzere ein Wortanfang des längeren ist. */
export function keyMatches(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 4 && long.startsWith(`${short} `);
}

// ---------------------------------------------------------------------------
// Filter eines Kunden

/**
 * Größenregel. Hat der Kunde keine Schwelle gesetzt, passt jedes Projekt.
 * Sonst reicht es, wenn eine belegte Größe ihre Schwelle erreicht.
 * Ist zu keiner gesetzten Schwelle eine Größe bekannt, bleibt das Projekt drin
 * und wird als "Größe nicht bekannt" markiert.
 */
export function sizeCheck(project, customer) {
  const A = customer.min_area ?? null;
  const I = customer.min_invest ?? null;
  if (A == null && I == null) return { ok: true, unknown: false };
  const a = project.area_m2 ?? null;
  const i = project.invest_eur ?? null;
  if ((A != null && a != null && a >= A) || (I != null && i != null && i >= I)) return { ok: true, unknown: false };
  const hasKnown = (A != null && a != null) || (I != null && i != null);
  return hasKnown ? { ok: false, unknown: false } : { ok: true, unknown: true };
}

/** Lizenzgebiet: die harte Grenze. Was außerhalb liegt, sieht der Kunde nie. */
export function inLicence(project, customer) {
  return areaCovers(customer.licence, project.country, project.region);
}

/** Persönlicher Filter: Gebiet, Projektart und Größe innerhalb der Lizenz. */
export function matchesFilter(project, customer) {
  if (!inLicence(project, customer)) return false;
  if (!areaCovers(customer.regions, project.country, project.region)) return false;
  if (customer.types?.length && !customer.types.includes(project.type)) return false;
  return sizeCheck(project, customer).ok;
}

export function describeSize(customer) {
  const parts = [];
  if (customer.min_area != null) parts.push(fmtArea(customer.min_area));
  if (customer.min_invest != null) parts.push(fmtInvest(customer.min_invest));
  return parts.length ? `ab ${parts.join(' oder ')}` : 'jede Größe';
}

/** Reihenfolge in der Ausgabe: Wunschliste zuerst, dann das beste Fenster, dann Größe. */
export function storyScore(item) {
  const phaseRank = { 2: 40, 3: 30, 1: 20, 4: 10 }[item.project.phase] || 0;
  return (item.watch ? 100 : 0) + phaseRank + (item.isNew ? 5 : 0);
}

export function sortStories(items) {
  return [...items].sort((x, y) => {
    const d = storyScore(y) - storyScore(x);
    if (d) return d;
    const size = (p) => p.invest_eur ?? (p.area_m2 != null ? p.area_m2 * 1000 : 0);
    return size(y.project) - size(x.project) || x.project.id - y.project.id;
  });
}

// ---------------------------------------------------------------------------
// Die Woche in Worten. App und Montags-Mail sagen dasselbe, deshalb steht es hier.

/** Die Zahlen einer Wochenliste. `items` kommt aus `editionItems`. */
export function weekFacts(items) {
  const zones = { early: [], now: [], late: [] };
  for (const i of items) zones[zoneOf(i.project.phase)].push(i);
  const priced = items.filter((i) => i.project.invest_eur != null);
  return {
    total: items.length,
    news: items.filter((i) => i.isNew).length,
    zones,
    // Angesprochen werden Firmen, nicht Projekte. Zwei Projekte einer Firma zählen einmal.
    firms: new Set(zones.now.map((i) => i.project.company)).size,
    priced: priced.length,
    invest: priced.reduce((sum, i) => sum + i.project.invest_eur, 0),
  };
}

/** Der Auftrag der Woche in einem Satzteil: "6 Firmen jetzt ansprechen". */
export function weekTask(f) {
  if (!f.total) return 'nichts Neues in Ihrem Markt';
  if (f.firms) return `${f.firms} ${f.firms === 1 ? 'Firma' : 'Firmen'} jetzt ansprechen`;
  return `${f.total} ${f.total === 1 ? 'Projekt' : 'Projekte'} in Ihrem Markt`;
}

/** Bis zu drei kurze Sätze dazu. */
export function weekSentences(f) {
  const s = [];
  if (!f.total) return s;
  s.push(`Bei ${f.total === 1 ? 'einem Projekt' : `${fmtInt(f.total)} Projekten`} in Ihrem Markt hat sich etwas getan.`);
  if (f.news === f.total) s.push(f.total === 1 ? 'Sie sehen es zum ersten Mal.' : 'Sie sehen alle zum ersten Mal.');
  else if (f.news) s.push(`${f.news === 1 ? 'Eines' : fmtInt(f.news)} davon sehen Sie zum ersten Mal.`);
  if (f.priced) s.push(`Zusammen geht es um ${f.priced < f.total ? 'mindestens ' : ''}${fmtInvest(f.invest)}.`);
  return s;
}

/** Warum ein Kunde ein Projekt aussortiert. Die Angabe ist freiwillig. */
export const REASONS = {
  frueh: 'Zu früh',
  spaet: 'Zu spät',
  angebot: 'Passt nicht zu uns',
  bekannt: 'Kennen wir schon',
  fehler: 'Angaben stimmen nicht',
};

// ---------------------------------------------------------------------------
// Die Einschätzung auf der Karte. Vier kurze Antworten: Passt es? Warum jetzt? Wie groß? Woher wissen wir das?
// Die Sätze kommen aus den geprüften Daten und aus dem Suchprofil. Kein Sprachmodell schreibt sie.

// Was der Zeitpunkt für den Vertrieb heißt. Der Satz je Schritt passt zu jeder Meldung dieses Schritts.
const PHASE_TIMING = {
  1: 'Über die Technik wird meist später entschieden.',
  2: 'Die Genehmigung läuft. Die Technik ist meist noch nicht vergeben.',
  3: 'Die Firma baut ihr Projektteam auf. Die Technik ist meist noch nicht vergeben.',
  4: 'Die Ausschreibung läuft oder der Bau hat begonnen. Jetzt zählt ein schnelles Angebot.',
};

// Meldungen, die mehr sagen als ihr Schritt. Sonst stünde "Genehmigung erteilt" neben "die Genehmigung läuft".
const KIND_TIMING = {
  baugenehmigung: 'Der Bau kann beginnen. Die Technik ist meist noch nicht vergeben.',
  baubeginn: 'Der Bau läuft. Jetzt zählt ein schnelles Angebot.',
  ausschreibung: 'Die Ausschreibung läuft. Jetzt zählt ein schnelles Angebot.',
  vergabe: 'Prüfen Sie, ob Ihr Gewerk noch offen ist.',
};

/** `item` kommt aus `workItems` oder `projectFor`. Ergebnis: { fit, timing, scope } als Text. */
export function assess(item, customer) {
  const { project: p, events } = item;
  const ev = events[0];

  const fit = [`${PROJECT_TYPES[p.type] || 'Projekt'} in ${regionName(p.region)}.`];
  if (item.inFilter === false) {
    fit.push('Es liegt außerhalb Ihres Suchprofils.');
  } else {
    const A = customer.min_area ?? null;
    const I = customer.min_invest ?? null;
    const over = (value, limit, fmt) => (value > limit
      ? `${fmt(value)} liegen über Ihrer Schwelle von ${fmt(limit)}.`
      : `${fmt(value)} erreichen genau Ihre Schwelle.`);
    if (A != null && p.area_m2 != null && p.area_m2 >= A) fit.push(over(p.area_m2, A, fmtArea));
    else if (I != null && p.invest_eur != null && p.invest_eur >= I) fit.push(over(p.invest_eur, I, fmtInvest));
    else if (item.sizeUnknown) fit.push('Die Größe ist noch nicht bekannt.');
  }
  if (item.watch) fit.push('Die Firma ist Ihr Wunschkunde.');

  const timing = [];
  if (ev) timing.push(`${EVENT_KINDS[ev.kind]?.label || ev.kind} am ${fmtDate(ev.event_date)}.`);
  // Der Satz zur Meldung gilt nur, wenn die jüngste Meldung auch den Schritt des Projekts bestimmt.
  const ownStep = ev && EVENT_KINDS[ev.kind]?.phase === p.phase;
  timing.push((ownStep && KIND_TIMING[ev.kind]) || PHASE_TIMING[p.phase] || '');

  const size = [p.area_m2 != null ? `${fmtArea(p.area_m2)} Fläche` : '', p.invest_eur != null ? `${fmtInvest(p.invest_eur)} Investition` : '']
    .filter(Boolean);
  const scope = [size.length ? `${size.join(', ')}.` : 'Fläche und Investition sind noch nicht bekannt.'];
  if (p.sector) scope.push(`Branche: ${p.sector}.`);

  return { fit: fit.join(' '), timing: timing.filter(Boolean).join(' '), scope: scope.join(' ') };
}
