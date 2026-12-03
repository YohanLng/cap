import { all, del, delMany, get, put, putMany } from '../lib/db';
import { newId } from '../lib/ids';
import { addMonths, startOfMonth, today } from '../lib/tz';
import type { Operation, Recurring, SavingsGoal } from '../lib/types';
import { futurePlannedIds, missingOccurrences, updatedFutureOccurrences } from './recurring';

/** Crée les échéances récurrentes du mois précédent jusqu'à `monthsAhead` mois à venir. */
export async function ensureRecurringOccurrences(around = today(), monthsAhead = 3): Promise<number> {
  const from = addMonths(startOfMonth(around), -1);
  const to = addMonths(startOfMonth(around), monthsAhead + 1);
  const [recs, ops] = await Promise.all([all('recurrings'), all('operations')]);
  const missing = missingOccurrences(recs, new Set(ops.map((o) => o.id)), from, to);
  await putMany('operations', missing);
  return missing.length;
}

export async function saveOperation(op: Operation): Promise<void> {
  await put('operations', { ...op, updatedAt: Date.now() });
}

export function newOperation(partial: Partial<Operation> = {}): Operation {
  const now = Date.now();
  return {
    id: newId(),
    kind: 'expense',
    label: '',
    amountCents: 0,
    category: 'autre',
    plannedDate: today(),
    status: 'planned',
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

/** Supprime une opération ; pour une échéance récurrente, mémorise la date pour ne pas la recréer. */
export async function deleteOperation(id: string): Promise<Operation | undefined> {
  const op = await get('operations', id);
  if (!op) return undefined;
  if (op.recurringId) {
    const rec = await get('recurrings', op.recurringId);
    if (rec) await put('recurrings', { ...rec, skippedDates: [...new Set([...(rec.skippedDates ?? []), op.plannedDate])] });
  }
  await del('operations', id);
  return op;
}

/** Annule une suppression (bouton « Annuler » du message de confirmation). */
export async function restoreOperation(op: Operation): Promise<void> {
  if (op.recurringId) {
    const rec = await get('recurrings', op.recurringId);
    if (rec) await put('recurrings', { ...rec, skippedDates: (rec.skippedDates ?? []).filter((d) => d !== op.plannedDate) });
  }
  await put('operations', op);
}

export async function markSettled(id: string, effectiveDate = today()): Promise<void> {
  const op = await get('operations', id);
  if (!op) return;
  await saveOperation({ ...op, status: op.kind === 'income' ? 'received' : 'paid', effectiveDate: op.effectiveDate ?? effectiveDate });
}

export async function saveRecurring(rec: Recurring): Promise<void> {
  const next = { ...rec, updatedAt: Date.now() };
  await put('recurrings', next);
  const ops = await all('operations');
  if (!next.active) await delMany('operations', futurePlannedIds(next.id, ops));
  else await putMany('operations', updatedFutureOccurrences(next, ops));
  await ensureRecurringOccurrences();
}

export async function deleteRecurring(id: string): Promise<void> {
  const ops = await all('operations');
  await delMany('operations', futurePlannedIds(id, ops));
  await del('recurrings', id);
}

export function newRecurring(partial: Partial<Recurring> = {}): Recurring {
  const now = Date.now();
  return {
    id: newId(),
    kind: 'expense',
    label: '',
    amountCents: 0,
    category: 'abonnements',
    frequency: 'monthly',
    startDate: today(),
    isSubscription: true,
    active: true,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

export async function saveGoal(goal: SavingsGoal): Promise<void> {
  await put('goals', goal);
}

export async function deleteGoal(id: string): Promise<void> {
  await del('goals', id);
}

export async function addContribution(goalId: string, amountCents: number, date = today()): Promise<void> {
  const g = await get('goals', goalId);
  if (!g) return;
  await put('goals', { ...g, contributions: [...g.contributions, { id: newId(), date, amountCents }] });
}
