// Seiten der Redaktion: Übersicht, Eingang mit Prüfung, Archiv, Ausgaben, Postausgang, Kunden, Leser, Konto.

import {
  CHECKLIST, COUNTRIES, EVENT_KINDS, NEXT_STEP_DEFAULT, PHASES, PROJECT_TYPES, REGIONS, SEGMENTS, describeAreas,
  describeSize, editionLabel, fmtDate, fmtDateTime, fmtInput, fmtInt, fmtSize, regionName,
} from './core.js';
import { areaPicker, csrfField, errorBox, html, icon, layout, pageHead, phaseMark, phasePill, raw } from './ui.js';
import { passwordCard, placeOf } from './views.js';

const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;
const opt = (value, label, current) => html`<option value="${value}" ${String(current ?? '') === String(value) ? raw('selected') : ''}>${label}</option>`;

function regionSelect(name, current) {
  return html`
    <select name="${name}" required>
      <option value="">Bitte wählen</option>
      ${Object.entries(REGIONS).map(([cc, regions]) => html`
        <optgroup label="${COUNTRIES[cc]}">${Object.entries(regions).map(([code, label]) => opt(code, label, current))}</optgroup>`)}
    </select>`;
}

function kindSelect(current) {
  return html`
    <select name="kind" required data-kind>
      <option value="">Bitte wählen</option>
      ${[1, 2, 3, 4].map((n) => html`
        <optgroup label="Phase ${n} · ${PHASES[n].name}">
          ${Object.entries(EVENT_KINDS).filter(([, k]) => k.phase === n).map(([key, k]) => opt(key, k.label, current))}
        </optgroup>`)}
    </select>`;
}

const head = (title, lead, side = '') => pageHead({ title, sub: lead, side });

const statusTag = (status) => ({
  entwurf: html`<span class="tag upd">Entwurf</span>`,
  freigegeben: html`<span class="tag ok">Freigegeben</span>`,
  verworfen: html`<span class="tag off">Verworfen</span>`,
}[status] || '');

// ---------------------------------------------------------------------------
// Übersicht

export function dashboardPage(ctx, { stats, editions, customers, mailReady }) {
  const next = stats.drafts
    ? ['Im Eingang warten Meldungen auf Ihre Prüfung.', '/redaktion/eingang', 'Eingang prüfen', 'inbox']
    : stats.waiting
      ? ['Freigegebene Meldungen warten auf die nächste Ausgabe.', '/redaktion/ausgaben', 'Ausgabe abschließen', 'news']
      : ['Der Eingang ist leer. Nehmen Sie eine neue Meldung auf.', '/redaktion/meldung/neu', 'Meldung aufnehmen', 'plus'];
  const body = html`
    ${head('Übersicht', 'Vom Eingang über die Prüfung zur Ausgabe. Nichts erscheint ohne Ihre Freigabe.')}
    <div class="card pad nextcard">
      <div><span class="chip-ic amber">${icon(next[3], 15)}</span><div><b>Nächster Schritt</b><p>${next[0]}</p></div></div>
      <a class="btn primary" href="${next[1]}">${next[2]}</a>
    </div>
    <div class="flow4">
      <a class="tile" href="/redaktion/eingang"><span class="chip-ic${stats.drafts ? ' amber' : ''}">${icon('inbox', 15)}</span><b>${stats.drafts}</b><span>im Eingang</span><small>warten auf Prüfung</small></a>
      <span class="flow-arrow">${icon('chevron', 18)}</span>
      <a class="tile" href="/redaktion/ausgaben"><span class="chip-ic${stats.waiting ? ' green' : ''}">${icon('shield', 15)}</span><b>${stats.waiting}</b><span>freigegeben</span><small>für die nächste Ausgabe</small></a>
      <span class="flow-arrow">${icon('chevron', 18)}</span>
      <a class="tile" href="/redaktion/projekte"><span class="chip-ic">${icon('archive', 15)}</span><b>${stats.projects}</b><span>${stats.projects === 1 ? 'Projekt' : 'Projekte'}</span><small>im veröffentlichten Archiv</small></a>
      <span class="flow-arrow">${icon('chevron', 18)}</span>
      <a class="tile" href="/redaktion/kunden"><span class="chip-ic">${icon('users', 15)}</span><b>${stats.customers}</b><span>${stats.customers === 1 ? 'Kunde' : 'Kunden'}</span><small>aktiv</small></a>
    </div>
    ${mailReady ? '' : html`
    <div class="flash warn">${icon('alert', 18)}<span>Der Mail-Versand ist noch nicht angeschlossen. Ausgaben erscheinen in der App und im Konnektor. Die Mails bleiben im Postausgang.</span></div>`}
    <div class="cols even">
      <div class="card pad">
        <h3>Letzte Ausgaben</h3>
        ${editions.length ? html`
        <ul class="plainlist">
          ${editions.map((e) => html`<li><a href="/redaktion/ausgaben/${e.id}"><span><b>${editionLabel(e)}</b><small>${plural(e.events, 'Meldung', 'Meldungen')} · ${plural(e.mails, 'Mail', 'Mails')}, davon ${e.sent} versendet</small></span>${icon('chevron', 15)}</a></li>`)}
        </ul>` : html`<p class="muted">Noch keine Ausgabe.</p>`}
      </div>
      <div class="card pad">
        <h3>Nutzung durch Kunden</h3>
        ${customers.length ? html`
        <ul class="plainlist">
          ${customers.map((c) => html`<li><a href="/redaktion/kunden/${c.id}"><span><b>${c.name}</b><small>${c.setup_done ? 'eingerichtet' : 'noch nicht eingerichtet'} · Konnektor: ${c.mcp_last_used ? `${fmtInt(c.mcp_calls)} Abfragen, zuletzt ${fmtDateTime(c.mcp_last_used)}` : 'nicht genutzt'}</small></span>${icon('chevron', 15)}</a></li>`)}
        </ul>` : html`<p class="muted">Noch kein Kunde.</p>`}
      </div>
    </div>`;
  return layout(ctx, { title: 'Redaktion', active: '/redaktion', body });
}

// ---------------------------------------------------------------------------
// Eingang und Prüfung

export function inboxPage(ctx, { drafts, waiting }) {
  const body = html`
    ${head('Meldungen prüfen', 'Hier landen Entwürfe vom Leser und von Hand. Sie prüfen jede Meldung an der Quelle und geben sie frei.')}
    <div class="listhead"><b>${plural(drafts.length, 'Entwurf', 'Entwürfe')}</b></div>
    ${drafts.length ? html`
    <div class="card table t-inbox">
      <div class="tr th"><span>Meldung</span><span>Ereignis</span><span>Quelle</span><span>Herkunft</span></div>
      ${drafts.map((d) => html`
        <a class="tr" href="/redaktion/meldung/${d.id}">
          <span class="c-main"><b>${d.draft.title || 'Ohne Titel'}</b><small>${d.draft.company || 'Firma fehlt'} · ${regionName(d.draft.region) || 'Region fehlt'}</small></span>
          <span data-l="Ereignis">${EVENT_KINDS[d.kind]?.label || d.kind}<small>${fmtDate(d.event_date)}</small></span>
          <span data-l="Quelle">${d.source_name || 'fehlt'}</span>
          <span data-l="Herkunft"><span class="tag ${d.origin === 'leser' ? 'new' : 'upd'}">${d.origin === 'leser' ? 'Leser' : 'von Hand'}</span></span>
        </a>`)}
    </div>` : html`
    <div class="card empty">
      ${icon('check', 28)}
      <h2>Der Eingang ist leer.</h2>
      <p class="muted">Alle Meldungen sind geprüft. ${waiting.length ? 'Als Nächstes schließen Sie die Ausgabe ab.' : 'Nehmen Sie eine neue Meldung auf.'}</p>
      <p class="empty-act">${waiting.length
    ? html`<a class="btn primary" href="/redaktion/ausgaben">Zur Ausgabe</a><a class="btn" href="/redaktion/meldung/neu">Meldung aufnehmen</a>`
    : html`<a class="btn primary" href="/redaktion/meldung/neu">Meldung aufnehmen</a>`}</p>
    </div>`}
    <div class="listhead"><b>${plural(waiting.length, 'freigegebene Meldung', 'freigegebene Meldungen')} für die nächste Ausgabe</b>
      ${waiting.length ? html`<a href="/redaktion/ausgaben">Zur Ausgabe</a>` : ''}</div>
    ${waiting.length ? html`
    <div class="card table t-inbox">
      ${waiting.map((w) => html`
        <a class="tr" href="/redaktion/meldung/${w.id}">
          <span class="c-main"><b>${w.p_title}</b><small>${w.p_company} · ${regionName(w.p_region)}</small></span>
          <span data-l="Ereignis">${EVENT_KINDS[w.kind]?.label || w.kind}<small>${fmtDate(w.event_date)}</small></span>
          <span data-l="Quelle">${w.source_name}</span>
          <span>${statusTag('freigegeben')}</span>
        </a>`)}
    </div>` : ''}`;
  return layout(ctx, {
    title: 'Eingang',
    active: '/redaktion/eingang',
    body,
    actions: html`<a class="btn primary" href="/redaktion/meldung/neu" title="Meldung aufnehmen">${icon('plus', 16)}<span>Meldung aufnehmen</span></a>`,
  });
}

export function reviewPage(ctx, { ev, f, similar, attached, error = '' }) {
  const isNew = !ev;
  const locked = Boolean(ev?.edition_id);
  const chosen = String(f.project ?? 'neu');
  const body = html`
    ${head(isNew ? 'Meldung aufnehmen' : 'Meldung prüfen',
    locked ? 'Diese Meldung ist veröffentlicht und lässt sich nicht mehr ändern.' : 'Öffnen Sie die Quelle. Gleichen Sie jede Angabe ab. Dann geben Sie frei.',
    ev ? statusTag(ev.status) : '')}
    ${errorBox(error)}
    <form method="post" action="${isNew ? '/redaktion/meldung' : `/redaktion/meldung/${ev.id}`}" class="review" data-review>
      ${csrfField(ctx.csrf)}
      <fieldset ${locked ? raw('disabled') : ''}>
      <div class="cols even">
        <div>
          <div class="card pad">
            <h3>${icon('file', 17)}Quelle und Ereignis</h3>
            <div class="row2">
              <label class="field"><span>Was ist passiert?</span>${kindSelect(f.kind)}</label>
              <label class="field"><span>Datum der Quelle</span><input type="date" name="event_date" value="${f.event_date}" required></label>
            </div>
            <label class="field"><span>Meldung in ein bis zwei Sätzen</span>
              <textarea name="text" rows="3" maxlength="600" required>${f.text}</textarea></label>
            <label class="field"><span>Quelle</span>
              <input type="text" name="source_name" value="${f.source_name}" maxlength="160" placeholder="z. B. Amtsblatt der Stadt …" required></label>
            <div class="row2">
              <label class="field"><span>Link zur Quelle</span><input type="url" name="source_url" value="${f.source_url}" maxlength="500" placeholder="https://"></label>
              <label class="field"><span>Aktenzeichen</span><input type="text" name="source_ref" value="${f.source_ref}" maxlength="80"></label>
            </div>
            ${f.source_url ? html`<a class="btn" href="${f.source_url}" target="_blank" rel="noopener noreferrer">${icon('external', 15)}Quelle öffnen</a>` : ''}
          </div>
          <div class="card pad checkcard">
            <h3>${icon('shield', 17)}Prüfung</h3>
            <p class="muted">Ohne alle vier Haken geht keine Meldung raus.</p>
            ${CHECKLIST.map(([key, label]) => html`
              <label class="check"><input type="checkbox" name="check_${key}" value="1" ${f.checks?.includes(key) ? raw('checked') : ''}><span>${label}</span></label>`)}
          </div>
        </div>
        <div>
          <div class="card pad">
            <h3>${icon('archive', 17)}Projekt</h3>
            <div class="choice">
              ${ev?.status === 'freigegeben' && attached ? '' : html`
              <label class="check"><input type="radio" name="project" value="neu" ${chosen === 'neu' ? raw('checked') : ''} data-project-choice><span>Neues Projekt anlegen</span></label>`}
              ${attached && !similar.some((p) => p.id === attached.id) ? html`
              <label class="check"><input type="radio" name="project" value="${attached.id}" ${chosen === String(attached.id) ? raw('checked') : ''} data-project-choice>
                <span>Gehört zu <b>Nr. ${attached.id} · ${attached.title}</b> <small>${attached.company}, ${regionName(attached.region)}</small></span></label>` : ''}
              ${similar.map((p) => html`
              <label class="check found"><input type="radio" name="project" value="${p.id}" ${chosen === String(p.id) ? raw('checked') : ''} data-project-choice>
                <span>Gehört zu <b>Nr. ${p.id} · ${p.title}</b> <small>${p.company}, ${regionName(p.region)} · im Archiv gefunden</small></span></label>`)}
            </div>
            ${similar.length ? html`<p class="hint">${icon('info', 14)} Das Archiv kennt diese Firma schon. Prüfen Sie, ob es dasselbe Vorhaben ist.</p>` : ''}
            <div data-new-project>
              <label class="field"><span>Firma</span><input type="text" name="company" value="${f.company}" maxlength="160" required></label>
              <label class="field"><span>Titel des Projekts</span><input type="text" name="title" value="${f.title}" maxlength="140" placeholder="z. B. Logistikzentrum, 32.000 m²" required></label>
              <div class="row2">
                <label class="field"><span>Art</span><select name="type" required>${Object.entries(PROJECT_TYPES).map(([k, l]) => opt(k, l, f.type))}</select></label>
                <label class="field"><span>Branche</span><input type="text" name="sector" value="${f.sector}" maxlength="80"></label>
              </div>
              <div class="row2">
                <label class="field"><span>Region</span>${regionSelect('region', f.region)}</label>
                <label class="field"><span>Ort</span><input type="text" name="place" value="${f.place}" maxlength="80" placeholder="z. B. Raum Kassel"></label>
              </div>
              <div class="row2">
                <label class="field"><span>Fläche</span><div class="unit"><input type="text" inputmode="numeric" name="area_m2" value="${fmtInput(f.area_m2)}"><i>m²</i></div></label>
                <label class="field"><span>Investition</span><div class="unit"><input type="text" inputmode="numeric" name="invest_eur" value="${fmtInput(f.invest_eur)}"><i>€</i></div></label>
              </div>
              <label class="field"><span>Worum es geht</span><textarea name="summary" rows="3" maxlength="700">${f.summary}</textarea></label>
              <label class="field"><span>Nächster Schritt für den Vertrieb</span>
                <textarea name="next_step" rows="2" maxlength="300" placeholder="Leer lassen für den Standard der Phase" data-next-step>${f.next_step}</textarea>
                <small data-next-default>${f.kind ? `Standard: ${NEXT_STEP_DEFAULT[EVENT_KINDS[f.kind]?.phase] || ''}` : ''}</small></label>
            </div>
            <p class="hint" data-existing-note hidden>Die Stammdaten des Projekts bleiben. Sie ändern sie im Archiv.</p>
          </div>
        </div>
      </div>
      </fieldset>
      ${locked ? '' : html`
      <div class="actionbar">
        <button class="btn primary" name="action" value="freigeben">${icon('check', 16)}Freigeben</button>
        ${!ev || ev.status === 'entwurf' ? html`<button class="btn" name="action" value="speichern" formnovalidate>Entwurf speichern</button>` : ''}
        ${ev && ev.status !== 'entwurf' ? html`<button class="btn" name="action" value="zurueck" formnovalidate>Zurück in den Eingang</button>` : ''}
        ${ev && ev.status !== 'verworfen' ? html`<button class="btn danger" name="action" value="verwerfen" formnovalidate data-confirm-btn="Diese Meldung verwerfen?">Verwerfen</button>` : ''}
      </div>`}
    </form>
    <script type="application/json" data-next-steps>${raw(JSON.stringify({
    kinds: Object.fromEntries(Object.entries(EVENT_KINDS).map(([k, v]) => [k, v.phase])), steps: NEXT_STEP_DEFAULT,
  }).replace(/</g, '\\u003c'))}</script>`;
  return layout(ctx, {
    title: 'Prüfung', active: '/redaktion/eingang', body, crumbs: [['Eingang', '/redaktion/eingang'], isNew ? 'Neue Meldung' : `Meldung ${ev.id}`],
  });
}

// ---------------------------------------------------------------------------
// Archiv der Redaktion

export function adminProjectsPage(ctx, { projects, q }) {
  const body = html`
    ${head(html`Alle Projekte <span class="count">${fmtInt(projects.length)}</span>`, 'Das ist Ihr Bestand. Veröffentlicht ist, was in einer Ausgabe stand.')}
    <div class="card table">
      <form method="get" action="/redaktion/projekte" class="filters">
        <label class="field grow"><span>Suche</span>
          <div class="searchbox">${icon('search', 16)}<input type="search" name="q" value="${q}" placeholder="Firma, Titel oder Ort"></div></label>
        <button class="btn primary">Suchen</button>
        ${q ? html`<a class="btn" href="/redaktion/projekte">Zurücksetzen</a>` : ''}
      </form>
      ${projects.length ? html`
      <div class="tr th"><span>Projekt</span><span class="c-ort">Ort</span><span>Größe</span><span>Stand</span><span>Phase</span></div>
      ${projects.map((p) => html`
        <a class="tr" href="/redaktion/projekte/${p.id}">
          <span class="c-main"><b>Nr. ${p.id} · ${p.title}</b><small>${p.company} · ${PROJECT_TYPES[p.type] || p.type}<span class="c-place"> · ${placeOf(p)}</span></small></span>
          <span class="c-ort" data-l="Ort">${placeOf(p)}</span>
          <span data-l="Größe">${fmtSize(p) || 'nicht bekannt'}</span>
          <span data-l="Stand">${p.first_edition_id ? html`<span class="tag ok">veröffentlicht</span>` : html`<span class="tag upd">wartet auf Ausgabe</span>`}</span>
          <span>${phaseMark(p.phase)}</span>
        </a>`)}` : html`
      <div class="empty">
        ${icon('archive', 28)}
        <h2>${q ? 'Kein Projekt passt zu dieser Suche.' : 'Noch kein Projekt.'}</h2>
        <p class="muted">${q ? 'Prüfen Sie die Schreibweise oder suchen Sie nach dem Ort.' : 'Ein Projekt entsteht, sobald Sie die erste Meldung freigeben.'}</p>
        <p class="empty-act">${q
    ? html`<a class="btn primary" href="/redaktion/projekte">Suche zurücksetzen</a>`
    : html`<a class="btn primary" href="/redaktion/meldung/neu">Meldung aufnehmen</a>`}</p>
      </div>`}
    </div>`;
  return layout(ctx, { title: 'Archiv', active: '/redaktion/projekte', body });
}

export function adminProjectPage(ctx, { project: p, events, f, error = '' }) {
  const v = f || p;
  const body = html`
    ${pageHead({ over: `Projekt Nr. ${p.id}`, title: p.title, sub: `${p.company} · ${regionName(p.region)}`, side: phasePill(p.phase) })}
    ${errorBox(error)}
    <div class="cols even">
      <form method="post" action="/redaktion/projekte/${p.id}" class="card pad">
        ${csrfField(ctx.csrf)}
        <h3>Stammdaten</h3>
        <label class="field"><span>Firma</span><input type="text" name="company" value="${v.company}" maxlength="160" required></label>
        <label class="field"><span>Titel</span><input type="text" name="title" value="${v.title}" maxlength="140" required></label>
        <div class="row2">
          <label class="field"><span>Art</span><select name="type">${Object.entries(PROJECT_TYPES).map(([k, l]) => opt(k, l, v.type))}</select></label>
          <label class="field"><span>Branche</span><input type="text" name="sector" value="${v.sector}" maxlength="80"></label>
        </div>
        <div class="row2">
          <label class="field"><span>Region</span>${regionSelect('region', v.region)}</label>
          <label class="field"><span>Ort</span><input type="text" name="place" value="${v.place}" maxlength="80"></label>
        </div>
        <div class="row2">
          <label class="field"><span>Fläche</span><div class="unit"><input type="text" inputmode="numeric" name="area_m2" value="${fmtInput(v.area_m2)}"><i>m²</i></div></label>
          <label class="field"><span>Investition</span><div class="unit"><input type="text" inputmode="numeric" name="invest_eur" value="${fmtInput(v.invest_eur)}"><i>€</i></div></label>
        </div>
        <label class="field"><span>Worum es geht</span><textarea name="summary" rows="3" maxlength="700">${v.summary}</textarea></label>
        <label class="field"><span>Nächster Schritt für den Vertrieb</span><textarea name="next_step" rows="2" maxlength="300">${v.next_step}</textarea></label>
        <div class="formfoot"><button class="btn primary">Speichern</button></div>
      </form>
      <div class="card pad">
        <div class="cardhead"><h3>Meldungen</h3><a class="btn" href="/redaktion/meldung/neu?projekt=${p.id}">${icon('plus', 15)}Neue Meldung</a></div>
        <ol class="timeline">
          ${events.map((ev) => html`
            <li>
              <span class="tl-dot p${ev.phase}"></span>
              <div class="tl-b">
                <div class="tl-h"><b><a href="/redaktion/meldung/${ev.id}">${EVENT_KINDS[ev.kind]?.label || ev.kind}</a></b><time>${fmtDate(ev.event_date)}</time></div>
                ${ev.text ? html`<p>${ev.text}</p>` : ''}
                <p class="tl-s">${statusTag(ev.status)}<span>${ev.ed_date ? `Ausgabe KW ${ev.ed_week} · ${fmtDate(ev.ed_date)}` : ev.status === 'freigegeben' ? 'wartet auf die nächste Ausgabe' : 'nicht veröffentlicht'} · ${ev.source_name}</span></p>
              </div>
            </li>`)}
        </ol>
      </div>
    </div>`;
  return layout(ctx, { title: p.title, active: '/redaktion/projekte', body, crumbs: [['Archiv', '/redaktion/projekte'], `Nr. ${p.id} · ${p.title}`] });
}

// ---------------------------------------------------------------------------
// Ausgaben und Postausgang

export function editionsPage(ctx, { editions, waiting, today }) {
  const body = html`
    ${head('Ausgaben', 'Eine Ausgabe macht freigegebene Meldungen für Kunden sichtbar und legt die Mails in den Postausgang.')}
    <div class="card pad nextcard">
      <div><span class="chip-ic amber">${icon('news', 15)}</span><div>
        <b>Nächste Ausgabe</b>
        <p>${waiting.length ? html`${plural(waiting.length, 'freigegebene Meldung wartet', 'freigegebene Meldungen warten')}.` : 'Noch keine freigegebene Meldung.'}</p>
        ${waiting.length ? html`<ul class="minilist">${waiting.slice(0, 6).map((w) => html`<li>${w.p_company}: ${EVENT_KINDS[w.kind]?.label || w.kind}</li>`)}${waiting.length > 6 ? html`<li>und ${waiting.length - 6} weitere</li>` : ''}</ul>` : ''}
      </div></div>
      <form method="post" action="/redaktion/ausgaben" data-confirm="Ausgabe jetzt abschließen? Danach sehen Kunden die Meldungen.">
        ${csrfField(ctx.csrf)}
        <label class="field compact"><span>Datum der Ausgabe</span><input type="date" name="date" value="${today}" required></label>
        <button class="btn primary" ${waiting.length ? '' : raw('disabled')}>${icon('check', 16)}Ausgabe abschließen</button>
      </form>
    </div>
    <div class="listhead"><b>${plural(editions.length, 'Ausgabe', 'Ausgaben')}</b></div>
    ${editions.length ? html`
    <div class="card table t-ed">
      <div class="tr th"><span>Ausgabe</span><span>Meldungen</span><span>Mails</span><span>Versendet</span></div>
      ${editions.map((e) => html`
        <a class="tr" href="/redaktion/ausgaben/${e.id}">
          <span class="c-main"><b>${editionLabel(e)}</b><small>abgeschlossen ${fmtDateTime(e.closed_at)}</small></span>
          <span data-l="Meldungen">${e.events}</span><span data-l="Mails">${e.mails}</span><span data-l="Versendet">${e.sent}</span>
        </a>`)}
    </div>` : html`
    <div class="card empty">
      ${icon('news', 28)}
      <h2>Noch keine Ausgabe.</h2>
      <p class="muted">Geben Sie im Eingang Meldungen frei. Dann schließen Sie hier die erste Ausgabe ab.</p>
      <p class="empty-act"><a class="btn primary" href="/redaktion/eingang">Zum Eingang</a></p>
    </div>`}`;
  return layout(ctx, { title: 'Ausgaben', active: '/redaktion/ausgaben', body });
}

export function adminEditionPage(ctx, { edition, events, outbox, mailReady }) {
  const open = outbox.filter((o) => !o.sent_at).length;
  const body = html`
    ${head(`Ausgabe ${editionLabel(edition)}`, `${plural(events.length, 'Meldung', 'Meldungen')} · abgeschlossen ${fmtDateTime(edition.closed_at)}`)}
    <div class="card pad">
      <div class="cardhead">
        <h3>${icon('mail', 17)}Postausgang <span class="count">${outbox.length}</span></h3>
        <form method="post" action="/redaktion/ausgaben/${edition.id}/versenden" data-confirm="${plural(open, 'Mail', 'Mails')} jetzt versenden?">
          ${csrfField(ctx.csrf)}
          <button class="btn primary" ${mailReady && open ? '' : raw('disabled')}>${icon('send', 16)}${open ? `${plural(open, 'Mail', 'Mails')} versenden` : 'Alles versendet'}</button>
        </form>
      </div>
      ${mailReady ? '' : html`<p class="hint">${icon('info', 14)} Der Versand ist noch nicht angeschlossen. Es fehlen die Angaben SMTP_URL und MAIL_FROM. Die Vorschau funktioniert schon.</p>`}
      ${outbox.length ? html`
      <div class="table t-out">
        <div class="tr th"><span>Kunde</span><span>Projekte</span><span>Status</span><span></span></div>
        ${outbox.map((o) => html`
          <a class="tr" href="/redaktion/post/${o.id}">
            <span class="c-main"><b>${o.customer_name}</b><small>${o.recipients}</small></span>
            <span data-l="Projekte">${o.items}</span>
            <span data-l="Status">${o.sent_at ? html`<span class="tag ok">versendet ${fmtDateTime(o.sent_at)}</span>` : o.error ? html`<span class="tag off" title="${o.error}">Fehler</span>` : html`<span class="tag upd">wartet</span>`}</span>
            <span class="more">Vorschau${icon('chevron', 15)}</span>
          </a>`)}
      </div>` : html`<p class="muted">Keine Mail. Es gibt noch keinen eingerichteten Kunden mit Montags-Mail.</p>`}
    </div>
    <div class="card pad">
      <h3>Meldungen dieser Ausgabe</h3>
      <ul class="plainlist">
        ${events.map((ev) => html`<li><a href="/redaktion/projekte/${ev.project_id}"><span><b>${ev.p_title}</b><small>${ev.p_company} · ${regionName(ev.p_region)} · ${EVENT_KINDS[ev.kind]?.label || ev.kind}, ${fmtDate(ev.event_date)}</small></span>${icon('chevron', 15)}</a></li>`)}
      </ul>
    </div>`;
  return layout(ctx, { title: editionLabel(edition), active: '/redaktion/ausgaben', body, crumbs: [['Ausgaben', '/redaktion/ausgaben'], `KW ${edition.week}`] });
}

export function mailPreviewPage(ctx, { row, edition }) {
  const body = html`
    ${pageHead({
    over: 'Vorschau der Montags-Mail',
    title: row.subject,
    sub: `An ${row.recipients} · ${row.customer_name}`,
    side: row.sent_at ? html`<span class="tag ok">versendet ${fmtDateTime(row.sent_at)}</span>` : html`<span class="tag upd">noch nicht versendet</span>`,
  })}
    <div class="mailframe"><iframe src="/redaktion/post/${row.id}/html" title="Vorschau der Mail" sandbox></iframe></div>`;
  return layout(ctx, {
    title: 'Vorschau',
    active: '/redaktion/ausgaben',
    body,
    width: 'mid',
    crumbs: [['Ausgaben', '/redaktion/ausgaben'], [`KW ${edition.week}`, `/redaktion/ausgaben/${row.edition_id}`], 'Vorschau'],
  });
}

// ---------------------------------------------------------------------------
// Kunden

export function customersPage(ctx, { customers, f = {}, error = '' }) {
  const body = html`
    ${head(html`Kunden <span class="count">${fmtInt(customers.length)}</span>`, 'Sie legen den Kunden an und geben ihm den Einladungslink. Sein Radar richtet er selbst ein.')}
    ${customers.length ? html`
    <div class="card table t-cust">
      <div class="tr th"><span>Kunde</span><span>Lizenzgebiet</span><span>Filter</span><span>Status</span></div>
      ${customers.map((c) => html`
        <a class="tr" href="/redaktion/kunden/${c.id}">
          <span class="c-main"><b>${c.name}</b><small>${SEGMENTS[c.segment] || c.segment} · ${plural(c.users, 'Nutzer', 'Nutzer')}</small></span>
          <span data-l="Lizenzgebiet">${describeAreas(c.licence)}</span>
          <span data-l="Filter">${c.setup_done ? describeSize(c) : 'noch nicht eingerichtet'}</span>
          <span>${c.active ? html`<span class="tag ok">aktiv</span>` : html`<span class="tag off">abgeschaltet</span>`}</span>
        </a>`)}
    </div>` : ''}
    <form method="post" action="/redaktion/kunden" class="card pad">
      ${csrfField(ctx.csrf)}
      <h3>${icon('plus', 17)}Neuen Kunden anlegen</h3>
      ${errorBox(error)}
      <div class="row2">
        <label class="field"><span>Firma</span><input type="text" name="name" value="${f.name || ''}" maxlength="120" required></label>
        <label class="field"><span>Paket</span><select name="segment">${Object.entries(SEGMENTS).map(([k, l]) => opt(k, l, f.segment))}</select></label>
      </div>
      <div class="row2">
        <label class="field"><span>Name der Ansprechperson</span><input type="text" name="contact" value="${f.contact || ''}" maxlength="120"></label>
        <label class="field"><span>E-Mail der Ansprechperson</span><input type="email" name="email" value="${f.email || ''}" maxlength="160" required></label>
      </div>
      <div class="field"><span>Lizenzgebiet</span>
        <p class="muted">Nichts angekreuzt heißt: Deutschland, Österreich und Schweiz.</p>
        ${areaPicker({ name: 'licence', selected: f.licence || [] })}</div>
      <div class="formfoot"><button class="btn primary">Kunden anlegen</button></div>
    </form>`;
  return layout(ctx, { title: 'Kunden', active: '/redaktion/kunden', body });
}

export function customerPage(ctx, { customer: c, users, inviteUrl = '', inviteFor = '', error = '' }) {
  const body = html`
    ${head(c.name, `${SEGMENTS[c.segment] || c.segment} · angelegt ${fmtDateTime(c.created_at)}`,
    c.active ? html`<span class="tag ok">aktiv</span>` : html`<span class="tag off">abgeschaltet</span>`)}
    ${errorBox(error)}
    ${inviteUrl ? html`
    <div class="card pad keybox">
      <h3>${icon('key', 18)}Einladungslink für ${inviteFor}</h3>
      <p>Schicken Sie diesen Link an die Person. Er gilt 14 Tage und nur einmal. Wir zeigen ihn nur jetzt.</p>
      <div class="copyrow"><input type="text" readonly value="${inviteUrl}" data-copy-source aria-label="Einladungslink">
        <button type="button" class="btn primary" data-copy>${icon('copy', 16)}<span>Kopieren</span></button></div>
    </div>` : ''}
    <div class="cols even">
      <div>
        <div class="card pad">
          <h3>Nutzer</h3>
          <ul class="userlist">
            ${users.map((u) => html`
              <li>
                <span><b>${u.name || u.email}</b><small>${u.email} · ${u.password_hash ? `letzte Anmeldung ${u.last_login ? fmtDateTime(u.last_login) : 'noch nie'}` : 'Einladung offen'}</small></span>
                <form method="post" action="/redaktion/kunden/${c.id}/einladung">${csrfField(ctx.csrf)}<input type="hidden" name="user" value="${u.id}">
                  <button class="btn small">${u.password_hash ? 'Passwort-Link' : 'Neuer Link'}</button></form>
              </li>`)}
          </ul>
          <form method="post" action="/redaktion/kunden/${c.id}/nutzer" class="inline-add">
            ${csrfField(ctx.csrf)}
            <input type="text" name="contact" placeholder="Name" maxlength="120">
            <input type="email" name="email" placeholder="E-Mail" maxlength="160" required>
            <button class="btn">${icon('plus', 15)}Nutzer</button>
          </form>
        </div>
        <div class="card pad">
          <h3>Sein Radar</h3>
          ${c.setup_done ? html`
          <dl class="kv">
            <div><dt>Verkauft</dt><dd>${c.offer}</dd></div>
            <div><dt>An</dt><dd>${c.buyers}</dd></div>
            <div><dt>Gebiet</dt><dd>${describeAreas(c.regions, 'ganzes Lizenzgebiet')}</dd></div>
            <div><dt>Größe</dt><dd>${describeSize(c)}</dd></div>
            <div><dt>Projektarten</dt><dd>${c.types.length ? c.types.map((t) => PROJECT_TYPES[t] || t).join(', ') : 'alle'}</dd></div>
            <div><dt>Montags-Mail</dt><dd>${c.mail_enabled ? 'ja' : 'abbestellt'}</dd></div>
            <div><dt>Konnektor</dt><dd>${c.mcp_token_hash ? `aktiv, ${fmtInt(c.mcp_calls)} Abfragen` : 'nicht eingerichtet'}</dd></div>
          </dl>` : html`<p class="muted">Der Kunde hat sein Radar noch nicht eingerichtet.</p>`}
        </div>
      </div>
      <div>
        <form method="post" action="/redaktion/kunden/${c.id}" class="card pad">
          ${csrfField(ctx.csrf)}
          <h3>Vertrag</h3>
          <label class="field"><span>Firma</span><input type="text" name="name" value="${c.name}" maxlength="120" required></label>
          <div class="field"><span>Lizenzgebiet</span>
            <p class="muted">Nichts angekreuzt heißt: Deutschland, Österreich und Schweiz.</p>
            ${areaPicker({ name: 'licence', selected: c.licence })}</div>
          <label class="check"><input type="checkbox" name="active" value="1" ${c.active ? raw('checked') : ''}><span>Zugang aktiv</span></label>
          <div class="formfoot"><button class="btn primary">Speichern</button></div>
        </form>
      </div>
    </div>`;
  return layout(ctx, { title: c.name, active: '/redaktion/kunden', body, crumbs: [['Kunden', '/redaktion/kunden'], c.name] });
}

// ---------------------------------------------------------------------------
// Leser: die Tür für automatisch gelesene Meldungen

export function readerPage(ctx, { hint, created, newKey = '', baseUrl }) {
  const example = {
    meldungen: [{
      firma: 'Muster Logistik GmbH', titel: 'Logistikzentrum, 32.000 m²', typ: 'lager', branche: 'Lebensmittel-Großhandel',
      region: 'DE-HE', ort: 'Raum Kassel', flaeche_m2: 32000, investition_eur: 45000000,
      zusammenfassung: 'Neubau eines Logistikzentrums mit Kühlbereich.',
      ereignis: {
        art: 'baugenehmigung', datum: '2026-12-16', text: 'Die Baugenehmigung ist erteilt.',
        quelle_name: 'Amtsblatt Musterstadt', quelle_url: 'https://example.org/amtsblatt/2026/51', aktenzeichen: 'M-2026-0412',
      },
    }],
  };
  const body = html`
    ${head('Der Leser', 'Der Leser ist ein Programm. Es liest jede Woche feste Quellen und legt Entwürfe in Ihren Eingang. Veröffentlichen kann es nichts.')}
    ${newKey ? html`
    <div class="card pad keybox">
      <h3>${icon('key', 18)}Neuer Schlüssel für den Leser</h3>
      <p>Kopieren Sie den Schlüssel <b>jetzt</b>. Wir zeigen ihn nur dieses eine Mal.</p>
      <div class="copyrow"><input type="text" readonly value="${newKey}" data-copy-source aria-label="Schlüssel">
        <button type="button" class="btn primary" data-copy>${icon('copy', 16)}<span>Kopieren</span></button></div>
    </div>` : ''}
    <div class="cols even">
      <div>
        <div class="card pad">
          <h3>Status</h3>
          <dl class="kv">
            <div><dt>Schlüssel</dt><dd>${hint ? html`<span class="state on">${icon('check', 14)}aktiv</span> endet auf <code>${hint}</code>` : html`<span class="state off">keiner</span>`}</dd></div>
            ${created ? html`<div><dt>Erzeugt am</dt><dd>${fmtDateTime(created)}</dd></div>` : ''}
            <div><dt>Adresse</dt><dd><code>${baseUrl}/api/meldungen</code></dd></div>
          </dl>
          <form method="post" action="/redaktion/leser/schluessel" class="formfoot" ${hint ? raw('data-confirm="Neuen Schlüssel erzeugen? Der alte gilt dann nicht mehr."') : ''}>
            ${csrfField(ctx.csrf)}<button class="btn primary">${icon('key', 16)}${hint ? 'Neuen Schlüssel erzeugen' : 'Schlüssel erzeugen'}</button>
          </form>
        </div>
        <div class="card pad tint">
          <h3>Drei feste Regeln</h3>
          <ul class="ticks">
            <li>${icon('check', 15)}Jeder Entwurf landet im Eingang. Nie direkt beim Kunden.</li>
            <li>${icon('check', 15)}Das Archiv merkt sich jede Meldung. Dieselbe Quelle kommt nicht zweimal.</li>
            <li>${icon('check', 15)}Kennt das Archiv die Firma schon, schlägt es das bestehende Projekt vor.</li>
          </ul>
        </div>
      </div>
      <div>
        <div class="card pad">
          <h3>So schickt der Leser eine Meldung</h3>
          <p class="muted">Ein Aufruf mit dem Schlüssel als „Bearer“. Bis zu 200 Meldungen je Aufruf.</p>
          <pre class="code">POST ${baseUrl}/api/meldungen
Authorization: Bearer IHR_SCHLÜSSEL
Content-Type: application/json

${JSON.stringify(example, null, 2)}</pre>
          <details class="ref">
            <summary>Erlaubte Werte</summary>
            <p><b>typ:</b> ${Object.entries(PROJECT_TYPES).map(([k, l]) => `${k} (${l})`).join(', ')}</p>
            <p><b>ereignis.art:</b> ${Object.entries(EVENT_KINDS).map(([k, v]) => `${k} (${v.label})`).join(', ')}</p>
            <p><b>region:</b> Kürzel wie DE-HE, AT-9, CH-ZH</p>
          </details>
        </div>
      </div>
    </div>`;
  return layout(ctx, { title: 'Leser', active: '/redaktion/leser', body });
}

// ---------------------------------------------------------------------------
// Konto der Redaktion und Team

export function adminAccountPage(ctx, { admins, inviteUrl = '', inviteFor = '', error = '', pwError = '' }) {
  const body = html`
    ${head('Konto und Team', 'Wer zur Redaktion gehört, darf prüfen und freigeben.')}
    ${inviteUrl ? html`
    <div class="card pad keybox">
      <h3>${icon('key', 18)}Einladungslink für ${inviteFor}</h3>
      <p>Der Link gilt 14 Tage und nur einmal. Wir zeigen ihn nur jetzt.</p>
      <div class="copyrow"><input type="text" readonly value="${inviteUrl}" data-copy-source aria-label="Einladungslink">
        <button type="button" class="btn primary" data-copy>${icon('copy', 16)}<span>Kopieren</span></button></div>
    </div>` : ''}
    <div class="cols even">
      <div class="card pad">
        <h3>Redaktion</h3>
        ${errorBox(error)}
        <ul class="userlist">
          ${admins.map((u) => html`<li><span><b>${u.name || u.email}</b><small>${u.email} · ${u.password_hash ? `letzte Anmeldung ${u.last_login ? fmtDateTime(u.last_login) : 'noch nie'}` : 'Einladung offen'}</small></span></li>`)}
        </ul>
        <form method="post" action="/redaktion/konto/team" class="inline-add">
          ${csrfField(ctx.csrf)}
          <input type="text" name="contact" placeholder="Name" maxlength="120">
          <input type="email" name="email" placeholder="E-Mail" maxlength="160" required>
          <button class="btn">${icon('plus', 15)}Einladen</button>
        </form>
      </div>
      ${passwordCard(ctx, { action: '/redaktion/konto/passwort', error: pwError })}
    </div>`;
  return layout(ctx, { title: 'Konto', active: '/redaktion/konto', body, crumbs: ['Konto und Team'] });
}
