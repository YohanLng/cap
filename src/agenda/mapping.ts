import { addDays, TZ } from '../lib/tz';
import type { CalEvent } from '../lib/types';
import type { GEvent, GEventBody } from './googleApi';
import { toRRule } from './recurrence';

/** Identifiant local d'un événement venu de Google (stable d'une synchronisation à l'autre). */
export function localIdForGoogle(calendarId: string, googleId: string): string {
  return `g:${calendarId}:${googleId}`;
}

export function fromGoogle(calendarId: string, g: GEvent, localId?: string, previous?: CalEvent): CalEvent {
  const allDay = !!g.start.date;
  return {
    ...(previous ?? {}),
    id: localId ?? localIdForGoogle(calendarId, g.id),
    calendarId,
    googleId: g.id,
    etag: g.etag,
    recurringEventId: g.recurringEventId,
    title: g.summary ?? '(Sans titre)',
    description: g.description,
    location: g.location,
    allDay,
    start: allDay ? g.start.date! : new Date(g.start.dateTime!).toISOString(),
    end: allDay ? (g.end.date ?? addDays(g.start.date!, 1)) : new Date(g.end.dateTime ?? g.start.dateTime!).toISOString(),
    recurrence: undefined,
    exdates: undefined,
    htmlLink: g.htmlLink,
    updatedAt: g.updated ? Date.parse(g.updated) : Date.now(),
  };
}

export function toGoogle(ev: CalEvent): GEventBody {
  const body: GEventBody = {
    summary: ev.title,
    description: ev.description ?? '',
    location: ev.location ?? '',
    start: ev.allDay ? { date: ev.start } : { dateTime: ev.start, timeZone: TZ },
    end: ev.allDay ? { date: ev.end } : { dateTime: ev.end, timeZone: TZ },
  };
  if (ev.recurrence) body.recurrence = [toRRule(ev.recurrence, ev.allDay)];
  return body;
}
