import { describe, expect, it } from 'vitest';
import { addMonths, instantDate, instantTime, parisToInstant, weekday } from '../src/lib/tz';
import { expandEvents } from '../src/agenda/recurrence';
import type { CalEvent } from '../src/lib/types';

describe('fuseau Europe/Paris', () => {
  it('convertit l’heure murale en hiver et en été', () => {
    expect(parisToInstant('2026-01-15', '09:00').toISOString()).toBe('2026-01-15T08:00:00.000Z');
    expect(parisToInstant('2026-07-15', '09:00').toISOString()).toBe('2026-07-15T07:00:00.000Z');
  });
  it('gère le passage à l’heure d’été (heure inexistante décalée)', () => {
    // 29 mars 2026 : 02:00 → 03:00
    expect(instantTime(parisToInstant('2026-03-29', '02:30'))).toBe('03:30');
    expect(instantTime(parisToInstant('2026-03-29', '03:30'))).toBe('03:30');
  });
  it('gère le passage à l’heure d’hiver (heure ambiguë = première occurrence)', () => {
    // 25 octobre 2026 : 03:00 → 02:00
    expect(parisToInstant('2026-10-25', '02:30').toISOString()).toBe('2026-10-25T00:30:00.000Z');
  });
  it('donne la date civile à Paris, pas en UTC', () => {
    expect(instantDate('2026-12-31T23:30:00Z')).toBe('2027-01-01');
  });
  it('ajoute des mois en ramenant au dernier jour', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-02-28', 1, 31)).toBe('2026-03-31');
    expect(weekday('2026-12-03')).toBe(3); // jeudi
  });
  it('une série hebdomadaire garde 9 h à travers le changement d’heure', () => {
    const ev: CalEvent = { id: 'a', calendarId: 'local', title: 'Sport', allDay: false, start: parisToInstant('2026-03-22', '09:00').toISOString(), end: parisToInstant('2026-03-22', '10:00').toISOString(), recurrence: { freq: 'WEEKLY', interval: 1, count: 3 }, updatedAt: 0 };
    const inst = expandEvents([ev], '2026-03-01', '2026-04-30');
    expect(inst.map((i) => `${i.startDate} ${instantTime(i.start)}`)).toEqual(['2026-03-22 09:00', '2026-03-29 09:00', '2026-04-05 09:00']);
  });
});
