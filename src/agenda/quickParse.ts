import { addDays, compareDate, daysInMonth, parseDateStr, toDateStr, today, weekday } from '../lib/tz';
import type { Recurrence } from '../lib/types';

/**
 * Saisie rapide en français, analysée localement (aucun service distant).
 * Exemples : « Demain, courses à 18 h », « lundi 9h30-10h dentiste »,
 * « 12 décembre toute la journée anniversaire de Léa », « tous les mardis 19h yoga ».
 */
export interface QuickResult {
  title: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  allDay: boolean;
  recurrence?: Recurrence;
  /** Informations à demander avant d'enregistrer. */
  missing: ('titre' | 'date' | 'heure')[];
  /** Morceaux reconnus, pour l'aperçu. */
  recognized: string[];
}

const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const MONTH_RE = '(janv(?:ier)?|f[ée]v(?:rier)?|mars|avr(?:il)?|mai|juin|juil(?:let)?|ao[uû]t|sept(?:embre)?|oct(?:obre)?|nov(?:embre)?|d[ée]c(?:embre)?)\\.?';
const NUM_WORDS: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 };

const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

function monthIndex(token: string): number {
  const t = strip(token.toLowerCase()).replace('.', '');
  return MONTHS.findIndex((m) => m.startsWith(t.slice(0, 3)) && (t.length < 4 || m.startsWith(t.slice(0, 4)) || t.startsWith('sept')));
}

function hm(h: string, m?: string): string | undefined {
  const hh = Number(h);
  const mm = m ? Number(m) : 0;
  if (hh > 23 || mm > 59) return undefined;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function parseQuick(input: string, now = new Date()): QuickResult {
  const ref = today(now);
  let s = ` ${input.replace(/[’']/g, "'").replace(/\s+/g, ' ')} `;
  const recognized: string[] = [];
  let date: string | undefined;
  let startTime: string | undefined;
  let endTime: string | undefined;
  let allDay = false;
  let recurrence: Recurrence | undefined;

  const take = (re: RegExp, fn: (m: RegExpMatchArray) => boolean | void) => {
    const m = s.match(re);
    if (!m) return;
    if (fn(m) === false) return;
    recognized.push(m[0].trim());
    s = s.replace(m[0], ' ');
  };

  // --- Récurrence ---
  take(/\b(?:tous les|toutes les|chaque)\s+(\d+\s+)?(jours?|semaines?|mois|ans?|années?|lundis?|mardis?|mercredis?|jeudis?|vendredis?|samedis?|dimanches?)\b/i, (m) => {
    const n = m[1] ? Number(m[1]) : 1;
    const unit = strip(m[2].toLowerCase()).replace(/s$/, '');
    const wd = WEEKDAYS.indexOf(unit);
    if (wd >= 0) {
      recurrence = { freq: 'WEEKLY', interval: n };
      let d = ref;
      while (weekday(d) !== wd) d = addDays(d, 1);
      date = d;
    } else {
      recurrence = { freq: unit === 'jour' ? 'DAILY' : unit === 'semaine' ? 'WEEKLY' : unit === 'moi' || unit === 'mois' ? 'MONTHLY' : 'YEARLY', interval: n };
    }
  });

  // --- Journée entière ---
  take(/\b(?:toute la journ[ée]e|journ[ée]e enti[èe]re)\b/i, () => {
    allDay = true;
  });

  // --- Plage horaire « de 9h à 10h30 » / « 9h-10h » ---
  take(/\b(?:de\s+)?(\d{1,2})\s*(?:h|:)\s*(\d{2})?\s*(?:-|à|a|jusqu'à)\s*(\d{1,2})\s*(?:h|:)\s*(\d{2})?\b/i, (m) => {
    const a = hm(m[1], m[2]);
    const b = hm(m[3], m[4]);
    if (!a || !b) return false;
    startTime = a;
    endTime = b;
  });

  // --- Heure seule « à 18 h », « 18h30 », « 18:30 », midi, minuit ---
  if (!startTime) {
    take(/\b(?:à|a|vers)?\s*(\d{1,2})\s*(?:h|:)\s*(\d{2})?\b/i, (m) => {
      const t = hm(m[1], m[2]);
      if (!t) return false;
      startTime = t;
    });
  }
  if (!startTime) take(/\b(?:à |a )?midi\b/i, () => void (startTime = '12:00'));
  if (!startTime) take(/\b(?:à |a )?minuit\b/i, () => void (startTime = '00:00'));

  // --- Durée « pendant 2 h », « 1h30 » déjà consommée sinon ---
  take(/\bpendant\s+(\d{1,2})\s*h(?:eures?)?\s*(\d{2})?\b/i, (m) => {
    if (!startTime) return false;
    const [h, mi] = startTime.split(':').map(Number);
    const end = h * 60 + mi + Number(m[1]) * 60 + (m[2] ? Number(m[2]) : 0);
    if (end >= 24 * 60) return false;
    endTime = hm(String(Math.floor(end / 60)), String(end % 60));
  });

  // --- Dates relatives ---
  take(/\baujourd'hui\b|\bce soir\b|\bce matin\b|\bcet apr[èe]s-midi\b/i, (m) => {
    date = ref;
    if (!startTime && /soir/i.test(m[0])) {
      /* l'heure reste à préciser */
    }
  });
  take(/\bapr[èe]s-demain\b/i, () => void (date = addDays(ref, 2)));
  take(/\bdemain\b/i, () => void (date = addDays(ref, 1)));
  take(/\bdans\s+(\d+|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)\s+(jours?|semaines?)\b/i, (m) => {
    const n = NUM_WORDS[m[1].toLowerCase()] ?? Number(m[1]);
    date = addDays(ref, /semaine/i.test(m[2]) ? n * 7 : n);
  });

  // --- Jour de la semaine « lundi », « mardi prochain » ---
  take(/\b(?:ce\s+|le\s+)?(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(\s+prochain)?\b/i, (m) => {
    if (date) return false;
    const wd = WEEKDAYS.indexOf(m[1].toLowerCase());
    let d = addDays(ref, 1);
    while (weekday(d) !== wd) d = addDays(d, 1);
    date = d;
  });

  // --- Date explicite « 12 décembre (2027) », « 1er janvier », « 12/12(/2026) », « le 12 » ---
  take(new RegExp(`\\b(?:le\\s+)?(\\d{1,2})(?:er)?\\s+${MONTH_RE}(?:\\s+(\\d{4}))?\\b`, 'i'), (m) => {
    const mi = monthIndex(m[2]);
    if (mi < 0) return false;
    const d = resolveDate(Number(m[1]), mi + 1, m[3] ? Number(m[3]) : undefined, ref);
    if (!d) return false;
    date = d;
  });
  if (!date) {
    take(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m) => {
      const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : undefined;
      const d = resolveDate(Number(m[1]), Number(m[2]), y, ref);
      if (!d) return false;
      date = d;
    });
  }
  if (!date) {
    take(/\ble\s+(\d{1,2})(?:er)?\b/i, (m) => {
      const { y, m: mo } = parseDateStr(ref);
      let d = resolveDate(Number(m[1]), mo, y, ref);
      if (d && compareDate(d, ref) < 0) d = resolveDate(Number(m[1]), mo === 12 ? 1 : mo + 1, mo === 12 ? y + 1 : y, ref);
      if (!d) return false;
      date = d;
    });
  }

  const title = s
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.\-–]+|[\s,;:.\-–]+$/g, '')
    .replace(/^(?:à|a|le|la|de|du|pour)\s+/i, '')
    .replace(/\s+(?:à|a|le|de|du|pour)$/i, '')
    .replace(/\s*,\s*/g, ', ')
    .replace(/^[,\s]+|[,\s]+$/g, '');

  const cleanTitle = title ? title.charAt(0).toUpperCase() + title.slice(1) : '';
  if (startTime) allDay = false;
  if (startTime && !endTime) {
    const [h, mi] = startTime.split(':').map(Number);
    const end = Math.min(h * 60 + mi + 60, 23 * 60 + 59);
    endTime = hm(String(Math.floor(end / 60)), String(end % 60));
  }

  const missing: QuickResult['missing'] = [];
  if (!cleanTitle) missing.push('titre');
  if (!date) missing.push('date');
  if (!startTime && !allDay) missing.push('heure');

  return { title: cleanTitle, date, startTime, endTime, allDay, recurrence, missing, recognized };
}

function resolveDate(d: number, m: number, y: number | undefined, ref: string): string | undefined {
  if (m < 1 || m > 12) return undefined;
  const refYear = parseDateStr(ref).y;
  let year = y ?? refYear;
  if (d < 1 || d > daysInMonth(year, m)) return undefined;
  let out = toDateStr(year, m, d);
  if (!y && compareDate(out, ref) < 0) {
    year += 1;
    if (d > daysInMonth(year, m)) return undefined;
    out = toDateStr(year, m, d);
  }
  return out;
}
