/**
 * Accès minimal à l'API Google Agenda v3, directement depuis le navigateur
 * avec un jeton d'accès OAuth (aucun serveur, aucun secret).
 */

export interface GEventTime {
  date?: string;
  dateTime?: string;
  timeZone?: string;
}

export interface GEvent {
  id: string;
  etag: string;
  status?: 'confirmed' | 'tentative' | 'cancelled';
  summary?: string;
  description?: string;
  location?: string;
  start: GEventTime;
  end: GEventTime;
  recurringEventId?: string;
  recurrence?: string[];
  htmlLink?: string;
  updated?: string;
}

export interface GCalendar {
  id: string;
  summary: string;
  backgroundColor?: string;
  primary?: boolean;
  accessRole: 'owner' | 'writer' | 'reader' | 'freeBusyReader';
  selected?: boolean;
}

export type GEventBody = Partial<Pick<GEvent, 'id' | 'summary' | 'description' | 'location' | 'start' | 'end' | 'recurrence'>>;

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Erreur « pas de jeton valide » : il faut se reconnecter. */
export class AuthRequiredError extends Error {
  constructor() {
    super('Connexion Google requise');
  }
}

export interface CalendarApi {
  listCalendars(): Promise<GCalendar[]>;
  listEvents(calendarId: string, timeMin: string, timeMax: string): Promise<GEvent[]>;
  getEvent(calendarId: string, eventId: string): Promise<GEvent>;
  insertEvent(calendarId: string, body: GEventBody): Promise<GEvent>;
  patchEvent(calendarId: string, eventId: string, body: GEventBody, etag?: string): Promise<GEvent>;
  deleteEvent(calendarId: string, eventId: string, etag?: string): Promise<void>;
}

const ROOT = 'https://www.googleapis.com/calendar/v3';

export function createGoogleCalendarApi(getToken: () => string): CalendarApi {
  async function call<T>(method: string, path: string, opts: { body?: unknown; etag?: string; query?: Record<string, string> } = {}): Promise<T> {
    const url = new URL(ROOT + path);
    for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
    const headers: Record<string, string> = { Authorization: `Bearer ${getToken()}` };
    if (opts.body) headers['Content-Type'] = 'application/json';
    if (opts.etag) headers['If-Match'] = opts.etag;
    const res = await fetch(url, { method, headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
    if (res.status === 401) throw new AuthRequiredError();
    if (!res.ok) {
      let msg = res.statusText;
      try {
        msg = (await res.json())?.error?.message ?? msg;
      } catch {
        /* réponse non JSON */
      }
      throw new ApiError(res.status, msg);
    }
    if (res.status === 204) return undefined as T;
    return res.json() as Promise<T>;
  }

  const enc = encodeURIComponent;

  return {
    async listCalendars() {
      const items: GCalendar[] = [];
      let pageToken = '';
      do {
        const r = await call<{ items: GCalendar[]; nextPageToken?: string }>('GET', '/users/me/calendarList', { query: pageToken ? { pageToken } : {} });
        items.push(...(r.items ?? []));
        pageToken = r.nextPageToken ?? '';
      } while (pageToken);
      return items;
    },
    async listEvents(calendarId, timeMin, timeMax) {
      const items: GEvent[] = [];
      let pageToken = '';
      do {
        const query: Record<string, string> = { timeMin, timeMax, singleEvents: 'true', maxResults: '2500', orderBy: 'startTime' };
        if (pageToken) query.pageToken = pageToken;
        const r = await call<{ items: GEvent[]; nextPageToken?: string }>('GET', `/calendars/${enc(calendarId)}/events`, { query });
        items.push(...(r.items ?? []));
        pageToken = r.nextPageToken ?? '';
      } while (pageToken);
      return items;
    },
    getEvent: (cal, id) => call('GET', `/calendars/${enc(cal)}/events/${enc(id)}`),
    insertEvent: (cal, body) => call('POST', `/calendars/${enc(cal)}/events`, { body }),
    patchEvent: (cal, id, body, etag) => call('PATCH', `/calendars/${enc(cal)}/events/${enc(id)}`, { body, etag }),
    deleteEvent: (cal, id, etag) => call('DELETE', `/calendars/${enc(cal)}/events/${enc(id)}`, { etag }),
  };
}
