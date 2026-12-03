import { all, del, delMany, get, getSettings, put, putMany, updateSettings } from '../lib/db';
import { newId, normalize } from '../lib/ids';
import { addDays, parisToInstant, today } from '../lib/tz';
import type { CalEvent, CalendarInfo, EventInstance, OutboxOp, SyncConflict } from '../lib/types';
import { ApiError, AuthRequiredError, type CalendarApi } from './googleApi';
import { fromGoogle, toGoogle } from './mapping';

/**
 * Synchronisation bidirectionnelle avec Google Agenda.
 *
 * 1. Les modifications locales sont d'abord écrites dans IndexedDB, puis mises en file
 *    d'attente (« outbox »). Elles survivent à la fermeture de l'onglet et à l'expiration du jeton.
 * 2. À chaque synchronisation : on envoie la file (push), puis on relit les agendas (pull).
 * 3. Créations idempotentes : l'identifiant Google est choisi par le dashboard. Si un envoi
 *    est rejoué après une coupure, Google répond 409 « existe déjà » et on n'en crée pas un second.
 * 4. Modifications protégées par l'etag (If-Match) : si l'événement a changé dans Google entre-temps,
 *    on enregistre un conflit à résoudre explicitement au lieu d'écraser.
 */

export const LOCAL_CALENDAR: CalendarInfo = { id: 'local', summary: 'Sur cet appareil', color: '#6B7A73', writable: true, visible: true };

export const SYNC_WINDOW = { pastDays: 60, futureDays: 400 };

// ---------- File d'attente ----------

/** Fusionne une nouvelle modification avec celle déjà en attente pour le même événement. */
export function mergeOp(existing: OutboxOp | undefined, next: OutboxOp): OutboxOp | null {
  if (!existing) return next;
  if (existing.kind === 'create') {
    if (next.kind === 'delete') return null; // jamais envoyé : rien à faire chez Google
    return { ...existing, createdAt: existing.createdAt };
  }
  if (existing.kind === 'update' && next.kind === 'update') return { ...existing, blocked: existing.blocked };
  if (existing.kind === 'update' && next.kind === 'delete') return { ...next, baseEtag: existing.baseEtag, createdAt: existing.createdAt };
  if (existing.kind === 'series-update' && next.kind === 'series-update') return { ...existing, fields: { ...existing.fields, ...next.fields } };
  return next;
}

export async function enqueue(op: OutboxOp): Promise<void> {
  const existing = await get('outbox', op.key);
  const merged = mergeOp(existing, op);
  if (merged) await put('outbox', merged);
  else await del('outbox', op.key);
}

export function isGoogleCalendar(calendarId: string): boolean {
  return calendarId !== 'local';
}

// ---------- Actions sur les événements ----------

export async function createEvent(ev: CalEvent): Promise<void> {
  await put('events', { ...ev, updatedAt: Date.now() });
  if (isGoogleCalendar(ev.calendarId)) {
    await enqueue({ key: ev.id, kind: 'create', calendarId: ev.calendarId, googleId: ev.googleId ?? ev.id, createdAt: Date.now(), attempts: 0 });
  }
}

export async function updateEvent(ev: CalEvent): Promise<void> {
  const before = await get('events', ev.id);
  await put('events', { ...ev, updatedAt: Date.now() });
  if (!isGoogleCalendar(ev.calendarId)) return;
  if (before && !isGoogleCalendar(before.calendarId)) {
    // Déplacé de « Sur cet appareil » vers un agenda Google : c'est une création.
    await enqueue({ key: ev.id, kind: 'create', calendarId: ev.calendarId, googleId: ev.id, createdAt: Date.now(), attempts: 0 });
    return;
  }
  if (!ev.googleId) {
    await enqueue({ key: ev.id, kind: 'create', calendarId: ev.calendarId, googleId: ev.id, createdAt: Date.now(), attempts: 0 });
    return;
  }
  await enqueue({ key: ev.id, kind: 'update', calendarId: ev.calendarId, googleId: ev.googleId, baseEtag: before?.etag ?? ev.etag, createdAt: Date.now(), attempts: 0 });
}

export interface DeletionSnapshot {
  events: CalEvent[];
  ops: OutboxOp[];
  removedOps: string[];
}

export async function deleteEvent(ev: CalEvent): Promise<DeletionSnapshot> {
  const prevOp = await get('outbox', ev.id);
  const snapshot: DeletionSnapshot = { events: [ev], ops: prevOp ? [prevOp] : [], removedOps: [ev.id] };
  await del('events', ev.id);
  if (isGoogleCalendar(ev.calendarId) && ev.googleId) {
    await enqueue({ key: ev.id, kind: 'delete', calendarId: ev.calendarId, googleId: ev.googleId, baseEtag: ev.etag, createdAt: Date.now(), attempts: 0 });
  } else if (prevOp) {
    await del('outbox', ev.id);
  }
  return snapshot;
}

/** Annule une suppression : remet l'événement et la file d'attente dans leur état précédent. */
export async function undoDeletion(s: DeletionSnapshot): Promise<void> {
  await delMany('outbox', s.removedOps);
  await putMany('outbox', s.ops);
  await putMany('events', s.events);
}

/** Modifie titre / lieu / note de toute une série Google. */
export async function updateGoogleSeries(calendarId: string, masterId: string, fields: { title?: string; description?: string; location?: string }): Promise<void> {
  const events = (await all('events')).filter((e) => e.calendarId === calendarId && e.recurringEventId === masterId);
  await putMany('events', events.map((e) => ({ ...e, ...fields, updatedAt: Date.now() })));
  await enqueue({ key: `series:${calendarId}:${masterId}`, kind: 'series-update', calendarId, googleId: masterId, fields, createdAt: Date.now(), attempts: 0 });
}

export async function deleteGoogleSeries(calendarId: string, masterId: string): Promise<DeletionSnapshot> {
  const events = (await all('events')).filter((e) => e.calendarId === calendarId && e.recurringEventId === masterId);
  const key = `series:${calendarId}:${masterId}`;
  const prev = await get('outbox', key);
  await delMany('events', events.map((e) => e.id));
  await put('outbox', { key, kind: 'series-delete', calendarId, googleId: masterId, createdAt: Date.now(), attempts: 0 });
  return { events, ops: prev ? [prev] : [], removedOps: [key] };
}

/** Série locale : détache une occurrence pour la modifier seule. */
export async function detachOccurrence(master: CalEvent, occurrenceDate: string, edited: CalEvent): Promise<void> {
  await updateEvent({ ...master, exdates: [...(master.exdates ?? []), occurrenceDate] });
  await createEvent({ ...edited, id: newId(), googleId: undefined, etag: undefined, recurrence: undefined, exdates: undefined });
}

// ---------- Envoi (push) ----------

export interface SyncReport {
  pushed: number;
  pulled: number;
  conflicts: number;
  pending: number;
  authRequired: boolean;
  error?: string;
}

async function recordConflict(c: SyncConflict, op: OutboxOp): Promise<void> {
  await put('conflicts', c);
  await put('outbox', { ...op, blocked: true, lastError: c.type === 'deleted' ? 'Supprimé dans Google' : 'Modifié dans Google' });
}

export async function pushOutbox(api: CalendarApi): Promise<{ pushed: number; conflicts: number }> {
  const ops = (await all('outbox')).filter((o) => !o.blocked).sort((a, b) => a.createdAt - b.createdAt);
  let pushed = 0;
  let conflicts = 0;
  for (const op of ops) {
    try {
      if (op.kind === 'create') {
        const ev = await get('events', op.key);
        if (!ev) {
          await del('outbox', op.key);
          continue;
        }
        const gid = op.googleId ?? ev.id;
        let g;
        try {
          g = await api.insertEvent(op.calendarId, { ...toGoogle(ev), id: gid });
        } catch (e) {
          // 409 : déjà créé lors d'un envoi précédent dont la réponse a été perdue.
          if (e instanceof ApiError && e.status === 409) g = await api.getEvent(op.calendarId, gid);
          else throw e;
        }
        await put('events', { ...ev, googleId: g.id, etag: g.etag, htmlLink: g.htmlLink });
        await del('outbox', op.key);
      } else if (op.kind === 'update') {
        const ev = await get('events', op.key);
        if (!ev) {
          await del('outbox', op.key);
          continue;
        }
        try {
          const g = await api.patchEvent(op.calendarId, op.googleId!, toGoogle(ev), op.baseEtag);
          await put('events', { ...ev, etag: g.etag, htmlLink: g.htmlLink });
          await del('outbox', op.key);
        } catch (e) {
          if (e instanceof ApiError && e.status === 412) {
            const remote = await api.getEvent(op.calendarId, op.googleId!);
            await recordConflict({ key: op.key, type: 'modified', local: ev, remote: fromGoogle(op.calendarId, remote, ev.id), detectedAt: Date.now() }, op);
            conflicts++;
            continue;
          }
          if (e instanceof ApiError && (e.status === 404 || e.status === 410)) {
            await recordConflict({ key: op.key, type: 'deleted', local: ev, remote: null, detectedAt: Date.now() }, op);
            conflicts++;
            continue;
          }
          throw e;
        }
      } else if (op.kind === 'delete') {
        try {
          await api.deleteEvent(op.calendarId, op.googleId!, op.baseEtag);
        } catch (e) {
          if (e instanceof ApiError && e.status === 412) {
            const remote = await api.getEvent(op.calendarId, op.googleId!);
            await recordConflict({ key: op.key, type: 'modified', local: null, remote: fromGoogle(op.calendarId, remote, op.key), detectedAt: Date.now() }, op);
            conflicts++;
            continue;
          }
          if (!(e instanceof ApiError && (e.status === 404 || e.status === 410))) throw e;
        }
        await del('outbox', op.key);
      } else if (op.kind === 'series-update') {
        const body: Record<string, string> = {};
        if (op.fields?.title !== undefined) body.summary = op.fields.title;
        if (op.fields?.description !== undefined) body.description = op.fields.description;
        if (op.fields?.location !== undefined) body.location = op.fields.location;
        await api.patchEvent(op.calendarId, op.googleId!, body);
        await del('outbox', op.key);
      } else if (op.kind === 'series-delete') {
        try {
          await api.deleteEvent(op.calendarId, op.googleId!);
        } catch (e) {
          if (!(e instanceof ApiError && (e.status === 404 || e.status === 410))) throw e;
        }
        await del('outbox', op.key);
      }
      pushed++;
    } catch (e) {
      if (e instanceof AuthRequiredError) throw e;
      await put('outbox', { ...op, attempts: op.attempts + 1, lastError: e instanceof Error ? e.message : String(e) });
      throw e;
    }
  }
  return { pushed, conflicts };
}

// ---------- Lecture (pull) ----------

export function syncWindow(ref = today()): { timeMin: string; timeMax: string; from: string; to: string } {
  const from = addDays(ref, -SYNC_WINDOW.pastDays);
  const to = addDays(ref, SYNC_WINDOW.futureDays);
  return { from, to, timeMin: parisToInstant(from).toISOString(), timeMax: parisToInstant(to).toISOString() };
}

function startDateOf(ev: CalEvent): string {
  return ev.allDay ? ev.start : new Date(ev.start).toISOString().slice(0, 10);
}

export async function pullCalendars(api: CalendarApi, calendarIds: string[], ref = today()): Promise<number> {
  const win = syncWindow(ref);
  const pendingKeys = new Set((await all('outbox')).map((o) => o.key));
  const allLocal = await all('events');
  let changed = 0;
  for (const calId of calendarIds) {
    const remote = (await api.listEvents(calId, win.timeMin, win.timeMax)).filter((g) => g.status !== 'cancelled');
    const local = allLocal.filter((e) => e.calendarId === calId);
    const byGoogle = new Map(local.filter((e) => e.googleId).map((e) => [e.googleId!, e]));
    const remoteIds = new Set(remote.map((g) => g.id));
    const masters = new Set(remote.map((g) => g.recurringEventId).filter(Boolean) as string[]);
    const toPut: CalEvent[] = [];
    const toDel: string[] = [];
    for (const g of remote) {
      const loc = byGoogle.get(g.id);
      if (loc && pendingKeys.has(loc.id)) continue; // modification locale en attente : on la garde
      if (loc && loc.etag === g.etag) continue;
      toPut.push(fromGoogle(calId, g, loc?.id, loc));
    }
    for (const loc of local) {
      if (!loc.googleId || pendingKeys.has(loc.id)) continue;
      if (loc.recurrence && masters.has(loc.googleId)) {
        toDel.push(loc.id); // série créée ici : Google fournit désormais ses occurrences
        continue;
      }
      if (remoteIds.has(loc.googleId)) continue;
      const d = startDateOf(loc);
      if (d >= win.from && d <= win.to) toDel.push(loc.id); // supprimé dans Google
    }
    await putMany('events', toPut);
    await delMany('events', toDel);
    changed += toPut.length + toDel.length;
  }
  return changed;
}

export async function refreshCalendarList(api: CalendarApi): Promise<CalendarInfo[]> {
  const remote = await api.listCalendars();
  const existing = new Map((await all('calendars')).map((c) => [c.id, c]));
  const list: CalendarInfo[] = remote.map((c) => ({
    id: c.id,
    summary: c.summary,
    color: c.backgroundColor ?? '#4C7BB5',
    primary: c.primary,
    writable: c.accessRole === 'owner' || c.accessRole === 'writer',
    visible: existing.get(c.id)?.visible ?? (c.primary || !!c.selected),
  }));
  await putMany('calendars', list);
  const gone = [...existing.keys()].filter((id) => id !== 'local' && !remote.some((c) => c.id === id));
  await delMany('calendars', gone);
  const settings = await getSettings();
  if (!settings.writeCalendarId || !list.some((c) => c.id === settings.writeCalendarId && c.writable)) {
    const primary = list.find((c) => c.primary && c.writable) ?? list.find((c) => c.writable);
    if (primary) await updateSettings({ writeCalendarId: primary.id });
  }
  return list;
}

/** Synchronisation complète : agendas, envoi de la file, puis relecture. */
export async function syncNow(api: CalendarApi, ref = today()): Promise<SyncReport> {
  const report: SyncReport = { pushed: 0, pulled: 0, conflicts: 0, pending: 0, authRequired: false };
  try {
    const cals = await refreshCalendarList(api);
    const r = await pushOutbox(api);
    report.pushed = r.pushed;
    report.conflicts = r.conflicts;
    report.pulled = await pullCalendars(api, cals.filter((c) => c.visible).map((c) => c.id), ref);
    await updateSettings({ lastSyncAt: Date.now(), lastSyncError: undefined });
  } catch (e) {
    report.authRequired = e instanceof AuthRequiredError;
    report.error = report.authRequired ? 'Connexion Google expirée' : e instanceof Error ? e.message : String(e);
    await updateSettings({ lastSyncError: report.error });
  }
  report.pending = (await all('outbox')).length;
  report.conflicts = (await all('conflicts')).length;
  return report;
}

// ---------- Conflits ----------

export async function resolveConflict(key: string, choice: 'local' | 'remote'): Promise<void> {
  const c = await get('conflicts', key);
  const op = await get('outbox', key);
  if (!c) return;
  if (choice === 'remote') {
    if (c.remote) await put('events', c.remote);
    else await del('events', key);
    await del('outbox', key);
  } else if (op) {
    if (c.type === 'deleted' && c.local) {
      // Recréer l'événement supprimé dans Google, sous un nouvel identifiant.
      const gid = newId();
      await put('events', { ...c.local, googleId: undefined, etag: undefined });
      await put('outbox', { key, kind: 'create', calendarId: op.calendarId, googleId: gid, createdAt: Date.now(), attempts: 0 });
    } else {
      await put('outbox', { ...op, baseEtag: c.remote?.etag, blocked: false, lastError: undefined });
    }
  }
  await del('conflicts', key);
}

// ---------- Doublons ----------

/** Groupes d'occurrences identiques (même titre, même début, même fin) issues d'événements différents. */
export function findDuplicates(instances: EventInstance[]): EventInstance[][] {
  const groups = new Map<string, EventInstance[]>();
  for (const i of instances) {
    const k = `${normalize(i.event.title)}|${i.start}|${i.end}`;
    const g = groups.get(k) ?? [];
    if (!g.some((x) => x.event.id === i.event.id)) g.push(i);
    groups.set(k, g);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}
