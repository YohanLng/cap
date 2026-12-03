import { addDays, addMonths, compareDate, diffDays, instantDate, instantTime, parisToInstant, parseDateStr } from '../lib/tz';
import type { CalEvent, EventInstance, Recurrence } from '../lib/types';

/** Dates (AAAA-MM-JJ) des occurrences d'une série, du début jusqu'à `to`. */
export function recurrenceDates(firstDate: string, rule: Recurrence, to: string, max = 1500): string[] {
  const out: string[] = [];
  const anchor = parseDateStr(firstDate).d;
  const step = Math.max(1, rule.interval || 1);
  for (let i = 0; i < max; i++) {
    let d: string;
    switch (rule.freq) {
      case 'DAILY':
        d = addDays(firstDate, i * step);
        break;
      case 'WEEKLY':
        d = addDays(firstDate, i * 7 * step);
        break;
      case 'MONTHLY':
        d = addMonths(firstDate, i * step, anchor);
        break;
      case 'YEARLY':
        d = addMonths(firstDate, i * 12 * step, anchor);
        break;
    }
    if (compareDate(d, to) > 0) break;
    if (rule.until && compareDate(d, rule.until) > 0) break;
    if (rule.count && i >= rule.count) break;
    out.push(d);
  }
  return out;
}

function instanceOf(ev: CalEvent, start: string, end: string, occurrenceDate?: string): EventInstance {
  const startDate = ev.allDay ? start : instantDate(start);
  const endDate = ev.allDay ? addDays(end, -1) : instantDate(new Date(new Date(end).getTime() - 1));
  return {
    key: occurrenceDate ? `${ev.id}::${occurrenceDate}` : ev.id,
    event: ev,
    occurrenceDate,
    allDay: ev.allDay,
    start,
    end,
    startDate,
    endDate: compareDate(endDate, startDate) < 0 ? startDate : endDate,
  };
}

/**
 * Développe les événements (et séries locales) en occurrences visibles entre `from` et `to` (dates incluses).
 * Les séries gardent leur heure murale à Paris : un rendez-vous hebdomadaire à 9 h reste à 9 h
 * après le passage à l'heure d'été ou d'hiver.
 */
export function expandEvents(events: CalEvent[], from: string, to: string): EventInstance[] {
  const out: EventInstance[] = [];
  for (const ev of events) {
    if (!ev.recurrence) {
      const inst = instanceOf(ev, ev.start, ev.end);
      if (compareDate(inst.endDate, from) >= 0 && compareDate(inst.startDate, to) <= 0) out.push(inst);
      continue;
    }
    const ex = new Set(ev.exdates ?? []);
    if (ev.allDay) {
      const span = diffDays(ev.start, ev.end);
      for (const d of recurrenceDates(ev.start, ev.recurrence, to)) {
        if (ex.has(d)) continue;
        const inst = instanceOf(ev, d, addDays(d, span), d);
        if (compareDate(inst.endDate, from) >= 0) out.push(inst);
      }
    } else {
      const firstDate = instantDate(ev.start);
      const time = instantTime(ev.start);
      const duration = new Date(ev.end).getTime() - new Date(ev.start).getTime();
      for (const d of recurrenceDates(firstDate, ev.recurrence, to)) {
        if (ex.has(d)) continue;
        const s = parisToInstant(d, time);
        const inst = instanceOf(ev, s.toISOString(), new Date(s.getTime() + duration).toISOString(), d);
        if (compareDate(inst.endDate, from) >= 0) out.push(inst);
      }
    }
  }
  return out.sort(compareInstances);
}

export function compareInstances(a: EventInstance, b: EventInstance): number {
  if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
  const sa = a.allDay ? a.start : a.start;
  const sb = b.allDay ? b.start : b.start;
  return sa < sb ? -1 : sa > sb ? 1 : a.event.title.localeCompare(b.event.title, 'fr');
}

export function recurrenceLabel(r: Recurrence): string {
  const n = r.interval > 1 ? r.interval : 0;
  const base = {
    DAILY: n ? `Tous les ${n} jours` : 'Tous les jours',
    WEEKLY: n ? `Toutes les ${n} semaines` : 'Chaque semaine',
    MONTHLY: n ? `Tous les ${n} mois` : 'Chaque mois',
    YEARLY: n ? `Tous les ${n} ans` : 'Chaque année',
  }[r.freq];
  return base + (r.count ? `, ${r.count} fois` : '') + (r.until ? `, jusqu’au ${r.until.split('-').reverse().join('/')}` : '');
}

/** RRULE au format Google Agenda (RFC 5545) pour une série locale. */
export function toRRule(r: Recurrence, allDay: boolean): string {
  let s = `RRULE:FREQ=${r.freq}`;
  if (r.interval > 1) s += `;INTERVAL=${r.interval}`;
  if (r.count) s += `;COUNT=${r.count}`;
  else if (r.until) {
    // Journée entière : date seule. Sinon : 23 h 59 à Paris ce jour-là, exprimé en UTC.
    s += allDay
      ? `;UNTIL=${r.until.replace(/-/g, '')}`
      : `;UNTIL=${parisToInstant(r.until, '23:59').toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`;
  }
  return s;
}
