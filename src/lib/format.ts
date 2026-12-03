import { TZ, parseDateStr, today, addDays, parisToInstant } from './tz';

const euro = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const euroRound = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/** Les montants sont stockés en centimes (entiers) pour éviter les erreurs d'arrondi. */
export function formatEuros(cents: number, opts: { round?: boolean; signed?: boolean } = {}): string {
  const value = cents / 100;
  const s = (opts.round ? euroRound : euro).format(opts.signed ? Math.abs(value) : value);
  if (opts.signed) return (cents > 0 ? '+ ' : cents < 0 ? '− ' : '') + s;
  return s;
}

/** « 12,50 », « 12.5 », « 1 234,56 € » → 1250 / 123456. Renvoie null si illisible. */
export function parseEuros(input: string): number | null {
  const cleaned = input.replace(/[\s  €]/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = JSON.stringify(opts);
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, ...opts });
    fmtCache.set(key, f);
  }
  return f;
}

/** Midi à Paris : évite tout glissement de jour lors du formatage d'une date civile. */
function noon(date: string): Date {
  return parisToInstant(date, '12:00');
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** « jeudi 3 décembre » */
export function formatDayLong(date: string): string {
  return fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(noon(date));
}

/** « 3 déc. 2026 » */
export function formatDateShort(date: string, withYear = true): string {
  return fmt({ day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) }).format(noon(date));
}

/** « 03/12/2026 » */
export function formatDateNumeric(date: string): string {
  return fmt({ day: '2-digit', month: '2-digit', year: 'numeric' }).format(noon(date));
}

export function formatMonth(monthKey: string): string {
  return cap(fmt({ month: 'long', year: 'numeric' }).format(noon(monthKey + '-15')));
}

export function formatMonthShort(monthKey: string): string {
  return fmt({ month: 'short' }).format(noon(monthKey + '-15')).replace('.', '');
}

export function formatWeekdayShort(date: string): string {
  return fmt({ weekday: 'short' }).format(noon(date)).replace('.', '');
}

/** « Aujourd'hui », « Demain », « Hier » ou « jeudi 3 déc. » */
export function formatRelativeDay(date: string, now = new Date()): string {
  const t = today(now);
  if (date === t) return 'Aujourd’hui';
  if (date === addDays(t, 1)) return 'Demain';
  if (date === addDays(t, -1)) return 'Hier';
  const { y } = parseDateStr(date);
  const sameYear = y === parseDateStr(t).y;
  return cap(fmt({ weekday: 'long', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).format(noon(date)));
}

/** « 18 h » ou « 18 h 30 » */
export function formatTime(time: string): string {
  const [h, m] = time.split(':');
  return m === '00' ? `${Number(h)} h` : `${Number(h)} h ${m}`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** « dans 25 min », « dans 3 h », « dans 2 jours » */
export function formatIn(minutes: number): string {
  if (minutes <= 0) return 'maintenant';
  if (minutes < 60) return `dans ${minutes} min`;
  if (minutes < 60 * 24) {
    const h = Math.round(minutes / 60);
    return `dans ${h} h`;
  }
  const d = Math.round(minutes / 1440);
  return `dans ${d} jour${d > 1 ? 's' : ''}`;
}

export function formatDateTime(instant: string | number | Date): string {
  return fmt({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(instant));
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n > 1 ? many : one}`;
}
