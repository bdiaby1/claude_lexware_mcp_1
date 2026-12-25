// Bausteine der Oberfläche: sicheres HTML, Symbole, Seitenrahmen.
// Jede eingesetzte Variable wird automatisch maskiert. Nur raw() und html`` gelten als fertiges HTML.

import { BEST_WINDOW, COUNTRIES, PHASES, REGIONS } from './core.js';

export class Raw {
  constructor(s) {
    this.s = s;
  }

  toString() {
    return this.s;
  }
}

export const raw = (s) => new Raw(String(s ?? ''));

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ESC[c]);

function render(v) {
  if (v == null || v === false || v === true) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  return esc(v);
}

export function html(strings, ...values) {
  let out = '';
  strings.forEach((s, i) => {
    out += s;
    if (i < values.length) out += render(values[i]);
  });
  return new Raw(out);
}

// ---------------------------------------------------------------------------
// Symbole (Linien-Icons)

const ICONS = {
  news: '<path d="M4 4h13v16H6a2 2 0 0 1-2-2V4z"/><path d="M17 8h3v10a2 2 0 0 1-2 2M8 8h5M8 12h5M8 16h5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z"/>',
  plug: '<path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0V8zM12 18v4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  arrow: '<path d="M4 12h16M14 6l6 6-6 6"/>',
  back: '<path d="M20 12H4M10 6l-6 6 6 6"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  inbox: '<path d="M3 13h5l1.5 3h5L16 13h5"/><path d="M5 5h14l2 8v6H3v-6l2-8z"/>',
  send: '<path d="m22 2-7 20-4-9-9-4 20-7z"/><path d="M22 2 11 13"/>',
  archive: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  building: '<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 10h3a1 1 0 0 1 1 1v10M2 21h20M8 7h4M8 11h4M8 15h4"/>',
  pin: '<path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.800 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  ruler: '<path d="M3 17 17 3l4 4L7 21l-4-4zM7 13l2 2M10 10l2 2M13 7l2 2"/>',
  alert: '<path d="M12 3 2 20h20L12 3zM12 10v4M12 17h.01"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12 19 5"/><circle cx="12" cy="12" r="1"/>',
  settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  logout: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h10"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17.500l9 5 9-5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.500h.01"/>',
  file: '<path d="M6 3h8l4 4v14H6V3zM14 3v4h4"/>',
};

export function icon(name, size = 18) {
  return raw(
    `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`,
  );
}

// ---------------------------------------------------------------------------
// Kleine Bausteine

export function phasePill(phase) {
  const p = PHASES[phase];
  if (!p) return '';
  return html`<span class="pill phase p${phase}${BEST_WINDOW.has(phase) ? ' best' : ''}">Phase ${phase} · ${p.name}</span>`;
}

export const csrfField = (token) => html`<input type="hidden" name="_csrf" value="${token}">`;

const MESSAGES = {
  gespeichert: ['ok', 'Gespeichert.'],
  eingerichtet: ['ok', 'Ihr Radar ist eingerichtet. Hier ist die aktuelle Ausgabe.'],
  passwort: ['ok', 'Ihr Passwort ist geändert.'],
  wunschliste: ['ok', 'Die Wunschliste ist aktualisiert.'],
  geleert: ['ok', 'Die Wunschliste ist geleert.'],
  zugang_aus: ['ok', 'Der Zugang ist abgeschaltet. Der alte Schlüssel gilt nicht mehr.'],
  freigegeben: ['ok', 'Freigegeben. Die Meldung erscheint in der nächsten Ausgabe.'],
  entwurf: ['ok', 'Der Entwurf ist gespeichert.'],
  verworfen: ['ok', 'Verworfen. Das Archiv merkt sich die Meldung und nimmt sie nicht noch einmal auf.'],
  zurueck: ['ok', 'Die Meldung liegt wieder im Eingang.'],
  ausgabe: ['ok', 'Die Ausgabe ist abgeschlossen. Die Mails liegen im Postausgang.'],
  keine_meldungen: ['warn', 'Es gibt keine freigegebenen Meldungen. Eine Ausgabe braucht mindestens eine.'],
  datum: ['warn', 'Das Datum passt nicht. Es darf nicht vor der letzten Ausgabe liegen und höchstens sieben Tage in der Zukunft.'],
  versendet: ['ok', 'Die Mails sind versendet.'],
  versand_fehler: ['warn', 'Beim Versand gab es Fehler. Details stehen in der Liste.'],
  kein_versand: ['warn', 'Der Versand ist noch nicht angeschlossen. Die Mails bleiben im Postausgang.'],
  kunde: ['ok', 'Der Kunde ist angelegt.'],
  einladung: ['ok', 'Ein neuer Einladungslink ist erzeugt.'],
  email_vergeben: ['warn', 'Diese E-Mail-Adresse ist schon vergeben.'],
  eingabe: ['warn', 'Bitte prüfen Sie die Eingaben.'],
  bekannt: ['warn', 'Diese Meldung kennt das Archiv schon. Sie sehen den vorhandenen Eintrag.'],
  team: ['ok', 'Die Person ist eingeladen.'],
};

export function flash(code) {
  const m = MESSAGES[code];
  if (!m) return '';
  return html`<div class="flash ${m[0]}" role="status">${icon(m[0] === 'ok' ? 'check' : 'alert', 18)}<span>${m[1]}</span></div>`;
}

export function errorBox(text) {
  return text ? html`<div class="flash warn" role="alert">${icon('alert', 18)}<span>${text}</span></div>` : '';
}

/**
 * Auswahl von Ländern und Regionen. `allowed` begrenzt die Auswahl (Lizenzgebiet), leer heißt alles.
 * `selected` sind die angekreuzten Codes.
 */
export function areaPicker({ name, selected = [], allowed = [] }) {
  const sel = new Set(selected);
  const blocks = Object.keys(COUNTRIES).map((cc) => {
    const whole = !allowed.length || allowed.includes(cc);
    const regions = Object.entries(REGIONS[cc]).filter(([code]) => whole || allowed.includes(code));
    if (!regions.length) return '';
    const openDetails = regions.some(([code]) => sel.has(code)) || !whole;
    return html`
      <div class="area" data-area>
        ${whole ? html`
          <label class="check area-all">
            <input type="checkbox" name="${name}" value="${cc}" data-area-all ${sel.has(cc) ? raw('checked') : ''}>
            <span>Ganz ${COUNTRIES[cc]}</span>
          </label>` : html`<div class="area-title">${COUNTRIES[cc]}</div>`}
        <details ${openDetails ? raw('open') : ''}>
          <summary>${whole ? 'Einzelne Regionen wählen' : 'Regionen'}</summary>
          <div class="chipgrid">
            ${regions.map(([code, label]) => html`
              <label class="chipcheck">
                <input type="checkbox" name="${name}" value="${code}" data-area-one ${sel.has(code) ? raw('checked') : ''}>
                <span>${label}</span>
              </label>`)}
          </div>
        </details>
      </div>`;
  });
  return html`<div class="areas">${blocks}</div>`;
}

// ---------------------------------------------------------------------------
// Seitenrahmen

const NAV_KUNDE = [
  ['/ausgabe', 'Ausgabe', 'news'],
  ['/projekte', 'Projekte', 'list'],
  ['/wunschliste', 'Wunschliste', 'star'],
  ['/konnektor', 'Konnektor', 'plug'],
];

const NAV_ADMIN = [
  ['/redaktion', 'Übersicht', 'layers'],
  ['/redaktion/eingang', 'Eingang', 'inbox'],
  ['/redaktion/projekte', 'Archiv', 'archive'],
  ['/redaktion/ausgaben', 'Ausgaben', 'news'],
  ['/redaktion/kunden', 'Kunden', 'users'],
  ['/redaktion/leser', 'Leser', 'radar'],
];

function head(title, ctx) {
  return html`<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title} · Projektradar</title>
<link rel="stylesheet" href="/static/css/app.css?v=${ctx.version}">
<link rel="icon" href="/static/img/favicon.svg" type="image/svg+xml">
</head>`;
}

const demoBar = (ctx) => (ctx.demo
  ? html`<div class="demobar">${icon('info', 15)}<span>Demo-Daten. Alle Projekte, Firmen und Quellen sind erfunden.</span></div>`
  : '');

/** Rahmen für angemeldete Seiten. ctx: { user, csrf, version, demo, path, badge } */
export function layout(ctx, { title, active, body, wide = false }) {
  const admin = ctx.user?.role === 'admin';
  const nav = admin ? NAV_ADMIN : NAV_KUNDE;
  const home = admin ? '/redaktion' : '/ausgabe';
  return html`${head(title, ctx)}
<body class="${admin ? 'is-admin' : 'is-kunde'}">
${demoBar(ctx)}
<header class="top">
  <div class="top-in">
    <a class="brand" href="${home}">
      <img src="/static/img/logo.png" alt="LeadPioneer" width="127" height="40">
      <span class="brand-sep" aria-hidden="true"></span>
      <span class="brand-name">Projektradar${admin ? html`<em>Redaktion</em>` : ''}</span>
    </a>
    <nav class="nav" aria-label="Hauptmenü">
      ${nav.map(([href, label, ic]) => html`
        <a href="${href}" class="${active === href ? 'on' : ''}" ${active === href ? raw('aria-current="page"') : ''}>
          ${icon(ic, 17)}<span>${label}</span>${href === '/redaktion/eingang' && ctx.badge ? html`<b class="badge">${ctx.badge}</b>` : ''}
        </a>`)}
    </nav>
    <div class="acct">
      <a href="${admin ? '/redaktion/konto' : '/radar'}" class="acct-me ${active === '/radar' || active === '/redaktion/konto' ? 'on' : ''}" title="${ctx.user.email}">
        <span class="avatar" aria-hidden="true">${(ctx.user.name || ctx.user.email).slice(0, 1).toUpperCase()}</span>
        <span class="acct-label">${admin ? 'Konto' : 'Mein Radar'}</span>
      </a>
      <form method="post" action="/abmelden">
        ${csrfField(ctx.csrf)}
        <button class="iconbtn" title="Abmelden" aria-label="Abmelden">${icon('logout', 18)}</button>
      </form>
    </div>
  </div>
</header>
<main class="page${wide ? ' wide' : ''}">
${flash(ctx.message)}
${body}
</main>
<footer class="foot">
  <span>Projektradar von LeadPioneer</span>
  <span>Jede Meldung ist von einem Menschen geprüft und nennt ihre Quelle.</span>
</footer>
<script src="/static/js/app.js?v=${ctx.version}" defer></script>
</body>
</html>`;
}

/** Rahmen für Seiten ohne Anmeldung: links die Marke, rechts das Formular. */
export function authLayout(ctx, { title, body }) {
  return html`${head(title, ctx)}
<body class="is-auth">
${demoBar(ctx)}
<div class="auth">
  <section class="auth-hero">
    <div class="auth-brand"><img src="/static/img/logo-white.png" alt="LeadPioneer" width="159" height="50"></div>
    <div class="auth-claim">
      <span class="eyebrow">PROJEKTRADAR</span>
      <h1>Jeden Montag neue Investitionsprojekte in Ihrem Gebiet.</h1>
      <ul>
        <li>${icon('shield', 20)}<span>Jede Meldung geprüft und mit Quelle.</span></li>
        <li>${icon('clock', 20)}<span>Sortiert nach Kaufphase, mit nächstem Schritt.</span></li>
        <li>${icon('plug', 20)}<span>Als Mail, im Archiv und im eigenen KI-Assistenten.</span></li>
      </ul>
    </div>
    <div class="auth-foot">Projektradar von LeadPioneer</div>
  </section>
  <section class="auth-form">
    <div class="auth-card">
      ${body}
    </div>
  </section>
</div>
<script src="/static/js/app.js?v=${ctx.version}" defer></script>
</body>
</html>`;
}

export function messagePage(ctx, { title, text, link = '/', linkLabel = 'Zur Startseite' }) {
  return html`${head(title, ctx)}
<body class="is-message">
<div class="msgpage">
  <div class="msgcard">
    <img src="/static/img/logo.png" alt="LeadPioneer" width="127" height="40">
    <h1>${title}</h1>
    <p>${text}</p>
    <a class="btn primary" href="${link}">${linkLabel}</a>
  </div>
</div>
</body>
</html>`;
}
