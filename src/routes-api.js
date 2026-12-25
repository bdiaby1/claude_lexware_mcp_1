// Die Tür für den Leser: ein Programm schickt Entwürfe, die im Eingang der Redaktion landen.
// Der Leser kann nichts veröffentlichen und nichts lesen.

import express from 'express';
import { z } from 'zod';
import { createLimiter, safeEqual, senderKey, sha256 } from './auth.js';
import { ALL_REGION_CODES, EVENT_KINDS, PROJECT_TYPES, isValidDate, todayBerlin } from './core.js';
import { addDraft } from './radar.js';

const isHttpUrl = (s) => {
  try {
    return ['http:', 'https:'].includes(new URL(s).protocol);
  } catch {
    return false;
  }
};

const text = (min, max) => z.string().trim().min(min).max(max);
const optionalText = (max) => z.string().trim().max(max).nullish();
const amount = (max) => z.number().int().positive().max(max).nullish();

const Meldung = z.object({
  firma: text(2, 160),
  titel: text(3, 140),
  typ: z.enum(Object.keys(PROJECT_TYPES)),
  branche: optionalText(80),
  region: z.string().refine((c) => ALL_REGION_CODES.has(c), 'unbekannte Region, erwartet wird ein Kürzel wie DE-HE'),
  ort: optionalText(80),
  flaeche_m2: amount(1e9),
  investition_eur: amount(1e12),
  zusammenfassung: optionalText(700),
  naechster_schritt: optionalText(300),
  ereignis: z.object({
    art: z.enum(Object.keys(EVENT_KINDS)),
    datum: z.string().refine((d) => isValidDate(d) && d <= todayBerlin(), 'Datum im Format JJJJ-MM-TT, nicht in der Zukunft'),
    text: text(1, 600),
    quelle_name: text(2, 160),
    quelle_url: z.string().trim().max(500).refine(isHttpUrl, 'Link muss mit http:// oder https:// beginnen').nullish(),
    aktenzeichen: optionalText(80),
  }),
});

const problemsOf = (error) => error.issues.slice(0, 5).map((i) => `${i.path.join('.') || 'meldung'}: ${i.message}`);

export function apiRoutes({ db }) {
  const r = express.Router();
  const limiter = createLimiter({ max: 20 });

  r.post('/meldungen', (req, res) => {
    const key = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')?.[1] || '';
    const stored = db.setting('ingest_hash');
    if (limiter.blocked(senderKey(req.ip))) return res.status(429).json({ fehler: 'Zu viele Versuche. Bitte später noch einmal.' });
    if (!stored || !key || !safeEqual(sha256(key), stored)) {
      limiter.fail(senderKey(req.ip));
      return res.status(401).json({ fehler: 'Kein gültiger Schlüssel.' });
    }
    const list = req.body?.meldungen;
    if (!Array.isArray(list) || !list.length) {
      return res.status(422).json({ fehler: 'Erwartet wird { "meldungen": [ ... ] } mit mindestens einer Meldung.' });
    }
    if (list.length > 200) return res.status(422).json({ fehler: 'Höchstens 200 Meldungen je Aufruf.' });

    const out = { angenommen: 0, bekannt: 0, abgelehnt: [] };
    list.forEach((item, index) => {
      const parsed = Meldung.safeParse(item);
      if (!parsed.success) {
        out.abgelehnt.push({ index, fehler: problemsOf(parsed.error) });
        return;
      }
      const m = parsed.data;
      const { duplicate } = addDraft(db, {
        company: m.firma,
        title: m.titel,
        type: m.typ,
        sector: m.branche || '',
        country: m.region.slice(0, 2),
        region: m.region,
        place: m.ort || '',
        area_m2: m.flaeche_m2 ?? null,
        invest_eur: m.investition_eur ?? null,
        summary: m.zusammenfassung || '',
        next_step: m.naechster_schritt || '',
        kind: m.ereignis.art,
        event_date: m.ereignis.datum,
        text: m.ereignis.text,
        source_name: m.ereignis.quelle_name,
        source_url: m.ereignis.quelle_url || '',
        source_ref: m.ereignis.aktenzeichen || '',
      }, 'leser');
      if (duplicate) out.bekannt += 1;
      else out.angenommen += 1;
    });
    return res.json(out);
  });

  r.use((req, res) => res.status(404).json({ fehler: 'Diese Adresse gibt es nicht.' }));
  return r;
}
