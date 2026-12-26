// Konnektor (MCP): der Assistent des Kunden liest Ausgabe, Archiv und die Entscheidungen des Kunden.
// Jede Anfrage trägt den persönlichen Schlüssel des Kunden. Der Server liest nur und merkt sich keine Sitzung.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { newToken, sha256 } from './auth.js';
import {
  COUNTRIES, EVENT_KINDS, PHASES, PROJECT_TYPES, REASONS, SEGMENTS, ZONES, describeAreas, describeSize, editionLabel, fmtSize,
  nextStepOf, regionName, zoneOf,
} from './core.js';
import {
  archive, editionItems, getEdition, latestEdition, listEditions, parseCustomer, projectFor, workItems,
} from './radar.js';

export const TOKEN_PREFIX = 'pr_';

/** Erzeugt einen neuen Schlüssel für einen Kunden. Gespeichert wird nur der Hash. */
export function issueToken(db, customerId) {
  const token = `${TOKEN_PREFIX}${newToken(30)}`;
  db.run(
    'UPDATE customers SET mcp_token_hash = ?, mcp_token_hint = ?, mcp_token_created = ? WHERE id = ?',
    sha256(token), token.slice(-4), new Date().toISOString(), customerId,
  );
  return token;
}

export function revokeToken(db, customerId) {
  db.run('UPDATE customers SET mcp_token_hash = NULL, mcp_token_hint = NULL, mcp_token_created = NULL WHERE id = ?', customerId);
}

export function customerByToken(db, token) {
  if (!token || !String(token).startsWith(TOKEN_PREFIX)) return null;
  const row = db.get('SELECT * FROM customers WHERE mcp_token_hash = ? AND active = 1', sha256(token));
  return parseCustomer(row);
}

// ---------------------------------------------------------------------------
// Ausgabeformat für den Assistenten

const eventOut = (ev) => ({
  ereignis: EVENT_KINDS[ev.kind]?.label || ev.kind,
  phase: ev.phase,
  datum: ev.event_date,
  text: ev.text || undefined,
  quelle: ev.source_name || undefined,
  aktenzeichen: ev.source_ref || undefined,
  quelle_url: ev.source_url || undefined,
});

const projectOut = (p, baseUrl) => ({
  projekt_id: p.id,
  titel: p.title,
  firma: p.company,
  art: PROJECT_TYPES[p.type] || p.type,
  branche: p.sector || undefined,
  land: COUNTRIES[p.country] || p.country,
  region: regionName(p.region),
  ort: p.place || undefined,
  flaeche_m2: p.area_m2 ?? undefined,
  investition_eur: p.invest_eur ?? undefined,
  groesse: fmtSize(p) || 'nicht bekannt',
  zeitpunkt: ZONES[zoneOf(p.phase)].label,
  phase: p.phase,
  phase_name: PHASES[p.phase]?.name,
  zusammenfassung: p.summary || undefined,
  naechster_schritt: nextStepOf(p) || undefined,
  link: `${baseUrl}/projekte/${p.id}`,
});

/** Die Entscheidung des Kunden in Worten. Ohne Entscheidung liegt das Projekt im Eingang. */
const decisionOut = (status) => ({ uebernommen: 'übernommen', aussortiert: 'aussortiert' }[status] || 'offen');

const asText = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
const asError = (message) => ({ content: [{ type: 'text', text: message }], isError: true });

function buildServer(db, customer, baseUrl) {
  const server = new McpServer({ name: 'projektradar', version: '0.1.0' });
  const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

  server.registerTool('mein_filter', {
    title: 'Mein Filter',
    description: 'Zeigt, was dieser Kunde verkauft, sein Gebiet, seinen Filter und die verfügbaren Ausgaben. Zuerst aufrufen, um den Rahmen zu kennen.',
    inputSchema: {},
    annotations: readOnly,
  }, async () => asText({
    kunde: customer.name,
    paket: SEGMENTS[customer.segment] || customer.segment,
    verkauft: customer.offer || undefined,
    kaeufer: customer.buyers || undefined,
    lizenzgebiet: describeAreas(customer.licence),
    filter_gebiet: describeAreas(customer.regions, describeAreas(customer.licence)),
    filter_groesse: describeSize(customer),
    filter_projektarten: customer.types.length ? customer.types.map((t) => PROJECT_TYPES[t] || t) : 'alle',
    phasen: Object.values(PHASES).map((p) => ({ phase: p.nr, name: p.name, vertrieb: p.kurz })),
    hinweis: 'Jedes Projekt hat einen Zeitpunkt: „Noch früh“ (Phase 1), „Jetzt ansprechen“ (Phase 2 und 3) oder „Spät dran“ (Phase 4). „Jetzt ansprechen“ ist das beste Fenster.',
    ausgaben: listEditions(db, 12).map((e) => ({ ausgabe_id: e.id, name: editionLabel(e), datum: e.date })),
  }));

  server.registerTool('aktuelle_ausgabe', {
    title: 'Aktuelle Ausgabe',
    description: 'Liefert die geprüften Meldungen der neuesten Ausgabe (oder einer früheren) für den Filter dieses Kunden. Jede Meldung nennt Stand, Quelle und nächsten Schritt.',
    inputSchema: {
      ausgabe_id: z.number().int().positive().optional().describe('Nummer einer früheren Ausgabe. Ohne Angabe: die neueste.'),
    },
    annotations: readOnly,
  }, async ({ ausgabe_id }) => {
    const edition = ausgabe_id ? getEdition(db, ausgabe_id) : latestEdition(db);
    if (!edition) return asError(ausgabe_id ? 'Diese Ausgabe gibt es nicht.' : 'Es ist noch keine Ausgabe erschienen.');
    const items = editionItems(db, edition, customer);
    return asText({
      ausgabe: editionLabel(edition),
      ausgabe_id: edition.id,
      anzahl: items.length,
      meldungen: items.map((i) => ({
        ...projectOut(i.project, baseUrl),
        neu_im_archiv: i.isNew,
        auf_wunschliste: i.watch,
        ereignisse_dieser_ausgabe: i.events.map(eventOut),
      })),
    });
  });

  server.registerTool('projekte_suchen', {
    title: 'Projekte suchen',
    description: 'Durchsucht das Archiv aller veröffentlichten Projekte im Lizenzgebiet dieses Kunden. Standard: nur was zum Filter des Kunden passt.',
    inputSchema: {
      suchtext: z.string().max(120).optional().describe('Firma, Ort oder Stichwort'),
      phase: z.number().int().min(1).max(4).optional().describe('Kaufphase 1 bis 4'),
      land: z.enum(['DE', 'AT', 'CH']).optional(),
      art: z.enum(Object.keys(PROJECT_TYPES)).optional().describe(Object.entries(PROJECT_TYPES).map(([k, v]) => `${k} = ${v}`).join(', ')),
      ganzes_lizenzgebiet: z.boolean().optional().describe('true: den persönlichen Filter ausschalten'),
      nur_wunschliste: z.boolean().optional(),
      limit: z.number().int().min(1).max(50).optional().describe('Höchstzahl, Standard 20'),
    },
    annotations: readOnly,
  }, async (a) => {
    const result = archive(db, customer, {
      q: a.suchtext, phase: a.phase, country: a.land, type: a.art, personal: !a.ganzes_lizenzgebiet,
      watch: a.nur_wunschliste, limit: a.limit || 20,
    });
    return asText({
      treffer_gesamt: result.total,
      gezeigt: result.items.length,
      projekte: result.items.map((i) => ({
        ...projectOut(i.project, baseUrl),
        auf_wunschliste: i.watch,
        entscheidung: decisionOut(i.status),
        letzter_stand: i.last ? eventOut(i.last) : undefined,
      })),
    });
  });

  server.registerTool('meine_projekte', {
    title: 'Meine Projekte',
    description: 'Liefert die Projekte, die dieser Kunde in der App übernommen hat, mit letztem Stand und Quelle. '
      + 'Mit liste = "eingang" kommen die Projekte, die noch zu prüfen sind. Mit "aussortiert" die abgelehnten, samt Grund.',
    inputSchema: {
      liste: z.enum(['uebernommen', 'eingang', 'aussortiert']).optional().describe('Standard: uebernommen'),
      limit: z.number().int().min(1).max(50).optional().describe('Höchstzahl, Standard 20'),
    },
    annotations: readOnly,
  }, async (a) => {
    const liste = a.liste || 'uebernommen';
    const all = workItems(db, customer).filter((i) => i.status === (liste === 'eingang' ? '' : liste));
    const items = all.slice(0, a.limit || 20);
    return asText({
      liste,
      anzahl_gesamt: all.length,
      gezeigt: items.length,
      projekte: items.map((i) => ({
        ...projectOut(i.project, baseUrl),
        entscheidung: decisionOut(i.status),
        entschieden_am: i.decidedAt || undefined,
        grund: REASONS[i.reason] || undefined,
        auf_wunschliste: i.watch,
        neue_meldung_diese_woche: i.hasNews,
        letzter_stand: eventOut(i.events[0]),
      })),
    });
  });

  server.registerTool('projekt_details', {
    title: 'Projekt-Details',
    description: 'Liefert ein Projekt mit seinem ganzen Verlauf und allen Quellen.',
    inputSchema: { projekt_id: z.number().int().positive() },
    annotations: readOnly,
  }, async ({ projekt_id }) => {
    const data = projectFor(db, customer, projekt_id);
    if (!data) return asError('Dieses Projekt gibt es nicht oder es liegt außerhalb des Lizenzgebiets.');
    return asText({
      ...projectOut(data.project, baseUrl),
      auf_wunschliste: data.watch,
      passt_zum_filter: data.inFilter,
      entscheidung: decisionOut(data.status),
      verlauf: data.events.map(eventOut),
    });
  });

  return server;
}

const rpcError = (res, status, code, message) => res.status(status).json({ jsonrpc: '2.0', error: { code, message }, id: null });

/** Express-Handler für POST /mcp und POST /mcp/:token. */
export function mcpHandler({ db, config }) {
  return async (req, res) => {
    const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')?.[1];
    const customer = customerByToken(db, req.params.token || bearer);
    if (!customer) {
      res.set('WWW-Authenticate', 'Bearer realm="projektradar"');
      return rpcError(res, 401, -32001, 'Kein gültiger Schlüssel. Erzeugen Sie im Projektradar unter „Konnektor“ eine neue Adresse.');
    }
    if (req.body?.method === 'tools/call') {
      db.run('UPDATE customers SET mcp_calls = mcp_calls + 1, mcp_last_used = ? WHERE id = ?', new Date().toISOString(), customer.id);
    }
    const server = buildServer(db, customer, config.baseUrl);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      transport.close();
      server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error('MCP-Fehler:', err);
      if (!res.headersSent) rpcError(res, 500, -32603, 'Interner Fehler');
    }
    return undefined;
  };
}

export const mcpMethodNotAllowed = (req, res) => rpcError(res.set('Allow', 'POST'), 405, -32000, 'Nur POST ist erlaubt.');
