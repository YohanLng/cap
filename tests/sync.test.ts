import { describe, expect, it } from 'vitest';
import { all, get } from '../src/lib/db';
import { createEvent, deleteEvent, findDuplicates, resolveConflict, syncNow, updateEvent } from '../src/agenda/sync';
import { expandEvents } from '../src/agenda/recurrence';
import { parisToInstant } from '../src/lib/tz';
import type { CalEvent } from '../src/lib/types';
import { FakeGoogle } from './fakeGoogle';

const T = '2026-12-03';
const CAL = 'primary@x';
const mk = (id: string, title: string, time = '18:00'): CalEvent => ({
  id,
  calendarId: CAL,
  title,
  allDay: false,
  start: parisToInstant('2026-12-04', time).toISOString(),
  end: parisToInstant('2026-12-04', '19:00').toISOString(),
  updatedAt: 0,
});

describe('synchronisation Google Agenda', () => {
  it('garde les changements hors connexion et les envoie à la reconnexion, sans doublon', async () => {
    const g = new FakeGoogle();
    g.authOk = false; // jeton expiré
    await createEvent(mk('a1b2c3d4e5f60718293a4b5c6d7e8f90', 'Courses'));
    const r1 = await syncNow(g, T);
    expect(r1.authRequired).toBe(true);
    expect(r1.pending).toBe(1);
    expect((await all('outbox')).length).toBe(1);

    g.authOk = true; // reconnexion
    const r2 = await syncNow(g, T);
    expect(r2.error).toBeUndefined();
    expect(r2.pending).toBe(0);
    expect(g.events.size).toBe(1);
    // Une seule copie locale après relecture
    expect((await all('events')).length).toBe(1);
    expect((await get('events', 'a1b2c3d4e5f60718293a4b5c6d7e8f90'))!.googleId).toBe('a1b2c3d4e5f60718293a4b5c6d7e8f90');
  });

  it('rejouer une création dont la réponse a été perdue ne crée pas de doublon', async () => {
    const g = new FakeGoogle();
    g.loseNextInsertResponse = true;
    await createEvent(mk('0123456789abcdef0123456789abcdef', 'Dentiste'));
    const r1 = await syncNow(g, T);
    expect(r1.error).toBeTruthy();
    expect(r1.pending).toBe(1);
    const r2 = await syncNow(g, T);
    expect(r2.pending).toBe(0);
    expect(g.events.size).toBe(1);
    expect((await all('events')).length).toBe(1);
  });

  it('détecte un conflit et le résout explicitement', async () => {
    const g = new FakeGoogle();
    const id = 'ffffffffffffffffffffffffffffffff';
    await createEvent(mk(id, 'Réunion'));
    await syncNow(g, T);
    // Modifié sur le téléphone…
    g.remoteEdit(id, { summary: 'Réunion (salle B)' });
    // … et ici, hors connexion
    const local = (await get('events', id))!;
    await updateEvent({ ...local, title: 'Réunion déplacée' });
    const r = await syncNow(g, T);
    expect(r.conflicts).toBe(1);
    expect(g.events.get(id)!.summary).toBe('Réunion (salle B)'); // rien n'est écrasé
    expect((await get('events', id))!.title).toBe('Réunion déplacée'); // la version locale est conservée

    await resolveConflict(id, 'local');
    const r2 = await syncNow(g, T);
    expect(r2.conflicts).toBe(0);
    expect(g.events.get(id)!.summary).toBe('Réunion déplacée');
  });

  it('applique les modifications et suppressions faites dans Google', async () => {
    const g = new FakeGoogle();
    await createEvent(mk('11111111111111111111111111111111', 'A'));
    await createEvent(mk('22222222222222222222222222222222', 'B', '09:00'));
    await syncNow(g, T);
    g.remoteEdit('11111111111111111111111111111111', { summary: 'A modifié' });
    g.events.delete('22222222222222222222222222222222');
    await syncNow(g, T);
    const evs = await all('events');
    expect(evs.map((e) => e.title)).toEqual(['A modifié']);
  });

  it('supprime chez Google après une suppression locale', async () => {
    const g = new FakeGoogle();
    const ev = mk('33333333333333333333333333333333', 'À supprimer');
    await createEvent(ev);
    await syncNow(g, T);
    await deleteEvent((await get('events', ev.id))!);
    await syncNow(g, T);
    expect(g.events.size).toBe(0);
  });

  it('créer puis supprimer avant synchronisation n’envoie rien', async () => {
    const g = new FakeGoogle();
    const ev = mk('44444444444444444444444444444444', 'Brouillon');
    await createEvent(ev);
    await deleteEvent(ev);
    await syncNow(g, T);
    expect(g.calls.filter((c) => c !== 'list')).toEqual([]);
  });

  it('repère les doublons visibles', () => {
    const a = { ...mk('a', 'Yoga'), calendarId: 'local' };
    const b = { ...mk('b', 'yoga '), calendarId: CAL };
    expect(findDuplicates(expandEvents([a, b], '2026-12-01', '2026-12-31'))).toHaveLength(1);
  });
});
