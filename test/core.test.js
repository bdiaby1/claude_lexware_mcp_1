import assert from 'node:assert/strict';
import test from 'node:test';
import {
  areaCovers, assess, cleanAreas, companyKey, fmtArea, fmtInput, fmtInvest, isValidDate, isoWeek, keyMatches, matchesFilter,
  nextStepOf, parseIntLoose, sizeCheck, sortStories, withinLicence,
} from '../src/core.js';
import { html, raw } from '../src/ui.js';

test('Kalenderwochen nach ISO, auch über den Jahreswechsel', () => {
  assert.deepEqual(isoWeek('2026-12-21'), { year: 2026, week: 52 });
  assert.deepEqual(isoWeek('2026-12-28'), { year: 2026, week: 53 });
  assert.deepEqual(isoWeek('2027-01-01'), { year: 2026, week: 53 });
  assert.deepEqual(isoWeek('2027-01-04'), { year: 2027, week: 1 });
  assert.deepEqual(isoWeek('2027-01-11'), { year: 2027, week: 2 });
});

test('Datum wird streng geprüft', () => {
  assert.equal(isValidDate('2026-12-21'), true);
  assert.equal(isValidDate('2026-02-30'), false);
  assert.equal(isValidDate('21.12.2026'), false);
  assert.equal(isValidDate(''), false);
});

test('Firmenschlüssel macht Schreibweisen vergleichbar', () => {
  assert.equal(companyKey('Muster Logistik GmbH & Co. KG'), 'muster logistik');
  assert.equal(companyKey('MÜLLER  Fördertechnik AG'), 'mueller foerdertechnik');
  assert.equal(companyKey('Muster Logistik'), companyKey('muster-logistik gmbh'));
  assert.equal(companyKey('GmbH'), '');
});

test('Wunschliste trifft die Firma, aber keine fremde mit ähnlichem Anfang', () => {
  assert.equal(keyMatches('muster logistik', 'muster logistik'), true);
  assert.equal(keyMatches('muster logistik', 'muster logistik sued'), true);
  assert.equal(keyMatches('muster', 'musterhaus'), false);
  assert.equal(keyMatches('abc', 'abc def'), false);
  assert.equal(keyMatches('', 'abc'), false);
});

test('Größenregel: eine erreichte Schwelle reicht, Unbekanntes bleibt drin', () => {
  const kunde = { min_area: 5000, min_invest: 5000000 };
  assert.deepEqual(sizeCheck({ area_m2: 32000, invest_eur: null }, kunde), { ok: true, unknown: false });
  assert.deepEqual(sizeCheck({ area_m2: 4000, invest_eur: 9000000 }, kunde), { ok: true, unknown: false });
  assert.deepEqual(sizeCheck({ area_m2: 4000, invest_eur: 3500000 }, kunde), { ok: false, unknown: false });
  assert.deepEqual(sizeCheck({ area_m2: null, invest_eur: null }, kunde), { ok: true, unknown: true });
  assert.deepEqual(sizeCheck({ area_m2: 100, invest_eur: null }, {}), { ok: true, unknown: false });
  // Nur die Fläche ist als Schwelle gesetzt, bekannt ist nur die Investition: bleibt drin, als unbekannt.
  assert.deepEqual(sizeCheck({ area_m2: null, invest_eur: 1 }, { min_area: 5000 }), { ok: true, unknown: true });
});

test('Gebiete: Lizenz ist die harte Grenze', () => {
  assert.deepEqual(cleanAreas(['DE', 'DE-BY', 'AT-9', 'XX', 'AT-9']), ['DE', 'AT-9']);
  assert.equal(areaCovers([], 'DE', 'DE-HE'), true);
  assert.equal(areaCovers(['DE-BY'], 'DE', 'DE-HE'), false);
  assert.equal(areaCovers(['DE'], 'DE', 'DE-HE'), true);
  assert.equal(withinLicence(['DE-BY'], ['DE']), true);
  assert.equal(withinLicence(['AT'], ['DE']), false);
  assert.equal(withinLicence(['CH-ZH'], []), true);

  const projekt = { country: 'DE', region: 'DE-HE', type: 'lager', area_m2: 9000, invest_eur: null };
  const basis = { licence: ['DE'], regions: [], types: [], min_area: null, min_invest: null };
  assert.equal(matchesFilter(projekt, basis), true);
  assert.equal(matchesFilter(projekt, { ...basis, licence: ['AT'] }), false);
  assert.equal(matchesFilter(projekt, { ...basis, regions: ['DE-BY'] }), false);
  assert.equal(matchesFilter(projekt, { ...basis, types: ['werk'] }), false);
  assert.equal(matchesFilter(projekt, { ...basis, min_area: 10000 }), false);
});

test('Zahlen lesen und schreiben', () => {
  assert.equal(parseIntLoose('5.000'), 5000);
  assert.equal(parseIntLoose('5 000'), 5000);
  assert.equal(parseIntLoose("5'000"), 5000);
  assert.equal(parseIntLoose(''), null);
  assert.equal(parseIntLoose(undefined), null);
  assert.ok(Number.isNaN(parseIntLoose('viel')));
  assert.equal(fmtArea(32000), '32.000 m²');
  assert.equal(fmtInvest(45000000), '45 Mio. €');
  assert.equal(fmtInvest(3500000), '3,5 Mio. €');
  assert.equal(fmtInput(5000000), '5.000.000');
  assert.equal(fmtInput(null), '');
});

test('Nächster Schritt folgt der Phase, außer die Redaktion schreibt einen eigenen', () => {
  assert.match(nextStepOf({ phase: 2, next_step: '' }), /^Jetzt ansprechen/);
  assert.match(nextStepOf({ phase: 4, next_step: '' }), /^Angebot abgeben/);
  assert.equal(nextStepOf({ phase: 2, next_step: 'Eigener Text.' }), 'Eigener Text.');
});

test('Reihenfolge der Ausgabe: Wunschliste zuerst, dann das beste Fenster', () => {
  const item = (id, phase, watch = false, isNew = false) => ({ project: { id, phase, invest_eur: 1 }, watch, isNew });
  const order = sortStories([item(1, 4), item(2, 1), item(3, 3), item(4, 2), item(5, 1, true)]).map((i) => i.project.id);
  assert.deepEqual(order, [5, 4, 3, 2, 1]);
});

test('HTML-Bausteine maskieren jede eingesetzte Variable', () => {
  const böse = '<script>alert("x")</script>';
  assert.equal(String(html`<b>${böse}</b>`), '<b>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</b>');
  assert.equal(String(html`<a title="${'" onmouseover="x'}">`), '<a title="&quot; onmouseover=&quot;x">');
  assert.equal(String(html`${[html`<i>${'<'}</i>`, raw('<u></u>')]}`), '<i>&lt;</i><u></u>');
  assert.equal(String(html`${null}${false}${undefined}${0}`), '0');
});

test('Einschätzung auf der Karte: vier kurze Antworten aus geprüften Angaben', () => {
  const kunde = { min_area: 5000, min_invest: 5000000 };
  const ev = { kind: 'baugenehmigung', event_date: '2026-12-16' };
  const projekt = { type: 'lager', region: 'DE-HE', phase: 2, area_m2: 32000, invest_eur: 45000000, sector: 'Handel' };
  const karte = (over = {}, item = {}, c = kunde) => assess({ project: { ...projekt, ...over }, events: [ev], inFilter: true, ...item }, c);

  const a = karte({}, { watch: true });
  assert.equal(a.fit, 'Neues Lager in Hessen. 32.000 m² liegen über Ihrer Schwelle von 5.000 m². Die Firma ist Ihr Wunschkunde.');
  assert.equal(a.timing, 'Baugenehmigung erteilt am 16.12.2026. Der Bau kann beginnen. Die Technik ist meist noch nicht vergeben.');
  assert.equal(a.scope, '32.000 m² Fläche, 45 Mio. € Investition. Branche: Handel.');

  // Genau auf der Schwelle ist nicht "über" der Schwelle.
  assert.equal(karte({ area_m2: 5000 }).fit, 'Neues Lager in Hessen. 5.000 m² erreichen genau Ihre Schwelle.');
  // Reicht die Fläche nicht, zählt die Investition.
  assert.equal(karte({ area_m2: 3000 }).fit, 'Neues Lager in Hessen. 45 Mio. € liegen über Ihrer Schwelle von 5 Mio. €.');
  // Unbekannte Größe wird gesagt und nicht geraten.
  const leer = karte({ area_m2: null, invest_eur: null, sector: '' }, { sizeUnknown: true });
  assert.equal(leer.fit, 'Neues Lager in Hessen. Die Größe ist noch nicht bekannt.');
  assert.equal(leer.scope, 'Fläche und Investition sind noch nicht bekannt.');
  // Ohne Schwellen steht nur, was es ist und wo.
  assert.equal(karte({}, {}, { min_area: null, min_invest: null }).fit, 'Neues Lager in Hessen.');
  // Ein übernommenes Projekt kann später außerhalb des Suchprofils liegen.
  assert.equal(karte({}, { inFilter: false }).fit, 'Neues Lager in Hessen. Es liegt außerhalb Ihres Suchprofils.');

  // Der Satz zum Zeitpunkt widerspricht der Meldung nie.
  const zeit = (kind, phase) => assess({ project: { ...projekt, phase }, events: [{ kind, event_date: '2026-12-16' }], inFilter: true }, kunde).timing;
  assert.equal(zeit('bauantrag', 2), 'Bauantrag gestellt am 16.12.2026. Die Genehmigung läuft. Die Technik ist meist noch nicht vergeben.');
  assert.equal(zeit('investition', 1), 'Investition angekündigt am 16.12.2026. Über die Technik wird meist später entschieden.');
  assert.equal(zeit('stelle', 3), 'Stelle ausgeschrieben am 16.12.2026. Die Firma baut ihr Projektteam auf. Die Technik ist meist noch nicht vergeben.');
  assert.equal(zeit('baubeginn', 4), 'Baubeginn am 16.12.2026. Der Bau läuft. Jetzt zählt ein schnelles Angebot.');
  assert.equal(zeit('vergabe', 4), 'Lieferant gewählt am 16.12.2026. Prüfen Sie, ob Ihr Gewerk noch offen ist.');
  // Ist das Projekt schon weiter als seine jüngste Meldung, zählt der Schritt des Projekts.
  assert.equal(zeit('baugenehmigung', 3), 'Baugenehmigung erteilt am 16.12.2026. Die Firma baut ihr Projektteam auf. Die Technik ist meist noch nicht vergeben.');
  // Ohne Meldung bleibt der Satz zum Schritt.
  assert.equal(assess({ project: { ...projekt, phase: 4 }, events: [], inFilter: true }, kunde).timing,
    'Die Ausschreibung läuft oder der Bau hat begonnen. Jetzt zählt ein schnelles Angebot.');
});
