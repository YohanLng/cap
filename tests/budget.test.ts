import { describe, expect, it } from 'vitest';
import { all, put } from '../src/lib/db';
import { deleteOperation, ensureRecurringOccurrences, newRecurring, saveRecurring } from '../src/budget/actions';
import { monthSummary } from '../src/budget/summary';
import { occurrencesBetween } from '../src/budget/recurring';
import { proposeForExpense } from '../src/budget/reconcile';
import type { Operation } from '../src/lib/types';
import type { DepenseSuggeree } from '../src/mails/schema';

const op = (p: Partial<Operation>): Operation => ({ id: Math.random().toString(36), kind: 'expense', label: 'x', amountCents: 1000, category: 'autre', plannedDate: '2026-12-10', status: 'planned', createdAt: 0, updatedAt: 0, ...p });

describe('opérations récurrentes', () => {
  it('le 31 de chaque mois devient le dernier jour du mois', () => {
    const rec = newRecurring({ startDate: '2026-01-31', frequency: 'monthly' });
    expect(occurrencesBetween(rec, '2026-01-01', '2026-04-30')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  });
  it('ne crée jamais deux fois la même échéance, ni une échéance supprimée', async () => {
    const rec = newRecurring({ id: 'r1', label: 'Loyer', amountCents: 80000, startDate: '2026-11-05', category: 'logement' });
    await put('recurrings', rec);
    await ensureRecurringOccurrences('2026-12-03');
    await ensureRecurringOccurrences('2026-12-03');
    let ops = await all('operations');
    const ids = ops.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('r1@2026-12-05');
    await deleteOperation('r1@2026-12-05');
    await ensureRecurringOccurrences('2026-12-03');
    ops = await all('operations');
    expect(ops.map((o) => o.id)).not.toContain('r1@2026-12-05');
  });
  it('modifier une récurrence met à jour les échéances futures prévues seulement', async () => {
    const rec = newRecurring({ id: 'r2', label: 'Box', amountCents: 2999, startDate: '2026-10-12' });
    await put('recurrings', rec);
    await ensureRecurringOccurrences();
    await saveRecurring({ ...rec, amountCents: 3499 });
    const ops = (await all('operations')).filter((o) => o.recurringId === 'r2');
    const today = new Date().toISOString().slice(0, 10);
    for (const o of ops) expect(o.amountCents).toBe(o.plannedDate >= today ? 3499 : 2999);
  });
});

describe('reste à vivre', () => {
  it('distingue confirmé et prévu', () => {
    const ops = [
      op({ kind: 'income', amountCents: 250000, status: 'received', plannedDate: '2026-12-01' }),
      op({ kind: 'income', amountCents: 5000, status: 'planned', plannedDate: '2026-12-20' }),
      op({ amountCents: 80000, status: 'paid', plannedDate: '2026-12-05' }),
      op({ amountCents: 20000, status: 'planned', plannedDate: '2026-12-15' }),
      op({ amountCents: 9999, status: 'planned', plannedDate: '2027-01-02' }),
    ];
    const goals = [{ id: 'g', name: 'g', targetCents: 1, contributions: [{ id: 'c', date: '2026-12-02', amountCents: 10000 }], createdAt: 0 }];
    const s = monthSummary(ops, goals, '2026-12', '2026-12-03');
    expect(s).toMatchObject({ receivedCents: 250000, expectedIncomeCents: 5000, paidCents: 80000, upcomingCents: 20000, savingsCents: 10000 });
    expect(s.leftCents).toBe(250000 + 5000 - 80000 - 20000 - 10000);
    expect(s.confirmedBalanceCents).toBe(250000 - 80000 - 10000);
  });
});

describe('rapprochement des reçus', () => {
  const sub = op({ id: 'sub', label: 'CinéFlux', amountCents: 1349, plannedDate: '2026-12-01', isSubscription: true });
  const base: DepenseSuggeree = { source: { id: 'm1' }, nature: 'recu', marchand: 'Cineflux', montant: 13.49, devise: 'EUR', dateOperation: '2026-12-01', dateEcheance: null, categorie: null, abonnement: true, reference: null, confiance: 'haute', champsManquants: [], ambiguites: [] };

  it('un reçu se rapproche de l’abonnement prévu sans le passer à payé', () => {
    expect(proposeForExpense(base, [sub], [], '2026-12-03')).toMatchObject({ action: 'link', opId: 'sub', markPaid: false });
  });
  it('seule une confirmation de paiement propose le statut payé', () => {
    expect(proposeForExpense({ ...base, nature: 'confirmation_paiement' }, [sub], [], '2026-12-03')).toMatchObject({ action: 'link', markPaid: true });
  });
  it('une facture en attente devient une échéance', () => {
    expect(proposeForExpense({ ...base, nature: 'facture', marchand: 'Plombier', dateEcheance: '2026-12-20' }, [sub], [], '2026-12-03')).toMatchObject({ action: 'create', status: 'planned', date: '2026-12-20' });
  });
  it('plusieurs candidats ou montant absent = cas ambigu', () => {
    const dup = op({ id: 'sub2', label: 'CinéFlux', amountCents: 1399, plannedDate: '2026-12-02' });
    expect(proposeForExpense({ ...base, montant: 13.7 }, [sub, dup], [], '2026-12-03').action).toBe('ambiguous');
    expect(proposeForExpense({ ...base, montant: null }, [sub], [], '2026-12-03').action).toBe('ambiguous');
  });
});
