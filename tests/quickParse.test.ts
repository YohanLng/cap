import { describe, expect, it } from 'vitest';
import { parseQuick } from '../src/agenda/quickParse';
import { parisToInstant } from '../src/lib/tz';

const now = parisToInstant('2026-12-03', '10:00'); // jeudi

describe('saisie rapide en français', () => {
  it('« Demain, courses à 18 h »', () => {
    const r = parseQuick('Demain, courses à 18 h', now);
    expect(r).toMatchObject({ title: 'Courses', date: '2026-12-04', startTime: '18:00', endTime: '19:00', allDay: false, missing: [] });
  });
  it('plage horaire et jour de semaine', () => {
    const r = parseQuick('lundi 9h30-10h dentiste', now);
    expect(r).toMatchObject({ title: 'Dentiste', date: '2026-12-07', startTime: '09:30', endTime: '10:00' });
  });
  it('date explicite et journée entière', () => {
    const r = parseQuick('12 décembre toute la journée anniversaire de Léa', now);
    expect(r).toMatchObject({ title: 'Anniversaire de Léa', date: '2026-12-12', allDay: true, missing: [] });
  });
  it('date passée = année suivante', () => {
    expect(parseQuick('1er janvier brunch à midi', now)).toMatchObject({ date: '2027-01-01', startTime: '12:00', title: 'Brunch' });
  });
  it('signale les informations manquantes', () => {
    expect(parseQuick('Appeler le garage', now).missing).toEqual(['date', 'heure']);
    expect(parseQuick('demain', now).missing).toEqual(['titre', 'heure']);
  });
  it('récurrence', () => {
    const r = parseQuick('tous les mardis 19h yoga', now);
    expect(r).toMatchObject({ title: 'Yoga', date: '2026-12-08', startTime: '19:00', recurrence: { freq: 'WEEKLY', interval: 1 } });
  });
  it('format numérique et « de … à … »', () => {
    expect(parseQuick('le 15/12 réunion de 14h à 15h30', now)).toMatchObject({ title: 'Réunion', date: '2026-12-15', startTime: '14:00', endTime: '15:30' });
    expect(parseQuick('dans 3 jours ménage 10:00', now)).toMatchObject({ title: 'Ménage', date: '2026-12-06', startTime: '10:00' });
  });
});
