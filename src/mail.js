// Die Montags-Mail im Zeitungsformat. Mails brauchen Tabellen und Stile direkt am Element,
// deshalb sieht dieses HTML anders aus als der Rest der App.

import nodemailer from 'nodemailer';
import {
  EVENT_KINDS, PROJECT_TYPES, SEGMENTS, ZONES, describeAreas, describeSize, fmtDate, fmtDateLong, fmtSize, nextStepOf,
  regionName, weekFacts, weekSentences, weekTask, zoneOf,
} from './core.js';
import { customerRecipients, editionItems, getCustomer, listCustomers } from './radar.js';
import { esc } from './ui.js';

const C = {
  navy: '#16244A', blue: '#2F5FDE', amber: '#F5A623', amberSoft: '#FFF4DD', amberInk: '#6B4700',
  line: '#E5EAF3', muted: '#5B6B87', soft: '#F6F8FC', blueSoft: '#EAF0FF', blueDark: '#16296B',
  greySoft: '#EEF1F6', greyInk: '#4A5670',
};
// Die Marke für den Zeitpunkt: früh blau, jetzt gelb, spät grau. Wie in der App.
const ZONE_INK = { early: C.blueDark, now: C.amberInk, late: C.greyInk };
const ZONE_BG = { early: C.blueSoft, now: C.amberSoft, late: C.greySoft };
const FONT = "font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;";

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function storyHtml(item, baseUrl) {
  const { project: p, events } = item;
  const ev = events[0];
  const zone = zoneOf(p.phase);
  const source = [ev.source_name, ev.source_ref ? `Az. ${ev.source_ref}` : ''].filter(Boolean).join(', ');
  const url = `${baseUrl}/projekte/${p.id}`;
  return `
  <tr><td style="padding:0 0 14px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.line};border-radius:12px;">
      <tr><td style="padding:16px 18px 6px 18px;${FONT}">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td valign="middle" style="${FONT}font-size:11px;font-weight:bold;letter-spacing:.06em;text-transform:uppercase;color:${C.blue};">${esc(PROJECT_TYPES[p.type] || p.type)} · ${esc(regionName(p.region))}</td>
          <td align="right" valign="middle"><span style="${FONT}font-size:11px;font-weight:bold;color:${ZONE_INK[zone]};background:${ZONE_BG[zone]};border-radius:999px;padding:3px 10px;white-space:nowrap;">${esc(ZONES[zone].label)}</span></td>
        </tr></table>
      </td></tr>
      <tr><td style="padding:0 18px;${FONT}">
        <a href="${esc(url)}" style="${FONT}font-size:18px;line-height:1.3;font-weight:bold;color:${C.navy};text-decoration:none;">${esc(p.company)}</a>
        <div style="${FONT}font-size:14px;line-height:1.4;color:${C.navy};padding-top:3px;">${esc(p.title)}</div>
        <div style="${FONT}font-size:13px;color:${C.muted};padding-top:2px;">${[p.place ? esc(p.place) : '', item.watch ? `<b style="color:${C.amberInk};">Ihr Wunschkunde</b>` : '', item.isNew ? 'Neu entdeckt' : ''].filter(Boolean).join(' · ')}</div>
      </td></tr>
      <tr><td style="padding:10px 18px 0 18px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${C.line};">
          <tr><td width="64" style="${FONT}font-size:13px;color:${C.muted};padding:8px 0 2px 0;">Neu</td>
              <td style="${FONT}font-size:13px;color:${C.navy};padding:8px 0 2px 0;">${esc(EVENT_KINDS[ev.kind]?.label || ev.kind)} · ${fmtDate(ev.event_date)}</td></tr>
          <tr><td style="${FONT}font-size:13px;color:${C.muted};padding:2px 0;">Größe</td>
              <td style="${FONT}font-size:13px;color:${C.navy};padding:2px 0;">${esc(fmtSize(p) || 'nicht bekannt')}</td></tr>
          <tr><td style="${FONT}font-size:13px;color:${C.muted};padding:2px 0;">Quelle</td>
              <td style="${FONT}font-size:13px;color:${C.navy};padding:2px 0;">${esc(source || 'liegt der Redaktion vor')}</td></tr>
        </table>
      </td></tr>
      <tr><td style="padding:10px 18px 16px 18px;">
        <div style="${FONT}font-size:13px;line-height:1.45;color:${C.amberInk};background:${C.amberSoft};border-radius:8px;padding:9px 12px;"><b>Ihr nächster Schritt:</b> ${esc(nextStepOf(p))}</div>
      </td></tr>
    </table>
  </td></tr>`;
}

/** Baut Betreff, HTML und Text der Montags-Mail für einen Kunden und eine Ausgabe. */
export function renderMail({ customer, edition, items, baseUrl }) {
  const n = items.length;
  const facts = weekFacts(items);
  const task = weekTask(facts);
  // Das Datum steht im Betreff, damit das Postfach die Wochen nicht zu einem Verlauf zusammenlegt.
  const subject = `Projektradar vom ${fmtDate(edition.date)}: ${task}`;
  const sentences = weekSentences(facts).join(' ');
  const scope = [describeAreas(customer.regions, describeAreas(customer.licence)), SEGMENTS[customer.segment] || '', describeSize(customer)]
    .filter(Boolean).join(' · ');
  const shown = items.slice(0, 8);
  const rest = items.length - shown.length;
  const editionUrl = `${baseUrl}/ausgabe/${edition.id}`;

  const html = `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.soft};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.soft};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:#ffffff;border-radius:14px;">
  <tr><td style="padding:26px 28px 0 28px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-bottom:3px solid ${C.navy};"><tr>
      <td style="${FONT}font-size:24px;font-weight:bold;letter-spacing:.04em;color:${C.navy};padding-bottom:8px;">PROJEKTRADAR</td>
      <td align="right" style="${FONT}font-size:12px;color:${C.muted};padding-bottom:8px;">Ihre Liste der Woche<br>${esc(fmtDateLong(edition.date))}</td>
    </tr></table>
    <div style="${FONT}font-size:13px;color:${C.muted};padding:10px 0 4px 0;">Ihr Suchprofil: ${esc(scope)}</div>
    <div style="${FONT}font-size:22px;line-height:1.3;font-weight:bold;color:${C.navy};padding:10px 0 2px 0;">Diese Woche: ${esc(task)}</div>
    <div style="${FONT}font-size:15px;line-height:1.5;color:${C.navy};padding:6px 0 18px 0;">${n
    ? `${esc(sentences)} Jede Meldung ist geprüft und nennt ihre Quelle.`
    : 'Wir haben die Quellen geprüft. Diese Woche passt kein neues Projekt zu Ihrem Suchprofil. Sie verpassen nichts.'}</div>
  </td></tr>
  <tr><td style="padding:0 28px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      ${shown.map((i) => storyHtml(i, baseUrl)).join('')}
    </table>
  </td></tr>
  <tr><td align="center" style="padding:6px 28px 26px 28px;">
    ${rest > 0 ? `<div style="${FONT}font-size:13px;color:${C.muted};padding-bottom:12px;">und ${plural(rest, 'weiteres Projekt', 'weitere Projekte')} in Ihrer Liste</div>` : ''}
    <a href="${esc(editionUrl)}" style="${FONT}display:inline-block;background:${C.amber};color:${C.navy};font-size:15px;font-weight:bold;text-decoration:none;border-radius:10px;padding:12px 22px;">Liste dieser Woche öffnen</a>
  </td></tr>
  <tr><td style="padding:16px 28px 22px 28px;border-top:1px solid ${C.line};${FONT}font-size:12px;line-height:1.5;color:${C.muted};">
    Sie erhalten diese Mail, weil ${esc(customer.name)} den Projektradar abonniert hat.
    Die Montags-Mail schalten Sie unter <a href="${esc(baseUrl)}/radar" style="color:${C.blue};">Suchprofil</a> ab.
  </td></tr>
</table>
</td></tr></table>
</body></html>`;

  const lines = [
    `PROJEKTRADAR · ${fmtDateLong(edition.date)}`,
    `Ihr Suchprofil: ${scope}`,
    '',
    `Diese Woche: ${task}`,
  ];
  if (n) lines.push(sentences, '');
  else lines.push('Wir haben die Quellen geprüft. Diese Woche passt kein neues Projekt zu Ihrem Suchprofil. Sie verpassen nichts.', '');
  for (const item of shown) {
    const { project: p, events } = item;
    const ev = events[0];
    lines.push(
      `${p.company} (${ZONES[zoneOf(p.phase)].label})`,
      `${p.title}${p.place ? ` · ${p.place}` : ''} · ${regionName(p.region)}`,
      `Neu: ${EVENT_KINDS[ev.kind]?.label || ev.kind} · ${fmtDate(ev.event_date)}`,
      `Größe: ${fmtSize(p) || 'nicht bekannt'}`,
      `Quelle: ${[ev.source_name, ev.source_ref ? `Az. ${ev.source_ref}` : ''].filter(Boolean).join(', ') || 'liegt der Redaktion vor'}`,
    );
    lines.push(`Ihr nächster Schritt: ${nextStepOf(p)}`, `${baseUrl}/projekte/${p.id}`, '');
  }
  if (rest > 0) lines.push(`und ${plural(rest, 'weiteres Projekt', 'weitere Projekte')} in Ihrer Liste`, '');
  lines.push(`Liste dieser Woche öffnen: ${editionUrl}`, '', `Montags-Mail abschalten: ${baseUrl}/radar`);
  return { subject, html, text: lines.join('\n') };
}

/** Legt für jeden aktiven, eingerichteten Kunden die Mail zur Ausgabe in den Postausgang. */
export function buildOutbox(db, edition, baseUrl) {
  let created = 0;
  for (const c of listCustomers(db)) {
    if (!c.active || !c.setup_done || !c.mail_enabled) continue;
    const recipients = customerRecipients(db, c.id);
    if (!recipients.length) continue;
    const customer = getCustomer(db, c.id);
    const items = editionItems(db, edition, customer);
    const mail = renderMail({ customer, edition, items, baseUrl });
    const r = db.run(
      `INSERT OR IGNORE INTO outbox (customer_id, edition_id, recipients, subject, html, text, items, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      c.id, edition.id, recipients.join(', '), mail.subject, mail.html, mail.text, items.length, new Date().toISOString(),
    );
    created += r.changes;
  }
  return created;
}

export function mailReady(config) {
  return Boolean(config.smtpUrl && config.mailFrom);
}

/**
 * Versendet alle noch nicht versendeten Mails einer Ausgabe.
 * `transport` lässt sich für Tests ersetzen. Ohne SMTP-Angaben wird nichts versendet.
 */
export async function sendOutbox(db, editionId, config, transport = null) {
  if (!transport && !mailReady(config)) return { configured: false, sent: 0, failed: 0 };
  const tx = transport || nodemailer.createTransport(config.smtpUrl);
  const rows = db.all('SELECT * FROM outbox WHERE edition_id = ? AND sent_at IS NULL ORDER BY id', editionId);
  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      await tx.sendMail({
        from: config.mailFrom,
        to: row.recipients,
        subject: row.subject,
        html: row.html,
        text: row.text,
        headers: { 'List-Unsubscribe': `<${config.baseUrl}/radar>` },
      });
      db.run('UPDATE outbox SET sent_at = ?, error = NULL WHERE id = ?', new Date().toISOString(), row.id);
      sent += 1;
    } catch (err) {
      db.run('UPDATE outbox SET error = ? WHERE id = ?', String(err.message || err).slice(0, 300), row.id);
      failed += 1;
    }
  }
  return { configured: true, sent, failed };
}
