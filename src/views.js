// Seiten für Kunden: Anmeldung, Einrichtung, Eingang, Meine Projekte, Wochen, Alle Projekte, Projekt,
// Suchprofil mit Wunschkunden, KI-Assistent, Konto.

import {
  COUNTRIES, EVENT_KINDS, PHASES, PROJECT_TYPES, REASONS, SEGMENTS, ZONES, assess, describeAreas, describeSize,
  fmtArea, fmtDate, fmtDateTime, fmtDay, fmtInput, fmtInt, fmtInvest, fmtSize, nextStepOf, regionName, zoneOf,
} from './core.js';
import { MIN_PASSWORD } from './auth.js';
import { areaPicker, authLayout, csrfField, errorBox, html, icon, layout, pageHead, raw, stageMark, zonePill } from './ui.js';

const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;
export const placeOf = (p) => [p.place, regionName(p.region)].filter((v, i, list) => v && list.indexOf(v) === i).join(' · ');

function sourceOf(ev) {
  const label = [ev.source_name, ev.source_ref ? `Az. ${ev.source_ref}` : ''].filter(Boolean).join(', ');
  if (ev.source_url) {
    return html`<a href="${ev.source_url}" target="_blank" rel="noopener noreferrer">${label || 'Quelle öffnen'}${icon('external', 13)}</a>`;
  }
  return label || 'Quelle liegt der Redaktion vor';
}

// ---------------------------------------------------------------------------
// Anmeldung und Einladung

export function loginPage(ctx, { error = '', email = '' } = {}) {
  return authLayout(ctx, {
    title: 'Anmelden',
    body: html`
      <h2>Anmelden</h2>
      <p class="muted">Ihr Zugang zum Projektradar.</p>
      ${errorBox(error)}
      <form method="post" action="/anmelden" class="form">
        ${csrfField(ctx.csrf)}
        <label class="field"><span>E-Mail</span>
          <input type="email" name="email" value="${email}" autocomplete="username" required autofocus></label>
        <label class="field"><span>Passwort</span>
          <input type="password" name="password" autocomplete="current-password" required></label>
        <button class="btn primary block">Anmelden</button>
      </form>
      <p class="hint">Passwort vergessen? Schreiben Sie uns kurz. Sie erhalten einen neuen Link.</p>`,
  });
}

export function invitePage(ctx, { token, user, error = '' }) {
  return authLayout(ctx, {
    title: 'Passwort setzen',
    body: html`
      <h2>Willkommen${user.name ? html`, ${user.name}` : ''}</h2>
      <p class="muted">Setzen Sie Ihr Passwort für <b>${user.email}</b>. Danach richten Sie Ihr Radar in fünf Fragen ein.</p>
      ${errorBox(error)}
      <form method="post" action="/einladung/${token}" class="form">
        ${csrfField(ctx.csrf)}
        <label class="field"><span>Neues Passwort</span>
          <input type="password" name="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" required autofocus>
          <small>Mindestens ${MIN_PASSWORD} Zeichen.</small></label>
        <label class="field"><span>Passwort wiederholen</span>
          <input type="password" name="password2" autocomplete="new-password" minlength="${MIN_PASSWORD}" required></label>
        <button class="btn primary block">Passwort setzen und starten</button>
      </form>`,
  });
}

/** Ersteinrichtung: das erste Konto der Redaktion. Der Link gilt nur, solange es noch keines gibt. */
export function firstAdminPage(ctx, { token, form = {}, error = '' }) {
  return authLayout(ctx, {
    title: 'Ersteinrichtung',
    body: html`
      <h2>Ersteinrichtung</h2>
      <p class="muted">Legen Sie das erste Konto für die Redaktion an. Dieser Link gilt nur einmal.</p>
      ${errorBox(error)}
      <form method="post" action="/ersteinrichtung/${token}" class="form">
        ${csrfField(ctx.csrf)}
        <label class="field"><span>Ihr Name</span>
          <input type="text" name="name" value="${form.name || ''}" autocomplete="name" maxlength="120" required autofocus></label>
        <label class="field"><span>E-Mail</span>
          <input type="email" name="email" value="${form.email || ''}" autocomplete="username" maxlength="160" required>
          <small>Damit melden Sie sich künftig an.</small></label>
        <label class="field"><span>Neues Passwort</span>
          <input type="password" name="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" required>
          <small>Mindestens ${MIN_PASSWORD} Zeichen.</small></label>
        <label class="field"><span>Passwort wiederholen</span>
          <input type="password" name="password2" autocomplete="new-password" minlength="${MIN_PASSWORD}" required></label>
        <button class="btn primary block">Konto anlegen und starten</button>
      </form>`,
  });
}

// ---------------------------------------------------------------------------
// Einrichtung in fünf Fragen (später als "Suchprofil" zum Ändern)

/**
 * Das Suchprofil. Beim ersten Mal fünf Fragen in einem Formular. Später steht die fünfte Frage,
 * die Wunschkunden, als eigene Karte darunter: dort wird hinzugefügt und entfernt, ohne das Profil neu zu speichern.
 * watch: { entries, hits, max }
 */
export function setupPage(ctx, { customer, form, error = '', first = true, watch = null, extra = '' }) {
  const f = form || {
    offer: customer.offer, buyers: customer.buyers, regions: customer.regions, types: customer.types,
    min_area: customer.min_area ?? '', min_invest: customer.min_invest ?? '', mail_enabled: customer.mail_enabled,
  };
  const q = (nr, title, help, body) => html`
    <section class="q">
      <div class="q-n">${nr}</div>
      <div class="q-b"><h3>${title}</h3>${help ? html`<p class="muted">${help}</p>` : ''}${body}</div>
    </section>`;
  const body = html`
    ${pageHead({
    over: first ? 'Einrichtung · dauert zwei Minuten' : '',
    title: first ? 'Fünf Fragen, dann läuft Ihr Radar' : 'Ihr Suchprofil',
    sub: first
      ? 'Sie müssen nichts einstellen. Sie sagen uns nur, was für Sie zählt. Den Rest suchen wir.'
      : 'Diese Angaben bestimmen, welche Projekte in Ihrem Eingang landen.',
    side: html`
      <div class="packbox">
        <small>Ihr Paket</small>
        <b>${SEGMENTS[customer.segment] || customer.segment}</b>
        <span>Ihr Gebiet: ${describeAreas(customer.licence)}</span>
      </div>`,
  })}
    ${errorBox(error)}
    <form method="post" action="${first ? '/einrichtung' : '/radar'}" class="card setup">
      ${csrfField(ctx.csrf)}
      ${q(1, 'Was verkaufen Sie?', 'Ein Satz reicht.', html`
        <input type="text" name="offer" value="${f.offer}" maxlength="200" placeholder="z. B. Fördertechnik und Lagerautomation" required>`)}
      ${q(2, 'An wen?', 'Wer entscheidet bei Ihren Kunden über den Kauf?', html`
        <input type="text" name="buyers" value="${f.buyers}" maxlength="200" placeholder="z. B. Betreiber von Lagern und Werken" required>`)}
      ${q(3, 'Wo?', 'Nichts angekreuzt heißt: Ihr ganzes Gebiet.', areaPicker({ name: 'regions', selected: f.regions, allowed: customer.licence }))}
      ${q(4, 'Ab welcher Projektgröße?', 'Ein Projekt passt, wenn es eine der beiden Schwellen erreicht. Leer heißt: jede Größe.', html`
        <div class="row2">
          <label class="field"><span>Fläche ab</span>
            <div class="unit"><input type="text" inputmode="numeric" name="min_area" value="${fmtInput(f.min_area)}" placeholder="5.000"><i>m²</i></div></label>
          <label class="field"><span>Investition ab</span>
            <div class="unit"><input type="text" inputmode="numeric" name="min_invest" value="${fmtInput(f.min_invest)}" placeholder="5.000.000"><i>€</i></div></label>
        </div>`)}
      ${first ? q(5, 'Ihre Wunschkunden?', 'Freiwillig. Eine Firma je Zeile. Baut eine davon, liegt ihr Projekt bei Ihnen ganz oben.', html`
        <textarea name="watch" rows="4" placeholder="Muster Logistik GmbH&#10;Beispiel Maschinenbau AG" data-watch-target></textarea>
        <label class="filepick">${icon('file', 16)}<span>Liste aus Datei laden (CSV oder Text)</span>
          <input type="file" accept=".csv,.txt,text/plain,text/csv" data-watch-file hidden></label>`) : ''}
      ${first ? '' : html`
      <section class="q extra">
        <div class="q-n">${icon('settings', 16)}</div>
        <div class="q-b">
          <h3>Feinheiten</h3>
          <p class="muted">Nichts angekreuzt heißt: alle Projektarten.</p>
          <div class="chipgrid">
            ${Object.entries(PROJECT_TYPES).map(([k, label]) => html`
              <label class="chipcheck"><input type="checkbox" name="types" value="${k}" ${f.types.includes(k) ? raw('checked') : ''}><span>${label}</span></label>`)}
          </div>
          <label class="check mt"><input type="checkbox" name="mail_enabled" value="1" ${f.mail_enabled ? raw('checked') : ''}>
            <span>Montags-Mail erhalten</span></label>
        </div>
      </section>`}
      <div class="formfoot">
        <button class="btn primary">${first ? 'Radar starten' : 'Speichern'}</button>
        ${first ? html`<span class="muted">Sie können alles später ändern.</span>` : ''}
      </div>
    </form>
    ${!first && watch ? html`
    <section class="card setup wish" id="wunschkunden">
      <div class="q">
        <div class="q-n">5</div>
        <div class="q-b">
          <div class="cardhead">
            <h3>Ihre Wunschkunden <span class="count">${fmtInt(watch.entries.length)} von ${fmtInt(watch.max)}</span></h3>
            ${watch.entries.length ? html`
            <form method="post" action="/wunschliste/leeren" data-confirm="Alle Wunschkunden entfernen?">
              ${csrfField(ctx.csrf)}<button class="linkbtn danger">Alle entfernen</button>
            </form>` : ''}
          </div>
          <p class="muted">Baut eine dieser Firmen, liegt ihr Projekt im Eingang ganz oben. Die Rechtsform ist egal: „Muster Logistik“ findet auch „Muster Logistik GmbH“.</p>
          ${watch.entries.length ? html`
          <ul class="watchlist">
            ${watch.entries.map((e) => html`
            <li><span>${e.company}</span>
              <form method="post" action="/wunschliste/${e.id}/entfernen">${csrfField(ctx.csrf)}
                <button class="iconbtn small" title="Entfernen" aria-label="${e.company} entfernen">${icon('x', 14)}</button></form>
            </li>`)}
          </ul>` : ''}
          <form method="post" action="/wunschliste" class="wish-add">
            ${csrfField(ctx.csrf)}
            <label class="sr" for="wish-new">Firmen hinzufügen, eine je Zeile</label>
            <textarea id="wish-new" name="watch" rows="3" placeholder="Muster Logistik GmbH&#10;Beispiel Maschinenbau AG" data-watch-target required></textarea>
            <div class="formfoot">
              <button class="btn">${icon('plus', 16)}Hinzufügen</button>
              <label class="filepick">${icon('file', 16)}<span>Aus Datei laden</span>
                <input type="file" accept=".csv,.txt,text/plain,text/csv" data-watch-file hidden></label>
              ${watch.hits ? html`<a class="wish-hits" href="/projekte?watch=1&amp;all=1">${plural(watch.hits, 'Projekt', 'Projekte')} Ihrer Wunschkunden ansehen${icon('arrow', 14)}</a>` : ''}
            </div>
          </form>
          <p class="hint">Lieber nichts hochladen? Dann gleicht Ihr <a href="/konnektor">KI-Assistent</a> unsere Meldungen mit Ihrem CRM ab. Ihre Kundenliste bleibt in Ihrem Haus.</p>
        </div>
      </div>
    </section>` : ''}
    ${extra}`;
  return layout(ctx, { title: first ? 'Einrichtung' : 'Suchprofil', active: first ? '' : '/radar', body, width: 'mid', focus: first });
}

// ---------------------------------------------------------------------------
// Eingang: jedes Projekt ist eine Karte. Der Kunde prüft sie und entscheidet.
//
// Die Karte liest sich von oben nach unten: was gebaut wird und ob der Zeitpunkt passt.
// Dann Schritt und Ort, die Firma, die Belege. Darunter drei Ansichten und die Entscheidung.

const ZONE_ORDER = ['now', 'early', 'late'];
/** Tag einer Entscheidung, in deutscher Zeit. */
const dayOf = (iso) => fmtDateTime(iso).slice(0, 10);

/** Baut eine Adresse mit Auswahl. Leere Werte fallen weg. */
function pathWith(base, params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== '' && v != null && v !== false) p.set(k, v === true ? '1' : v);
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}

/** Ein Knopf, der die Entscheidung zu einem Projekt speichert. `back` ist die Seite, auf die es danach zurückgeht. */
function decideForm(ctx, id, back, inner, cls = '') {
  return html`<form method="post" action="/projekte/${id}/entscheidung"${cls ? raw(` class="${cls}"`) : ''}>
          ${csrfField(ctx.csrf)}<input type="hidden" name="zurueck" value="${back}">
          ${inner}
        </form>`;
}

/** Der Fuß der Karte: offen, übernommen oder aussortiert. */
function cardFoot(ctx, item, back) {
  const { project: p, status } = item;
  const open = html`<a class="pc-open" href="/projekte/${p.id}">${icon('external', 15)}<span>Projekt öffnen</span></a>`;
  if (!status) {
    return html`
      <footer class="pc-foot">
        ${decideForm(ctx, p.id, back, html`<button class="btn primary" name="status" value="uebernommen">${icon('check', 16)}<span>Übernehmen</span></button>
          <button class="btn ghost" name="status" value="aussortiert">${icon('x', 15)}<span>Aussortieren</span></button>`, 'pc-act')}
        ${open}
      </footer>`;
  }
  const taken = status === 'uebernommen';
  const why = !taken && REASONS[item.reason] ? ` · ${REASONS[item.reason]}` : '';
  return html`
      <footer class="pc-foot">
        <span class="pc-state ${taken ? 'ok' : 'off'}">${icon(taken ? 'check' : 'x', 15)}${taken ? 'Übernommen' : 'Aussortiert'}${item.decidedAt ? ` am ${dayOf(item.decidedAt)}` : ''}${why}</span>
        ${decideForm(ctx, p.id, back, html`<button class="btn ghost" name="status" value="">${icon('back', 15)}<span>Zurück in den Eingang</span></button>`, 'pc-act')}
        ${open}
      </footer>`;
}

/** Die Projektkarte. `item` kommt aus `workItems`. */
function projectCard(ctx, item, { customer, back }) {
  const { project: p, events } = item;
  const ev = events[0];
  const a = assess(item, customer);
  const sources = new Set(events.map((e) => e.source_name).filter(Boolean)).size;
  const more = events.length - 1;
  const t = `t${p.id}`;
  return html`
    <article class="pc" id="p${p.id}">
      <header class="pc-head">
        <h2><a href="/projekte/${p.id}">${p.title}</a> <span class="pc-zone ${zoneOf(p.phase)}"><i></i>${ZONES[zoneOf(p.phase)].label}</span></h2>
        <ul class="pc-meta">
          <li>${icon('layers', 15)}<span>${PHASES[p.phase].name} · Schritt ${p.phase} von 4</span></li>
          <li>${icon('pin', 15)}<span>${placeOf(p)}${COUNTRIES[p.country] && p.country !== 'DE' ? `, ${COUNTRIES[p.country]}` : ''}</span></li>
        </ul>
        <ul class="pc-meta">
          <li>${icon('building', 15)}<a href="${pathWith('/projekte', { q: p.company, all: true })}" title="Alle Projekte dieser Firma">${p.company}</a>${item.watch
    ? html`<span class="tag watch">${icon('star', 12)}Wunschkunde</span>` : ''}</li>
        </ul>
        <ul class="pc-meta">
          <li>${icon('radar', 15)}<span>${plural(events.length, 'Meldung', 'Meldungen')} · ${plural(sources, 'Quelle', 'Quellen')} · Letzte Meldung am ${fmtDate(ev.event_date)}${item.isNew
    ? html` <span class="tag new">Neu entdeckt</span>` : item.hasNews ? html` <span class="tag new">Neue Meldung</span>` : ''}</span></li>
        </ul>
      </header>
      <div class="pc-body">
        <input class="pc-r r1" type="radio" name="${t}" id="${t}a" checked>
        <input class="pc-r r2" type="radio" name="${t}" id="${t}b">
        <input class="pc-r r3" type="radio" name="${t}" id="${t}c">
        <div class="pc-tabs">
          <label class="l1" for="${t}a">${icon('bolt', 15)}<span>Auf einen Blick</span></label>
          <label class="l2" for="${t}b">${icon('list', 15)}<span>Worum es geht</span></label>
          <label class="l3" for="${t}c">${icon('clock', 15)}<span>Verlauf</span><b>${events.length}</b></label>
        </div>
        <dl class="pc-pane pc-facts p1">
          <div><dt>Passt</dt><dd>${a.fit}</dd></div>
          <div><dt>Warum jetzt</dt><dd>${a.timing}</dd></div>
          <div><dt>Größe</dt><dd>${a.scope}</dd></div>
          <div><dt>Quelle</dt><dd>${sourceOf(ev)}${ev.checked_at ? `, geprüft am ${dayOf(ev.checked_at)}` : ''}.${more > 0
    ? html` <label class="lk" for="${t}c">${plural(more, 'weitere Meldung', 'weitere Meldungen')} im Verlauf</label>` : ''}</dd></div>
        </dl>
        <div class="pc-pane pc-text p2">
          <p>${p.summary || 'Zu diesem Projekt gibt es noch keine Beschreibung.'}</p>
          <p class="pc-next">${icon('arrow', 15)}<span><b>Ihr nächster Schritt:</b> ${nextStepOf(p)}</span></p>
        </div>
        <ol class="pc-pane pc-log p3">
          ${events.slice(0, 5).map((e) => html`
          <li><time>${fmtDate(e.event_date)}</time><span><b>${EVENT_KINDS[e.kind]?.label || e.kind}</b>${e.text ? html`<em>${e.text}</em>` : ''}<small>Quelle: ${sourceOf(e)}</small></span></li>`)}
          ${events.length > 5 ? html`
          <li class="more"><a href="/projekte/${p.id}">Alle ${fmtInt(events.length)} Meldungen ansehen</a></li>` : ''}
        </ol>
        ${cardFoot(ctx, item, back)}
      </div>
    </article>`;
}

/**
 * Die schmale Zeile an der Stelle, an der eben noch die Karte lag.
 * Sie sagt, wohin das Projekt gegangen ist, und nimmt den Schritt zurück. `undo` ist der Status der Liste.
 */
function movedRow(ctx, item, { back, undo }) {
  const { project: p, status } = item;
  const undoBtn = decideForm(ctx, p.id, back, html`<button class="linkbtn" name="status" value="${undo}">Rückgängig</button>`);
  if (status === 'uebernommen') {
    return html`
    <div class="pc-moved ok" id="p${p.id}" role="status">
      ${icon('check', 17)}
      <p><b>Übernommen.</b> ${p.title} liegt jetzt unter <a href="/meine-projekte">Meine Projekte</a>.</p>
      ${undoBtn}
    </div>`;
  }
  if (status === 'aussortiert') {
    return html`
    <div class="pc-moved" id="p${p.id}" role="status">
      ${icon('x', 17)}
      <p><b>Aussortiert.</b> ${p.title}</p>
      ${undoBtn}
      ${REASONS[item.reason] ? html`
      <p class="pc-why">Grund: ${REASONS[item.reason]}. Danke für die Angabe.</p>` : decideForm(ctx, p.id, back, html`<input type="hidden" name="status" value="aussortiert">
          <span>Warum?</span>
          ${Object.entries(REASONS).map(([k, label]) => html`<button class="chip" name="grund" value="${k}">${label}</button>`)}`, 'pc-why')}
    </div>`;
  }
  return html`
    <div class="pc-moved" id="p${p.id}" role="status">
      ${icon('back', 17)}
      <p><b>Zurück im Eingang.</b> ${p.title}</p>
      ${undoBtn}
    </div>`;
}

/** Karten einer Liste. Das eben entschiedene Projekt (`moved`) bleibt als schmale Zeile an seinem Platz. */
function cardList(ctx, items, { customer, back, undo = '', moved = 0 }) {
  return items.map((item) => (item.project.id === moved && item.status !== undo
    ? movedRow(ctx, item, { back, undo })
    : projectCard(ctx, item, { customer, back })));
}

function profileCard(customer) {
  return html`
        <div class="card side">
          <h3>Ihr Suchprofil</h3>
          <dl class="kv">
            <div><dt>Gebiet</dt><dd>${describeAreas(customer.regions, describeAreas(customer.licence))}</dd></div>
            ${SEGMENTS[customer.segment] ? html`<div><dt>Markt</dt><dd>${SEGMENTS[customer.segment]}</dd></div>` : ''}
            <div><dt>Größe</dt><dd>${describeSize(customer)}</dd></div>
          </dl>
          <a class="btn" href="/radar">Suchprofil ändern</a>
        </div>`;
}

function weeksCard(editions, current = 0) {
  return html`
        <div class="card side">
          <h3>Jeden Montag neu</h3>
          ${editions.length ? html`
          <ul class="edlist">
            ${editions.map((e) => html`
              <li class="${e.id === current ? 'on' : ''}">
                <a href="/ausgabe/${e.id}"><span>Woche vom ${fmtDate(e.date)}</span><b>${plural(e.count, 'Projekt', 'Projekte')}</b></a>
              </li>`)}
          </ul>` : html`<p class="muted">Am Montag kommen die ersten Projekte.</p>`}
        </div>`;
}

/**
 * Der Eingang. `items` sind alle Projekte des Kunden aus `workItems`.
 * f: { zeige: '' | 'aussortiert', zone, neu, wunsch }. `moved`: Nummer des eben entschiedenen Projekts.
 */
export function inboxPage(ctx, { items, f, customer, editions, moved = 0 }) {
  const out = f.zeige === 'aussortiert';
  const listStatus = out ? 'aussortiert' : '';
  const match = (i, g) => (!g.zone || zoneOf(i.project.phase) === g.zone) && (!g.neu || i.hasNews) && (!g.wunsch || i.watch);
  const pool = items.filter((i) => i.status === listStatus);
  const shown = items.filter((i) => (i.status === listStatus || i.project.id === moved) && match(i, f));
  const n = shown.filter((i) => i.status === listStatus).length;
  const count = (g) => pool.filter((i) => match(i, { ...f, ...g })).length;
  const here = (g = {}) => pathWith('/eingang', { zeige: f.zeige, zone: f.zone, neu: f.neu, wunsch: f.wunsch, ...g });
  const filtered = Boolean(f.zone || f.neu || f.wunsch);
  const discarded = items.filter((i) => i.status === 'aussortiert').length;
  const back = here();

  const chip = (label, g, on, num, ic = '') => html`
        <a class="chip${on ? ' on' : ''}" href="${here(g)}"${on ? raw(' aria-current="true"') : ''}>${ic ? icon(ic, 14) : ''}<span>${label}</span><b>${fmtInt(num)}</b></a>`;

  let empty = '';
  if (!shown.length) {
    if (filtered) {
      empty = html`
        <div class="card empty">
          ${icon('search', 28)}
          <h2>Kein Projekt passt zu dieser Auswahl.</h2>
          <p class="empty-act"><a class="btn primary" href="${here({ zone: '', neu: false, wunsch: false })}">Auswahl aufheben</a></p>
        </div>`;
    } else if (out) {
      empty = html`
        <div class="card empty">
          ${icon('x', 28)}
          <h2>Sie haben noch nichts aussortiert.</h2>
          <p class="muted">Was nicht zu Ihnen passt, sortieren Sie im Eingang mit einem Klick aus. Hier finden Sie es wieder.</p>
          <p class="empty-act"><a class="btn primary" href="/eingang">Zum Eingang</a></p>
        </div>`;
    } else {
      empty = html`
        <div class="card empty">
          ${icon('check', 28)}
          <h2>Alles geprüft.</h2>
          <p class="muted">Ihr Eingang ist leer. Am Montag kommen neue Projekte aus Ihrem Markt.</p>
          <p class="empty-act"><a class="btn primary" href="/meine-projekte">Meine Projekte ansehen</a><a class="btn" href="/projekte">Alle Projekte ansehen</a></p>
        </div>`;
    }
  }

  const body = html`
    <div class="cols inbox">
      <div>
        <div class="in-top">
          <h1><b>${fmtInt(n)}</b>${filtered ? ` von ${fmtInt(pool.length)}` : ''} ${out ? 'aussortiert' : 'zu prüfen'}</h1>
          ${out
    ? html`<a class="in-link" href="/eingang">${icon('back', 14)}Zurück zum Eingang</a>`
    : discarded ? html`<a class="in-link" href="/eingang?zeige=aussortiert">Aussortiert<b>${fmtInt(discarded)}</b></a>` : ''}
        </div>
        ${pool.length ? html`
        <nav class="chips" aria-label="Auswahl">
          ${chip('Alle', { zone: '' }, !f.zone, count({ zone: '' }))}
          ${ZONE_ORDER.map((z) => chip(ZONES[z].label, { zone: f.zone === z ? '' : z }, f.zone === z, count({ zone: z })))}
          <span class="chips-sep" aria-hidden="true"></span>
          ${chip('Neu diese Woche', { neu: !f.neu }, f.neu, count({ neu: true }), 'calendar')}
          ${chip('Wunschkunden', { wunsch: !f.wunsch }, f.wunsch, count({ wunsch: true }), 'star')}
        </nav>` : ''}
        ${cardList(ctx, shown, { customer, back, undo: listStatus, moved })}
        ${empty}
      </div>
      <aside class="aside">
        ${weeksCard(editions)}
        ${profileCard(customer)}
      </aside>
    </div>`;
  return layout(ctx, {
    title: out ? 'Aussortiert' : 'Eingang',
    active: '/eingang',
    body,
    crumbs: out ? [['Eingang', '/eingang'], 'Aussortiert'] : undefined,
    actions: n
      ? html`<a class="btn" href="${pathWith('/eingang/export.csv', { zeige: f.zeige, zone: f.zone, neu: f.neu, wunsch: f.wunsch })}" title="Diese Liste als Excel-Datei laden">${icon('download', 16)}<span>Excel-Liste laden</span></a>`
      : '',
  });
}

/** Meine Projekte: was der Kunde übernommen hat. */
export function minePage(ctx, { items, customer, moved = 0 }) {
  const shown = items.filter((i) => i.status === 'uebernommen' || i.project.id === moved);
  const n = shown.filter((i) => i.status === 'uebernommen').length;
  const news = shown.filter((i) => i.status === 'uebernommen' && i.hasNews).length;
  const body = html`
    <div class="cols inbox">
      <div>
        <div class="in-top">
          <h1><b>${fmtInt(n)}</b> übernommen</h1>
          ${news ? html`<span class="in-note">${icon('bolt', 14)}${plural(news, 'Projekt', 'Projekte')} mit neuer Meldung in dieser Woche</span>` : ''}
        </div>
        ${cardList(ctx, shown, { customer, back: '/meine-projekte', undo: 'uebernommen', moved })}
        ${shown.length ? '' : html`
        <div class="card empty">
          ${icon('check', 28)}
          <h2>Sie haben noch kein Projekt übernommen.</h2>
          <p class="muted">Im Eingang entscheiden Sie mit einem Klick. Was Sie übernehmen, liegt hier. Kommt eine neue Meldung dazu, sehen Sie es sofort.</p>
          <p class="empty-act"><a class="btn primary" href="/eingang">Zum Eingang</a></p>
        </div>`}
      </div>
      <aside class="aside">
        <div class="card side tint">
          <h3>${icon('plug', 16)}Weiter in Ihr CRM</h3>
          <p class="muted">Laden Sie die Liste als Excel-Datei. Oder fragen Sie Ihren KI-Assistenten nach diesen Projekten.</p>
          <a class="btn" href="/konnektor">KI-Assistent verbinden</a>
        </div>
        ${profileCard(customer)}
      </aside>
    </div>`;
  return layout(ctx, {
    title: 'Meine Projekte',
    active: '/meine-projekte',
    body,
    actions: n
      ? html`<a class="btn primary" href="/meine-projekte/export.csv" title="Meine Projekte als Excel-Datei laden">${icon('download', 16)}<span>Excel-Liste laden</span></a>`
      : '',
  });
}

/** Eine Woche: die Projekte, zu denen an diesem Montag eine Meldung kam. */
export function weekPage(ctx, { edition, items, customer, editions, latest }) {
  const week = `Woche vom ${fmtDate(edition.date)}`;
  const back = `/ausgabe/${edition.id}`;
  const body = html`
    <div class="cols inbox">
      <div>
        <div class="in-top">
          <h1><b>${fmtInt(items.length)}</b> ${items.length === 1 ? 'Projekt' : 'Projekte'} in der Woche vom ${fmtDay(edition.date)}</h1>
          <a class="in-link" href="/eingang">${icon('back', 14)}Zum Eingang</a>
        </div>
        ${latest ? '' : html`
        <p class="oldnote">${icon('clock', 15)}<span>Sie sehen eine frühere Woche. Jede Karte zeigt den Stand von heute.</span></p>`}
        ${cardList(ctx, items, { customer, back })}
        ${items.length ? '' : html`
        <div class="card empty">
          ${icon('check', 28)}
          <h2>In dieser Woche passte kein Projekt zu Ihrem Suchprofil.</h2>
          <p class="empty-act"><a class="btn primary" href="/eingang">Zum Eingang</a><a class="btn" href="/radar">Suchprofil ändern</a></p>
        </div>`}
      </div>
      <aside class="aside">
        ${weeksCard(editions, edition.id)}
        ${profileCard(customer)}
      </aside>
    </div>`;
  return layout(ctx, {
    title: week,
    active: '/eingang',
    body,
    crumbs: [['Eingang', '/eingang'], week],
    actions: items.length
      ? html`<a class="btn" href="/ausgabe/${edition.id}/export.csv" title="Diese Woche als Excel-Datei laden">${icon('download', 16)}<span>Excel-Liste laden</span></a>`
      : '',
  });
}

export function noEditionPage(ctx) {
  return layout(ctx, {
    title: 'Eingang',
    active: '/eingang',
    width: 'mid',
    body: html`
      <div class="card empty">
        ${icon('clock', 28)}
        <h2>Ihre ersten Projekte kommen am Montag.</h2>
        <p class="muted">Ihr Radar läuft. Am Montag liegen hier die Projekte aus Ihrem Markt. Bis dahin lohnen sich zwei Schritte.</p>
        <p class="empty-act"><a class="btn primary" href="/radar#wunschkunden">Wunschkunden eintragen</a><a class="btn" href="/projekte">Alle Projekte ansehen</a></p>
      </div>`,
  });
}

// ---------------------------------------------------------------------------
// Alle Projekte (das Archiv)

export function archivePage(ctx, { result, f, customer }) {
  const qs = (extra) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...f, ...extra })) if (v !== '' && v != null && v !== false) p.set(k, v === true ? '1' : v);
    const s = p.toString();
    return s ? `?${s}` : '';
  };
  const { items, total, limit, offset } = result;
  const select = (name, label, options, value) => html`
    <label class="field compact"><span>${label}</span>
      <select name="${name}">
        <option value="">Alle</option>
        ${options.map(([v, l]) => html`<option value="${v}" ${String(value) === String(v) ? raw('selected') : ''}>${l}</option>`)}
      </select></label>`;
  const filtered = Boolean(f.q || f.zone || f.phase || f.type || f.country || f.watch || f.all);
  const body = html`
    ${pageHead({
    title: html`Alle Projekte <span class="count">${fmtInt(total)}</span>`,
    sub: html`Jedes Projekt aus Ihrem Markt, auch aus früheren Wochen. ${f.all
      ? html`Sie sehen Ihr ganzes Gebiet: ${describeAreas(customer.licence)}.`
      : html`Sie sehen, was zu Ihrem Suchprofil passt.`}`,
  })}
    <div class="card table">
      <form method="get" action="/projekte" class="filters">
        <label class="field grow"><span>Suche</span>
          <div class="searchbox">${icon('search', 16)}<input type="search" name="q" value="${f.q}" placeholder="Firma, Ort oder Stichwort"></div></label>
        ${select('zone', 'Zeitpunkt', ['now', 'early', 'late'].map((z) => [z, ZONES[z].label]), f.zone)}
        ${select('type', 'Art', Object.entries(PROJECT_TYPES), f.type)}
        ${select('country', 'Land', Object.entries(COUNTRIES), f.country)}
        <div class="filter-checks">
          <label class="check"><input type="checkbox" name="watch" value="1" ${f.watch ? raw('checked') : ''}><span>Nur Wunschkunden</span></label>
          <label class="check"><input type="checkbox" name="all" value="1" ${f.all ? raw('checked') : ''}><span>Auch außerhalb meines Suchprofils</span></label>
        </div>
        <button class="btn primary">Filtern</button>
        ${filtered ? html`<a class="btn" href="/projekte">Zurücksetzen</a>` : ''}
      </form>
      ${items.length ? html`
      <div class="tr th"><span>Firma und Projekt</span><span class="c-ort">Ort</span><span>Größe</span><span>Letzte Meldung</span><span>Zeitpunkt</span></div>
      ${items.map(({ project: p, last, watch, status }) => html`
        <a class="tr" href="/projekte/${p.id}">
          <span class="c-main"><b>${watch ? icon('star', 13) : ''}${p.company}${status
    ? html`<span class="tag ${status === 'uebernommen' ? 'ok' : 'upd'}">${status === 'uebernommen' ? 'Übernommen' : 'Aussortiert'}</span>` : ''}</b><small>${p.title}<span class="c-place"> · ${placeOf(p)}</span></small></span>
          <span class="c-ort" data-l="Ort">${placeOf(p)}</span>
          <span data-l="Größe">${fmtSize(p) || 'nicht bekannt'}</span>
          <span data-l="Meldung">${last ? html`${EVENT_KINDS[last.kind]?.label || last.kind}<small>${fmtDate(last.event_date)}</small>` : ''}</span>
          <span>${stageMark(p.phase)}</span>
        </a>`)}
      <div class="tablefoot">
        <span>${offset + 1} bis ${Math.min(offset + limit, total)} von ${plural(total, 'Projekt', 'Projekten')}</span>
        <div>
          ${offset > 0 ? html`<a class="btn small" href="/projekte${qs({ offset: Math.max(0, offset - limit) })}">${icon('back', 14)}Zurück</a>` : ''}
          ${offset + limit < total ? html`<a class="btn small" href="/projekte${qs({ offset: offset + limit })}">Weiter${icon('arrow', 14)}</a>` : ''}
        </div>
      </div>` : html`
      <div class="empty">
        ${icon('search', 28)}
        <h2>Kein Projekt passt zu dieser Suche.</h2>
        <p class="muted">Ändern Sie die Suche. Oder sehen Sie auch Projekte außerhalb Ihres Suchprofils an.</p>
        <p class="empty-act"><a class="btn primary" href="/projekte">Suche zurücksetzen</a>${f.all ? '' : html`<a class="btn" href="/projekte?all=1">Auch außerhalb des Suchprofils zeigen</a>`}</p>
      </div>`}
    </div>`;
  return layout(ctx, { title: 'Alle Projekte', active: '/projekte', body });
}

// ---------------------------------------------------------------------------
// Projekt

export function projectPage(ctx, { data }) {
  const { project: p, events, watch, inFilter, status } = data;
  const firstInPhase = {};
  for (const ev of [...events].reverse()) if (!firstInPhase[ev.phase]) firstInPhase[ev.phase] = ev.event_date;
  const back = `/projekte/${p.id}`;
  const taken = status === 'uebernommen';
  const decision = status
    ? html`
        <span class="pc-state ${taken ? 'ok' : 'off'}">${icon(taken ? 'check' : 'x', 15)}${taken ? 'Übernommen' : 'Aussortiert'}${data.decidedAt ? ` am ${dayOf(data.decidedAt)}` : ''}${!taken && REASONS[data.reason] ? ` · ${REASONS[data.reason]}` : ''}</span>
        ${decideForm(ctx, p.id, back, html`<button class="btn" name="status" value="">${icon('back', 15)}<span>Zurück in den Eingang</span></button>`, 'pc-act')}`
    : decideForm(ctx, p.id, back, html`<button class="btn primary" name="status" value="uebernommen">${icon('check', 16)}<span>Übernehmen</span></button>
          <button class="btn" name="status" value="aussortiert">${icon('x', 15)}<span>Aussortieren</span></button>`, 'pc-act');
  // Der Pfad oben zeigt, wo das Projekt gerade liegt.
  const home = taken ? ['Meine Projekte', '/meine-projekte'] : !status && inFilter ? ['Eingang', '/eingang'] : ['Alle Projekte', '/projekte'];
  const body = html`
    <div class="phead">
      <div>
        <span class="ph-over">${PROJECT_TYPES[p.type] || p.type}${p.sector ? html` · ${p.sector}` : ''}</span>
        <h1>${p.title}</h1>
        <p class="co big">${icon('building', 17)}<b>${p.company}</b><span>${placeOf(p)}, ${COUNTRIES[p.country] || p.country}</span></p>
        ${watch || !inFilter ? html`
        <div class="tags">
          ${watch ? html`<span class="tag watch">${icon('star', 13)}Ihr Wunschkunde</span>` : ''}
          ${inFilter ? '' : html`<span class="tag upd">Außerhalb Ihres Suchprofils</span>`}
        </div>` : ''}
      </div>
      <div class="phead-r">${zonePill(p.phase)}<div class="pdecide">${decision}</div></div>
    </div>
    <ol class="stepper">
      ${[1, 2, 3, 4].map((n) => html`
        <li class="${n < p.phase ? 'done' : n === p.phase ? 'now' : ''}">
          <span class="st-n">${n < p.phase ? icon('check', 14) : n}</span>
          <span class="st-t"><b>${PHASES[n].name}</b><small>${firstInPhase[n] ? `seit ${fmtDate(firstInPhase[n])}` : n > p.phase ? 'noch offen' : 'ohne Meldung'}</small></span>
        </li>`)}
    </ol>
    <div class="cols">
      <div>
        <div class="next big"><span class="chip-ic amber">${icon('bolt', 15)}</span><b>Ihr nächster Schritt</b><p>${nextStepOf(p)}</p></div>
        ${p.summary ? html`<div class="card pad"><h3>Worum es geht</h3><p>${p.summary}</p></div>` : ''}
        <div class="card pad">
          <div class="cardhead"><h3>Verlauf</h3><span class="count">${plural(events.length, 'Meldung', 'Meldungen')}</span></div>
          <ol class="timeline">
            ${events.map((ev) => html`
              <li>
                <span class="tl-dot p${ev.phase}"></span>
                <div class="tl-b">
                  <div class="tl-h"><b>${EVENT_KINDS[ev.kind]?.label || ev.kind}</b><time>${fmtDate(ev.event_date)}</time></div>
                  ${ev.text ? html`<p>${ev.text}</p>` : ''}
                  <p class="tl-s">${icon('file', 14)}<span>Quelle: ${sourceOf(ev)}</span></p>
                </div>
              </li>`)}
          </ol>
        </div>
      </div>
      <aside class="aside">
        <div class="card side">
          <h3>Eckdaten</h3>
          <dl class="kv">
            <div><dt>${icon('pin', 15)}Ort</dt><dd>${placeOf(p)}</dd></div>
            <div><dt>${icon('ruler', 15)}Fläche</dt><dd>${p.area_m2 != null ? fmtArea(p.area_m2) : 'nicht bekannt'}</dd></div>
            <div><dt>${icon('layers', 15)}Investition</dt><dd>${p.invest_eur != null ? fmtInvest(p.invest_eur) : 'nicht bekannt'}</dd></div>
            <div><dt>${icon('radar', 15)}Schritt</dt><dd>${p.phase} von 4 · ${PHASES[p.phase].name}</dd></div>
          </dl>
        </div>
        <div class="card side tint">
          <h3>${icon('shield', 16)}So prüfen wir</h3>
          <p class="muted">Jede Meldung kommt aus einer benannten Quelle. Ein Mensch hat sie gelesen und freigegeben.</p>
        </div>
      </aside>
    </div>`;
  return layout(ctx, { title: p.title, active: home[1], body, crumbs: [home, p.title] });
}

// ---------------------------------------------------------------------------
// KI-Assistent (Konnektor)

export function connectorPage(ctx, { customer, newUrl = '' }) {
  const active = Boolean(customer.mcp_token_hash);
  const body = html`
    ${pageHead({
    title: 'Der Projektradar in Ihrem KI-Assistenten',
    sub: 'Fragen Sie Ihren Assistenten nach neuen Projekten. Er liest unsere Projekte und vergleicht sie mit Ihrem CRM. Ihre Kundenliste verlässt Ihr Haus nicht.',
    side: active ? html`<span class="state on">${icon('check', 14)}Zugang aktiv</span>` : html`<span class="state off">noch nicht eingerichtet</span>`,
  })}
    ${newUrl ? html`
    <div class="card pad keybox">
      <h3>${icon('key', 18)}Ihre persönliche Adresse</h3>
      <p>Kopieren Sie die Adresse <b>jetzt</b>. Aus Sicherheitsgründen zeigen wir sie nur dieses eine Mal.</p>
      <div class="copyrow"><input type="text" readonly value="${newUrl}" data-copy-source aria-label="Adresse für Ihren Assistenten">
        <button type="button" class="btn primary" data-copy>${icon('copy', 16)}<span>Kopieren</span></button></div>
      <p class="hint">Die Adresse ist wie ein Schlüssel. Geben Sie sie nur an Ihren eigenen Assistenten.</p>
    </div>` : ''}
    <div class="cols even">
      <div>
        <div class="card pad">
          <h3>So richten Sie ihn ein</h3>
          <ol class="steps">
            <li><span>1</span><div><b>Adresse erzeugen</b><p>Ein Klick auf den Knopf rechts.</p></div></li>
            <li><span>2</span><div><b>Im Assistenten eintragen</b><p>Fügen Sie die Adresse in Claude oder ChatGPT als eigenen Konnektor (MCP) hinzu. Sie finden das in den Einstellungen für Konnektoren.</p></div></li>
            <li><span>3</span><div><b>Fragen stellen</b><p>Der Assistent liest ab jetzt Ihren Eingang, Ihre Projekte und jede Woche.</p></div></li>
          </ol>
        </div>
        <div class="card pad">
          <h3>Fragen, die funktionieren</h3>
          <ul class="prompts">
            <li>Welche neuen Projekte gibt es diese Woche in meinem Gebiet?</li>
            <li>Welche davon passen zu meinen offenen Angeboten im CRM?</li>
            <li>Was gibt es Neues bei den Projekten, die ich übernommen habe?</li>
            <li>Welche Projekte in Hessen sollte ich jetzt ansprechen?</li>
            <li>Fass den Verlauf von Projekt 12 zusammen und nenne die Quellen.</li>
          </ul>
        </div>
      </div>
      <div>
        <div class="card pad">
          <h3>Status</h3>
          <dl class="kv">
            <div><dt>Zugang</dt><dd>${active ? html`<span class="state on">${icon('check', 14)}aktiv</span>` : html`<span class="state off">nicht eingerichtet</span>`}</dd></div>
            ${active ? html`
            <div><dt>Schlüssel endet auf</dt><dd><code>${customer.mcp_token_hint}</code></dd></div>
            <div><dt>Erzeugt am</dt><dd>${fmtDateTime(customer.mcp_token_created)}</dd></div>
            <div><dt>Zuletzt genutzt</dt><dd>${customer.mcp_last_used ? fmtDateTime(customer.mcp_last_used) : 'noch nie'}</dd></div>
            <div><dt>Abfragen bisher</dt><dd>${fmtInt(customer.mcp_calls)}</dd></div>` : ''}
          </dl>
          <div class="formfoot stack">
            <form method="post" action="/konnektor/zugang" ${active ? raw('data-confirm="Eine neue Adresse erzeugen? Die alte gilt dann nicht mehr."') : ''}>
              ${csrfField(ctx.csrf)}
              <button class="btn primary block">${icon('key', 16)}${active ? 'Neue Adresse erzeugen' : 'Adresse erzeugen'}</button>
            </form>
            ${active ? html`
            <form method="post" action="/konnektor/abschalten" data-confirm="Den Zugang abschalten?">
              ${csrfField(ctx.csrf)}<button class="btn block">Zugang abschalten</button>
            </form>` : ''}
          </div>
        </div>
        <div class="card pad tint">
          <h3>Was der Assistent lesen kann</h3>
          <ul class="ticks">
            <li>${icon('check', 15)}Ihren Eingang und Ihre übernommenen Projekte</li>
            <li>${icon('check', 15)}Diese Woche und frühere Wochen</li>
            <li>${icon('check', 15)}Alle Projekte in Ihrem Gebiet</li>
            <li>${icon('check', 15)}Verlauf und Quellen je Projekt</li>
          </ul>
          <p class="hint">Der Assistent liest nur. Er ändert nichts und sendet nichts.</p>
        </div>
      </div>
    </div>`;
  return layout(ctx, { title: 'KI-Assistent', active: '/konnektor', body });
}

// ---------------------------------------------------------------------------
// Konto (Passwort)

export function passwordCard(ctx, { action, error = '' }) {
  return html`
    <form method="post" action="${action}" class="card pad narrow" id="konto">
      ${csrfField(ctx.csrf)}
      <h3>${icon('lock', 16)}Passwort ändern</h3>
      ${errorBox(error)}
      <label class="field"><span>Aktuelles Passwort</span><input type="password" name="current" autocomplete="current-password" required></label>
      <label class="field"><span>Neues Passwort</span><input type="password" name="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" required>
        <small>Mindestens ${MIN_PASSWORD} Zeichen.</small></label>
      <label class="field"><span>Neues Passwort wiederholen</span><input type="password" name="password2" autocomplete="new-password" minlength="${MIN_PASSWORD}" required></label>
      <div class="formfoot"><button class="btn">Passwort ändern</button></div>
    </form>`;
}
