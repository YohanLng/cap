import { addDays, addMonths, compareDate, parseDateStr, today } from '../lib/tz';
import type { Operation, Recurring } from '../lib/types';

const MONTHS: Record<string, number> = { monthly: 1, quarterly: 3, yearly: 12 };

/** Dates d'échéance d'une opération récurrente comprises dans [from, to]. */
export function occurrencesBetween(rec: Recurring, from: string, to: string): string[] {
  const out: string[] = [];
  const anchorDay = parseDateStr(rec.startDate).d;
  let date = rec.startDate;
  for (let i = 0; i < 2000; i++) {
    if (compareDate(date, to) > 0) break;
    if (rec.endDate && compareDate(date, rec.endDate) > 0) break;
    if (compareDate(date, from) >= 0) out.push(date);
    date = rec.frequency === 'weekly' ? addDays(rec.startDate, 7 * (i + 1)) : addMonths(rec.startDate, MONTHS[rec.frequency] * (i + 1), anchorDay);
  }
  return out;
}

/**
 * Identifiant déterministe d'une échéance : « <id récurrence>@<date> ».
 * Générer deux fois la même échéance écrit donc le même enregistrement : aucun doublon possible.
 */
export function occurrenceId(recurringId: string, date: string): string {
  return `${recurringId}@${date}`;
}

/** Échéances manquantes à créer pour la période [from, to]. */
export function missingOccurrences(recs: Recurring[], existingIds: Set<string>, from: string, to: string, now = Date.now()): Operation[] {
  const created: Operation[] = [];
  for (const rec of recs) {
    if (!rec.active) continue;
    const skipped = new Set(rec.skippedDates ?? []);
    for (const date of occurrencesBetween(rec, from, to)) {
      const id = occurrenceId(rec.id, date);
      if (existingIds.has(id) || skipped.has(date)) continue;
      created.push({
        id,
        kind: rec.kind,
        label: rec.label,
        amountCents: rec.amountCents,
        category: rec.category,
        plannedDate: date,
        status: 'planned',
        recurringId: rec.id,
        isSubscription: rec.isSubscription,
        createdAt: now,
        updatedAt: now,
        demo: rec.demo,
      });
    }
  }
  return created;
}

/**
 * Après modification d'une récurrence : met à jour les échéances futures encore « prévues ».
 * Les échéances passées ou déjà réglées ne sont jamais modifiées.
 */
export function updatedFutureOccurrences(rec: Recurring, ops: Operation[], ref = today()): Operation[] {
  return ops
    .filter((o) => o.recurringId === rec.id && o.status === 'planned' && compareDate(o.plannedDate, ref) >= 0)
    .map((o) => ({ ...o, label: rec.label, amountCents: rec.amountCents, category: rec.category, kind: rec.kind, isSubscription: rec.isSubscription, updatedAt: Date.now() }));
}

/** Échéances futures à supprimer quand une récurrence est arrêtée ou supprimée. */
export function futurePlannedIds(recId: string, ops: Operation[], ref = today()): string[] {
  return ops.filter((o) => o.recurringId === recId && o.status === 'planned' && compareDate(o.plannedDate, ref) >= 0).map((o) => o.id);
}

export const FREQ_LABEL: Record<Recurring['frequency'], string> = {
  weekly: 'Chaque semaine',
  monthly: 'Chaque mois',
  quarterly: 'Chaque trimestre',
  yearly: 'Chaque année',
};
