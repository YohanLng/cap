/**
 * Dates et heures dans le fuseau Europe/Paris, quel que soit le fuseau de l'appareil.
 *
 * Conventions du projet :
 * - une « date » est une chaîne 'AAAA-MM-JJ' (jour civil à Paris) ;
 * - une « heure » est une chaîne 'HH:MM' (heure murale à Paris) ;
 * - un « instant » est une chaîne ISO UTC (new Date().toISOString()).
 */
export const TZ = 'Europe/Paris';

const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

export interface ParisParts {
  y: number;
  m: number;
  d: number;
  h: number;
  mi: number;
  s: number;
}

export function parisParts(instant: Date | number | string): ParisParts {
  const date = instant instanceof Date ? instant : new Date(instant);
  const out: Record<string, number> = {};
  for (const p of partsFmt.formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return { y: out.year, m: out.month, d: out.day, h: out.hour % 24, mi: out.minute, s: out.second };
}

/** Décalage de Paris par rapport à UTC, en minutes (60 l'hiver, 120 l'été). */
export function parisOffset(instant: number): number {
  const p = parisParts(instant);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
  return Math.round((asUtc - Math.floor(instant / 1000) * 1000) / 60000);
}

const pad = (n: number) => String(n).padStart(2, '0');

export function toDateStr(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function parseDateStr(date: string): { y: number; m: number; d: number } {
  const [y, m, d] = date.split('-').map(Number);
  return { y, m, d };
}

/**
 * Convertit une date + heure murale de Paris en instant.
 * - Heure inexistante (passage à l'heure d'été, ex. 02:30) : décalée d'une heure plus tard.
 * - Heure ambiguë (passage à l'heure d'hiver, ex. 02:30) : première occurrence.
 */
export function parisToInstant(date: string, time = '00:00'): Date {
  const { y, m, d } = parseDateStr(date);
  const [h, mi] = time.split(':').map(Number);
  const wall = Date.UTC(y, m - 1, d, h, mi);
  const offsets = new Set([parisOffset(wall - 3 * 3600_000), parisOffset(wall + 3 * 3600_000)]);
  const valid: number[] = [];
  for (const off of offsets) {
    const t = wall - off * 60000;
    const p = parisParts(t);
    if (p.y === y && p.m === m && p.d === d && p.h === h && p.mi === mi) valid.push(t);
  }
  if (valid.length) return new Date(Math.min(...valid));
  // Trou du passage à l'heure d'été : on applique le décalage d'hiver.
  return new Date(wall - Math.min(...offsets) * 60000);
}

export function instantDate(instant: Date | string | number): string {
  const p = parisParts(instant);
  return toDateStr(p.y, p.m, p.d);
}

export function instantTime(instant: Date | string | number): string {
  const p = parisParts(instant);
  return `${pad(p.h)}:${pad(p.mi)}`;
}

/** Minutes écoulées depuis minuit (Paris) pour un instant. */
export function instantMinutes(instant: Date | string | number): number {
  const p = parisParts(instant);
  return p.h * 60 + p.mi;
}

export function today(now: Date = new Date()): string {
  return instantDate(now);
}

// ---------- Arithmétique sur les dates civiles (indépendante du fuseau) ----------

function utcOf(date: string): Date {
  const { y, m, d } = parseDateStr(date);
  return new Date(Date.UTC(y, m - 1, d));
}

function strOfUtc(dt: Date): string {
  return toDateStr(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(date: string, n: number): string {
  const dt = utcOf(date);
  dt.setUTCDate(dt.getUTCDate() + n);
  return strOfUtc(dt);
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Ajoute n mois en ramenant le jour au dernier jour du mois si nécessaire (31 → 30, 28/29). */
export function addMonths(date: string, n: number, anchorDay?: number): string {
  const { y, m, d } = parseDateStr(date);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const day = Math.min(anchorDay ?? d, daysInMonth(ny, nm));
  return toDateStr(ny, nm, day);
}

/** Jour de la semaine, 0 = lundi … 6 = dimanche. */
export function weekday(date: string): number {
  return (utcOf(date).getUTCDay() + 6) % 7;
}

export function startOfWeek(date: string): string {
  return addDays(date, -weekday(date));
}

export function startOfMonth(date: string): string {
  return date.slice(0, 8) + '01';
}

export function monthKey(date: string): string {
  return date.slice(0, 7);
}

export function diffDays(a: string, b: string): number {
  return Math.round((utcOf(b).getTime() - utcOf(a).getTime()) / 86400_000);
}

export function compareDate(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function isDateStr(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const { y, m, d } = parseDateStr(s);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function isTimeStr(s: unknown): s is string {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

export function minutesToTime(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}
