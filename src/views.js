// Seiten für Kunden: Anmeldung, Einrichtung, Ausgabe, Archiv, Projekt, Wunschliste, Konnektor, Konto.

import {
  BEST_WINDOW, COUNTRIES, EVENT_KINDS, PHASES, PROJECT_TYPES, SEGMENTS, describeAreas, describeSize, editionLabel,
  fmtDate, fmtDateLong, fmtDateTime, fmtInput, fmtInt, fmtSize, nextStepOf, regionName,
} from './core.js';
import { MIN_PASSWORD } from './auth.js';
import { areaPicker, authLayout, csrfField, errorBox, html, icon, layout, phasePill, raw } from './ui.js';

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
// Einrichtung in fünf Fragen (auch als "Mein Radar" zum Ändern)

export function setupPage(ctx, { customer, form, error = '', first = true, watchCount = 0, extra = '' }) {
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
    <div class="pagehead">
      <div>
        <span class="eyebrow blue">${first ? 'EINRICHTUNG' : 'MEIN RADAR'}</span>
        <h1>${first ? 'Fünf Fragen, dann läuft Ihr Radar' : 'Ihr Radar anpassen'}</h1>
        <p class="lead">${first
    ? 'Die Signale sind Standard. Sie wählen nichts aus Menüs. Sie sagen uns nur, was für Sie zählt.'
    : 'Diese Angaben bestimmen, was in Ihrer Ausgabe und in Ihrer Montags-Mail steht.'}</p>
      </div>
      <div class="packbox">
        <small>Ihr Paket</small>
        <b>${SEGMENTS[customer.segment] || customer.segment}</b>
        <span>Lizenzgebiet: ${describeAreas(customer.licence)}</span>
      </div>
    </div>
    ${errorBox(error)}
    <form method="post" action="${first ? '/einrichtung' : '/radar'}" class="card setup">
      ${csrfField(ctx.csrf)}
      ${q(1, 'Was verkaufen Sie?', 'Ein Satz reicht.', html`
        <input type="text" name="offer" value="${f.offer}" maxlength="200" placeholder="z. B. Fördertechnik und Lagerautomation" required>`)}
      ${q(2, 'An wen?', 'Wer entscheidet bei Ihren Kunden über den Kauf?', html`
        <input type="text" name="buyers" value="${f.buyers}" maxlength="200" placeholder="z. B. Betreiber von Lagern und Werken" required>`)}
      ${q(3, 'Wo?', 'Nichts angekreuzt heißt: Ihr ganzes Lizenzgebiet.', areaPicker({ name: 'regions', selected: f.regions, allowed: customer.licence }))}
      ${q(4, 'Ab welcher Projektgröße?', 'Ein Projekt passt, wenn es eine der beiden Schwellen erreicht. Leer heißt: jede Größe.', html`
        <div class="row2">
          <label class="field"><span>Fläche ab</span>
            <div class="unit"><input type="text" inputmode="numeric" name="min_area" value="${fmtInput(f.min_area)}" placeholder="5.000"><i>m²</i></div></label>
          <label class="field"><span>Investition ab</span>
            <div class="unit"><input type="text" inputmode="numeric" name="min_invest" value="${fmtInput(f.min_invest)}" placeholder="5.000.000"><i>€</i></div></label>
        </div>`)}
      ${q(5, 'Ihre Wunschkunden?', first
    ? 'Freiwillig. Eine Firma je Zeile. Treffer stehen in Ihrer Ausgabe ganz oben.'
    : '', first ? html`
        <textarea name="watch" rows="4" placeholder="Muster Logistik GmbH&#10;Beispiel Maschinenbau AG" data-watch-target></textarea>
        <label class="filepick">${icon('file', 16)}<span>Liste aus Datei laden (CSV oder Text)</span>
          <input type="file" accept=".csv,.txt,text/plain,text/csv" data-watch-file hidden></label>` : html`
        <p class="muted">Sie haben ${plural(watchCount, 'Firma', 'Firmen')} auf Ihrer Wunschliste.
          <a href="/wunschliste">Wunschliste bearbeiten</a></p>`)}
      ${first ? '' : html`
      <section class="q more">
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
    ${extra}`;
  return layout(ctx, { title: first ? 'Einrichtung' : 'Mein Radar', active: first ? '' : '/radar', body });
}

// ---------------------------------------------------------------------------
// Ausgabe: die Zeitung

function story(item, { lead = false } = {}) {
  const { project: p, events } = item;
  const ev = events[0];
  const kind = EVENT_KINDS[ev.kind]?.label || ev.kind;
  return html`
    <article class="story${lead ? ' headline' : ''}${item.watch ? ' watch' : ''}">
      <header>
        <span class="kicker">${PROJECT_TYPES[p.type] || p.type} · ${regionName(p.region)}</span>
        ${phasePill(p.phase)}
      </header>
      <h2><a href="/projekte/${p.id}">${p.title}</a></h2>
      <p class="co">${icon('building', 15)}<span>${p.company}${p.place ? html` · ${p.place}` : ''}</span></p>
      ${p.summary && lead ? html`<p class="sum">${p.summary}</p>` : ''}
      <dl class="facts">
        <div><dt>Stand</dt><dd>${kind} · ${fmtDate(ev.event_date)}${events.length > 1 ? html` <em>und ${plural(events.length - 1, 'weitere Meldung', 'weitere Meldungen')}</em>` : ''}</dd></div>
        <div><dt>Größe</dt><dd>${fmtSize(p) || 'nicht bekannt'}</dd></div>
        <div><dt>Quelle</dt><dd>${sourceOf(ev)}</dd></div>
      </dl>
      <div class="next"><b>Ihr nächster Schritt:</b> ${nextStepOf(p)}</div>
      <footer>
        <span class="tags">
          ${item.watch ? html`<span class="tag watch">${icon('star', 13)}Auf Ihrer Wunschliste</span>` : ''}
          <span class="tag ${item.isNew ? 'new' : 'upd'}">${item.isNew ? 'Neu im Archiv' : 'Neuer Stand'}</span>
        </span>
        <a class="more" href="/projekte/${p.id}">Zum Projekt${icon('arrow', 15)}</a>
      </footer>
    </article>`;
}

function phaseLegend(items) {
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const i of items) counts[i.project.phase] += 1;
  return html`
    <div class="card side">
      <h3>Die vier Kaufphasen</h3>
      <ol class="legend">
        ${[1, 2, 3, 4].map((n) => html`
          <li class="${BEST_WINDOW.has(n) ? 'best' : ''}">
            <span class="dot p${n}">${n}</span>
            <span class="lg-t"><b>${PHASES[n].name}</b><small>${PHASES[n].kurz}</small></span>
            <span class="lg-n">${counts[n]}</span>
          </li>`)}
      </ol>
      <p class="hint">Phase 2 und 3 sind das beste Fenster für die Ansprache.</p>
    </div>`;
}

export function editionPage(ctx, { edition, items, customer, editions, latest }) {
  const news = items.filter((i) => i.isNew).length;
  const hits = items.filter((i) => i.watch).length;
  const byType = {};
  for (const i of items) byType[i.project.type] = (byType[i.project.type] || 0) + 1;
  const scope = [describeAreas(customer.regions, describeAreas(customer.licence)), SEGMENTS[customer.segment] || '', describeSize(customer)]
    .filter(Boolean).join(' · ');
  const body = html`
    <div class="masthead">
      <div class="mast-row">
        <span class="mast-name">PROJEKTRADAR</span>
        <span class="mast-meta">Ausgabe KW ${edition.week} · ${fmtDateLong(edition.date)}</span>
      </div>
      <div class="mast-sub">
        <span>${icon('pin', 15)}Ihr Gebiet: ${scope}</span>
        ${latest ? '' : html`<a href="/ausgabe" class="mast-back">${icon('back', 15)}Zur aktuellen Ausgabe</a>`}
      </div>
    </div>
    <div class="chips">
      <span class="chip strong">${plural(items.length, 'Projekt', 'Projekte')}</span>
      ${news ? html`<span class="chip">${news} neu im Archiv</span>` : ''}
      ${items.length - news ? html`<span class="chip">${items.length - news} mit neuem Stand</span>` : ''}
      ${hits ? html`<span class="chip watch">${icon('star', 13)}${hits} auf Ihrer Wunschliste</span>` : ''}
      ${Object.entries(byType).map(([t, n]) => html`<span class="chip soft">${PROJECT_TYPES[t] || t} ${n}</span>`)}
    </div>
    <div class="cols">
      <div class="stories">
        ${items.length ? html`
          ${story(items[0], { lead: true })}
          <div class="storygrid">${items.slice(1).map((i) => story(i))}</div>` : html`
          <div class="card empty">
            ${icon('check', 28)}
            <h2>Diese Woche gibt es nichts Neues in Ihrem Gebiet.</h2>
            <p class="muted">Wir haben die Quellen geprüft. Kein Projekt passt in dieser Ausgabe zu Ihrem Filter.</p>
            <a class="btn" href="/projekte">Zum Archiv</a>
          </div>`}
      </div>
      <aside class="aside">
        ${phaseLegend(items)}
        <div class="card side">
          <h3>Mitnehmen</h3>
          <a class="btn primary block" href="/ausgabe/${edition.id}/export.csv">${icon('download', 17)}Excel-Liste laden</a>
          <a class="btn block" href="/konnektor">${icon('plug', 17)}Im eigenen Assistenten fragen</a>
        </div>
        <div class="card side">
          <h3>Frühere Ausgaben</h3>
          <ul class="edlist">
            ${editions.map((e) => html`
              <li class="${e.id === edition.id ? 'on' : ''}">
                <a href="/ausgabe/${e.id}"><span>${editionLabel(e)}</span><b>${e.count}</b></a>
              </li>`)}
          </ul>
        </div>
      </aside>
    </div>`;
  return layout(ctx, { title: `Ausgabe KW ${edition.week}`, active: '/ausgabe', body, wide: true });
}

export function noEditionPage(ctx) {
  return layout(ctx, {
    title: 'Ausgabe',
    active: '/ausgabe',
    body: html`
      <div class="card empty">
        ${icon('clock', 28)}
        <h2>Ihre erste Ausgabe erscheint am Montag.</h2>
        <p class="muted">Ihr Radar ist eingerichtet. Sobald die Redaktion die nächste Ausgabe abschließt, steht sie hier.</p>
      </div>`,
  });
}

// ---------------------------------------------------------------------------
// Archiv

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
  const body = html`
    <div class="pagehead">
      <div>
        <span class="eyebrow blue">ARCHIV</span>
        <h1>Alle Projekte</h1>
        <p class="lead">Jedes Projekt mit seiner ganzen Geschichte. ${f.all
    ? html`Sie sehen Ihr ganzes Lizenzgebiet: ${describeAreas(customer.licence)}.`
    : html`Sie sehen, was zu Ihrem Filter passt.`}</p>
      </div>
    </div>
    <form method="get" action="/projekte" class="card filters">
      <label class="field grow"><span>Suche</span>
        <div class="searchbox">${icon('search', 17)}<input type="search" name="q" value="${f.q}" placeholder="Firma, Ort oder Stichwort"></div></label>
      ${select('phase', 'Phase', [1, 2, 3, 4].map((n) => [n, `${n} · ${PHASES[n].name}`]), f.phase)}
      ${select('type', 'Art', Object.entries(PROJECT_TYPES), f.type)}
      ${select('country', 'Land', Object.entries(COUNTRIES), f.country)}
      <div class="filter-checks">
        <label class="check"><input type="checkbox" name="watch" value="1" ${f.watch ? raw('checked') : ''}><span>Nur Wunschliste</span></label>
        <label class="check"><input type="checkbox" name="all" value="1" ${f.all ? raw('checked') : ''}><span>Ganzes Lizenzgebiet</span></label>
      </div>
      <button class="btn primary">Filtern</button>
    </form>
    <div class="listhead">
      <b>${plural(total, 'Projekt', 'Projekte')}</b>
      ${f.q || f.phase || f.type || f.country || f.watch || f.all ? html`<a href="/projekte">Filter zurücksetzen</a>` : ''}
    </div>
    ${items.length ? html`
    <div class="card table">
      <div class="tr th"><span>Projekt</span><span>Ort</span><span>Größe</span><span>Stand</span><span>Phase</span></div>
      ${items.map(({ project: p, last, watch }) => html`
        <a class="tr" href="/projekte/${p.id}">
          <span class="c-main"><b>${p.title}</b><small>${watch ? html`${icon('star', 12)}` : ''}${p.company} · ${PROJECT_TYPES[p.type] || p.type}</small></span>
          <span data-l="Ort">${placeOf(p)}</span>
          <span data-l="Größe">${fmtSize(p) || 'nicht bekannt'}</span>
          <span data-l="Stand">${last ? html`${EVENT_KINDS[last.kind]?.label || last.kind}<small>${fmtDate(last.event_date)}</small>` : ''}</span>
          <span>${phasePill(p.phase)}</span>
        </a>`)}
    </div>
    <div class="pager">
      ${offset > 0 ? html`<a class="btn" href="/projekte${qs({ offset: Math.max(0, offset - limit) })}">${icon('back', 15)}Zurück</a>` : html`<span></span>`}
      <span class="muted">${offset + 1} bis ${Math.min(offset + limit, total)} von ${fmtInt(total)}</span>
      ${offset + limit < total ? html`<a class="btn" href="/projekte${qs({ offset: offset + limit })}">Weiter${icon('arrow', 15)}</a>` : html`<span></span>`}
    </div>` : html`
    <div class="card empty">
      ${icon('search', 28)}
      <h2>Kein Projekt passt zu dieser Suche.</h2>
      <p class="muted">Ändern Sie den Filter oder schalten Sie „Ganzes Lizenzgebiet“ ein.</p>
    </div>`}`;
  return layout(ctx, { title: 'Projekte', active: '/projekte', body, wide: true });
}

// ---------------------------------------------------------------------------
// Projekt

export function projectPage(ctx, { data }) {
  const { project: p, events, watch, inFilter } = data;
  const firstInPhase = {};
  for (const ev of [...events].reverse()) if (!firstInPhase[ev.phase]) firstInPhase[ev.phase] = ev.event_date;
  const body = html`
    <a class="crumb" href="/projekte">${icon('back', 15)}Alle Projekte</a>
    <div class="phead">
      <div class="phead-l">
        <span class="kicker">${PROJECT_TYPES[p.type] || p.type}${p.sector ? html` · ${p.sector}` : ''}</span>
        <h1>${p.title}</h1>
        <p class="co big">${icon('building', 18)}<span>${p.company}</span></p>
        <div class="tags">
          ${watch ? html`<span class="tag watch">${icon('star', 13)}Auf Ihrer Wunschliste</span>` : ''}
          ${inFilter ? '' : html`<span class="tag upd">Außerhalb Ihres Filters</span>`}
        </div>
      </div>
      <div class="phead-r">${phasePill(p.phase)}</div>
    </div>
    <ol class="stepper">
      ${[1, 2, 3, 4].map((n) => html`
        <li class="${n < p.phase ? 'done' : n === p.phase ? 'now' : ''}${BEST_WINDOW.has(n) ? ' best' : ''}">
          <span class="st-n">${n < p.phase ? icon('check', 15) : n}</span>
          <span class="st-t"><b>${PHASES[n].name}</b><small>${firstInPhase[n] ? `seit ${fmtDate(firstInPhase[n])}` : n > p.phase ? 'noch offen' : 'ohne Meldung'}</small></span>
        </li>`)}
    </ol>
    <div class="cols">
      <div>
        <div class="next big"><b>Ihr nächster Schritt</b><p>${nextStepOf(p)}</p></div>
        ${p.summary ? html`<div class="card pad"><h3>Worum es geht</h3><p>${p.summary}</p></div>` : ''}
        <div class="card pad">
          <h3>Verlauf</h3>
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
            <div><dt>${icon('pin', 15)}Ort</dt><dd>${placeOf(p)}, ${COUNTRIES[p.country] || p.country}</dd></div>
            <div><dt>${icon('ruler', 15)}Größe</dt><dd>${fmtSize(p) || 'nicht bekannt'}</dd></div>
            <div><dt>${icon('layers', 15)}Phase</dt><dd>${p.phase} · ${PHASES[p.phase].name}</dd></div>
            <div><dt>${icon('clock', 15)}Meldungen</dt><dd>${events.length}</dd></div>
          </dl>
        </div>
        <div class="card side tint">
          <h3>So prüfen wir</h3>
          <p class="muted">Jede Meldung kommt aus einer benannten Quelle. Ein Mensch hat sie gelesen und freigegeben.</p>
        </div>
      </aside>
    </div>`;
  return layout(ctx, { title: p.title, active: '/projekte', body, wide: true });
}

// ---------------------------------------------------------------------------
// Wunschliste

export function watchPage(ctx, { entries, hits, max }) {
  const body = html`
    <div class="pagehead">
      <div>
        <span class="eyebrow blue">WUNSCHLISTE</span>
        <h1>Ihre Wunschkunden</h1>
        <p class="lead">Baut eine dieser Firmen, steht das Projekt in Ihrer Ausgabe ganz oben.</p>
      </div>
    </div>
    <div class="cols even">
      <div>
        <form method="post" action="/wunschliste" class="card pad">
          ${csrfField(ctx.csrf)}
          <h3>Firmen hinzufügen</h3>
          <p class="muted">Eine Firma je Zeile. Die Rechtsform ist egal: „Muster Logistik“ findet auch „Muster Logistik GmbH“.</p>
          <textarea name="watch" rows="7" placeholder="Muster Logistik GmbH&#10;Beispiel Maschinenbau AG" data-watch-target required></textarea>
          <div class="formfoot">
            <button class="btn primary">${icon('plus', 16)}Hinzufügen</button>
            <label class="filepick">${icon('file', 16)}<span>Aus Datei laden</span>
              <input type="file" accept=".csv,.txt,text/plain,text/csv" data-watch-file hidden></label>
          </div>
        </form>
        <div class="card pad tint">
          <h3>${icon('lock', 17)}Lieber nichts hochladen?</h3>
          <p class="muted">Dann nutzen Sie den Konnektor. Ihr KI-Assistent gleicht unsere Meldungen mit Ihrem CRM ab. Ihre Kundenliste bleibt in Ihrem Haus.</p>
          <a class="btn" href="/konnektor">${icon('plug', 16)}Zum Konnektor</a>
        </div>
      </div>
      <div>
        <div class="card pad">
          <h3>Treffer im Archiv</h3>
          ${hits.length ? html`
            <ul class="hitlist">
              ${hits.map((p) => html`
                <li><a href="/projekte/${p.id}"><span><b>${p.company}</b><small>${p.title} · ${placeOf(p)}</small></span>${phasePill(p.phase)}</a></li>`)}
            </ul>` : html`<p class="muted">Noch kein Projekt einer Firma von Ihrer Liste.</p>`}
        </div>
        <div class="card pad">
          <div class="cardhead">
            <h3>Ihre Liste <span class="count">${entries.length} von ${fmtInt(max)}</span></h3>
            ${entries.length ? html`
              <form method="post" action="/wunschliste/leeren" data-confirm="Die ganze Wunschliste leeren?">
                ${csrfField(ctx.csrf)}<button class="linkbtn danger">Alle entfernen</button>
              </form>` : ''}
          </div>
          ${entries.length ? html`
            <ul class="watchlist">
              ${entries.map((e) => html`
                <li><span>${e.company}</span>
                  <form method="post" action="/wunschliste/${e.id}/entfernen">${csrfField(ctx.csrf)}
                    <button class="iconbtn small" title="Entfernen" aria-label="${e.company} entfernen">${icon('x', 14)}</button></form>
                </li>`)}
            </ul>` : html`<p class="muted">Ihre Liste ist leer.</p>`}
        </div>
      </div>
    </div>`;
  return layout(ctx, { title: 'Wunschliste', active: '/wunschliste', body });
}

// ---------------------------------------------------------------------------
// Konnektor

export function connectorPage(ctx, { customer, newUrl = '' }) {
  const active = Boolean(customer.mcp_token_hash);
  const body = html`
    <div class="pagehead">
      <div>
        <span class="eyebrow blue">KONNEKTOR</span>
        <h1>Der Projektradar in Ihrem KI-Assistenten</h1>
        <p class="lead">Fragen Sie Ihren Assistenten nach neuen Projekten. Er liest unser Archiv und vergleicht es mit Ihrem CRM. Ihre Kundenliste verlässt Ihr Haus nicht.</p>
      </div>
    </div>
    ${newUrl ? html`
    <div class="card pad keybox">
      <h3>${icon('key', 18)}Ihre persönliche Adresse</h3>
      <p>Kopieren Sie die Adresse <b>jetzt</b>. Aus Sicherheitsgründen zeigen wir sie nur dieses eine Mal.</p>
      <div class="copyrow"><input type="text" readonly value="${newUrl}" data-copy-source aria-label="Adresse des Konnektors">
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
            <li><span>3</span><div><b>Fragen stellen</b><p>Der Assistent liest ab jetzt Ihre Ausgabe und das Archiv.</p></div></li>
          </ol>
        </div>
        <div class="card pad">
          <h3>Fragen, die funktionieren</h3>
          <ul class="prompts">
            <li>Welche neuen Projekte gibt es diese Woche in meinem Gebiet?</li>
            <li>Welche davon passen zu meinen offenen Angeboten im CRM?</li>
            <li>Zeig mir alle Projekte in Phase 2 in Hessen.</li>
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
            <li>${icon('check', 15)}Ihre aktuelle und frühere Ausgaben</li>
            <li>${icon('check', 15)}Alle Projekte in Ihrem Lizenzgebiet</li>
            <li>${icon('check', 15)}Verlauf und Quellen je Projekt</li>
          </ul>
          <p class="hint">Der Konnektor liest nur. Er ändert nichts und sendet nichts.</p>
        </div>
      </div>
    </div>`;
  return layout(ctx, { title: 'Konnektor', active: '/konnektor', body });
}

// ---------------------------------------------------------------------------
// Konto (Passwort)

export function passwordCard(ctx, { action, error = '' }) {
  return html`
    <form method="post" action="${action}" class="card pad narrow">
      ${csrfField(ctx.csrf)}
      <h3>Passwort ändern</h3>
      ${errorBox(error)}
      <label class="field"><span>Aktuelles Passwort</span><input type="password" name="current" autocomplete="current-password" required></label>
      <label class="field"><span>Neues Passwort</span><input type="password" name="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" required>
        <small>Mindestens ${MIN_PASSWORD} Zeichen.</small></label>
      <label class="field"><span>Neues Passwort wiederholen</span><input type="password" name="password2" autocomplete="new-password" minlength="${MIN_PASSWORD}" required></label>
      <div class="formfoot"><button class="btn">Passwort ändern</button></div>
    </form>`;
}
