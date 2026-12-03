import { addMonths, compareDate, monthKey, today } from '../lib/tz';
import type { Operation, SavingsGoal } from '../lib/types';
import { category } from './categories';

/** Mois auquel une opération est rattachée : date effective si elle existe, sinon date prévue. */
export function opMonth(op: Operation): string {
  return monthKey(op.effectiveDate ?? op.plannedDate);
}

export function isConfirmed(op: Operation): boolean {
  return op.status !== 'planned';
}

export function isOverdue(op: Operation, ref = today()): boolean {
  return op.status === 'planned' && compareDate(op.plannedDate, ref) < 0;
}

export interface MonthSummary {
  month: string;
  /** Revenus encaissés (confirmés). */
  receivedCents: number;
  /** Revenus prévus, pas encore encaissés. */
  expectedIncomeCents: number;
  /** Dépenses payées (confirmées). */
  paidCents: number;
  /** Charges à venir (prévues, y compris en retard). */
  upcomingCents: number;
  /** Versements d'épargne du mois. */
  savingsCents: number;
  /** Reste à vivre estimé = encaissé + à encaisser − payé − à venir − épargne. */
  leftCents: number;
  /** Partie confirmée seulement : encaissé − payé − épargne. */
  confirmedBalanceCents: number;
  overdueCount: number;
}

export function monthSummary(ops: Operation[], goals: SavingsGoal[], month: string, ref = today()): MonthSummary {
  let receivedCents = 0;
  let expectedIncomeCents = 0;
  let paidCents = 0;
  let upcomingCents = 0;
  let overdueCount = 0;
  for (const op of ops) {
    if (opMonth(op) !== month) continue;
    if (op.kind === 'income') {
      if (op.status === 'received') receivedCents += op.amountCents;
      else expectedIncomeCents += op.amountCents;
    } else {
      if (op.status === 'paid') paidCents += op.amountCents;
      else {
        upcomingCents += op.amountCents;
        if (isOverdue(op, ref)) overdueCount++;
      }
    }
  }
  let savingsCents = 0;
  for (const g of goals) for (const c of g.contributions) if (monthKey(c.date) === month) savingsCents += c.amountCents;
  const leftCents = receivedCents + expectedIncomeCents - paidCents - upcomingCents - savingsCents;
  return {
    month,
    receivedCents,
    expectedIncomeCents,
    paidCents,
    upcomingCents,
    savingsCents,
    leftCents,
    confirmedBalanceCents: receivedCents - paidCents - savingsCents,
    overdueCount,
  };
}

export interface MonthBar {
  month: string;
  incomeConfirmed: number;
  incomePlanned: number;
  expenseConfirmed: number;
  expensePlanned: number;
}

/** Série pour le graphique d'évolution : `count` mois se terminant par `lastMonth`. */
export function monthlySeries(ops: Operation[], lastMonth: string, count = 6): MonthBar[] {
  const months = Array.from({ length: count }, (_, i) => monthKey(addMonths(lastMonth + '-01', i - count + 1)));
  const map = new Map(months.map((m) => [m, { month: m, incomeConfirmed: 0, incomePlanned: 0, expenseConfirmed: 0, expensePlanned: 0 }]));
  for (const op of ops) {
    const bar = map.get(opMonth(op));
    if (!bar) continue;
    const conf = isConfirmed(op);
    if (op.kind === 'income') conf ? (bar.incomeConfirmed += op.amountCents) : (bar.incomePlanned += op.amountCents);
    else conf ? (bar.expenseConfirmed += op.amountCents) : (bar.expensePlanned += op.amountCents);
  }
  return months.map((m) => map.get(m)!);
}

export interface CategoryTotal {
  id: string;
  label: string;
  hue: number;
  confirmed: number;
  planned: number;
  total: number;
}

/** Dépenses du mois par catégorie, triées de la plus grosse à la plus petite. */
export function expensesByCategory(ops: Operation[], month: string): CategoryTotal[] {
  const map = new Map<string, CategoryTotal>();
  for (const op of ops) {
    if (op.kind !== 'expense' || opMonth(op) !== month) continue;
    const c = category(op.category);
    const row = map.get(c.id) ?? { id: c.id, label: c.label, hue: c.hue, confirmed: 0, planned: 0, total: 0 };
    if (isConfirmed(op)) row.confirmed += op.amountCents;
    else row.planned += op.amountCents;
    row.total += op.amountCents;
    map.set(c.id, row);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export function goalProgress(goal: SavingsGoal): { savedCents: number; ratio: number; remainingCents: number } {
  const savedCents = goal.contributions.reduce((s, c) => s + c.amountCents, 0);
  return {
    savedCents,
    ratio: goal.targetCents > 0 ? Math.min(1, savedCents / goal.targetCents) : 0,
    remainingCents: Math.max(0, goal.targetCents - savedCents),
  };
}

/** Paiements prévus dans les `days` prochains jours (et ceux en retard). */
export function upcomingPayments(ops: Operation[], ref = today(), days = 14): Operation[] {
  const limit = addDaysStr(ref, days);
  return ops
    .filter((o) => o.kind === 'expense' && o.status === 'planned' && compareDate(o.plannedDate, limit) <= 0)
    .sort((a, b) => compareDate(a.plannedDate, b.plannedDate) || b.amountCents - a.amountCents);
}

function addDaysStr(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
