import { normalize } from '../lib/ids';
import { diffDays, today } from '../lib/tz';
import type { Operation, Recurring } from '../lib/types';
import type { DepenseSuggeree } from '../mails/schema';

/**
 * Rapprochement d'une dépense détectée dans Gmail avec le budget.
 *
 * Règles :
 * - « facture » ou « prélèvement annoncé » : devient une échéance prévue (sauf si elle existe déjà).
 * - « reçu » correspondant à une opération prévue (ex. abonnement) : on propose de la rapprocher
 *   (lien vers la source), SANS changer son statut.
 * - Seule une « confirmation de paiement » peut proposer le passage au statut « payé ».
 * - Plusieurs candidats, montant manquant ou devise étrangère : cas ambigu, choix manuel.
 */
export type ExpenseProposal =
  | { action: 'create'; status: 'planned' | 'paid'; date: string; reason: string }
  | { action: 'link'; opId: string; markPaid: boolean; reason: string }
  | { action: 'already'; opId: string; reason: string }
  | { action: 'ambiguous'; candidates: string[]; reason: string };

const DATE_TOLERANCE_DAYS = 10;

export function amountMatches(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(100, Math.round(b * 0.05));
}

export function merchantMatches(merchant: string, op: Operation, rec?: Recurring): boolean {
  const m = normalize(merchant);
  if (!m) return false;
  const names = [op.label, ...(rec?.aliases ?? []), rec?.label ?? ''].map(normalize).filter(Boolean);
  return names.some((n) => n === m || n.includes(m) || m.includes(n) || sharesWord(n, m));
}

function sharesWord(a: string, b: string): boolean {
  const wa = new Set(a.split(' ').filter((w) => w.length >= 4));
  return b.split(' ').some((w) => w.length >= 4 && wa.has(w));
}

export function findCandidates(s: DepenseSuggeree, ops: Operation[], recs: Recurring[], ref = today()): Operation[] {
  const recById = new Map(recs.map((r) => [r.id, r]));
  const refDate = s.dateOperation ?? s.dateEcheance ?? ref;
  const cents = s.montant !== null ? Math.round(s.montant * 100) : null;
  return ops
    .filter((op) => op.kind === 'expense')
    .filter((op) => merchantMatches(s.marchand, op, op.recurringId ? recById.get(op.recurringId) : undefined))
    .filter((op) => Math.abs(diffDays(op.effectiveDate ?? op.plannedDate, refDate)) <= DATE_TOLERANCE_DAYS)
    .filter((op) => cents === null || amountMatches(cents, op.amountCents))
    .sort((a, b) => Math.abs(diffDays(a.plannedDate, refDate)) - Math.abs(diffDays(b.plannedDate, refDate)));
}

export function proposeForExpense(s: DepenseSuggeree, ops: Operation[], recs: Recurring[], ref = today()): ExpenseProposal {
  if (s.devise !== 'EUR') return { action: 'ambiguous', candidates: [], reason: `Montant en ${s.devise} : indiquez le montant en euros.` };
  if (s.montant === null) return { action: 'ambiguous', candidates: [], reason: 'Montant manquant : complétez-le avant de valider.' };
  const alreadyLinked = ops.find((o) => o.sources?.some((src) => src.mailId && src.mailId === s.source.id));
  if (alreadyLinked) return { action: 'already', opId: alreadyLinked.id, reason: 'Ce mail est déjà rattaché à une opération.' };

  const candidates = findCandidates(s, ops, recs, ref);
  const date = s.dateEcheance ?? s.dateOperation ?? ref;

  if (s.nature === 'facture' || s.nature === 'prelevement_annonce') {
    if (candidates.length === 1) return { action: 'already', opId: candidates[0].id, reason: 'Échéance déjà prévue au budget : la facture y sera rattachée.' };
    if (candidates.length > 1) return { action: 'ambiguous', candidates: candidates.map((c) => c.id), reason: 'Plusieurs échéances correspondent.' };
    return { action: 'create', status: 'planned', date, reason: 'Facture en attente : elle devient une échéance prévue.' };
  }

  if (s.nature === 'recu' || s.nature === 'confirmation_paiement') {
    const isPayment = s.nature === 'confirmation_paiement';
    if (candidates.length > 1) {
      // Un seul candidat au montant exact : on le retient, sinon ambigu.
      const cents = Math.round(s.montant * 100);
      const exact = candidates.filter((c) => c.amountCents === cents);
      if (exact.length !== 1) return { action: 'ambiguous', candidates: candidates.map((c) => c.id), reason: 'Plusieurs opérations correspondent.' };
      candidates.splice(0, candidates.length, exact[0]);
    }
    if (candidates.length === 1) {
      const op = candidates[0];
      if (op.status === 'paid') return { action: 'already', opId: op.id, reason: 'Opération déjà payée : le mail y sera seulement rattaché.' };
      return isPayment
        ? { action: 'link', opId: op.id, markPaid: true, reason: 'Paiement confirmé : l’échéance prévue peut passer au statut payé.' }
        : { action: 'link', opId: op.id, markPaid: false, reason: 'Reçu correspondant à une opération prévue : rapprochement sans changer son statut.' };
    }
    return isPayment
      ? { action: 'create', status: 'paid', date: s.dateOperation ?? date, reason: 'Paiement confirmé sans opération prévue : nouvelle dépense payée.' }
      : { action: 'create', status: 'planned', date: s.dateOperation ?? date, reason: 'Reçu sans opération correspondante : nouvelle dépense à confirmer.' };
  }

  if (candidates.length) return { action: 'ambiguous', candidates: candidates.map((c) => c.id), reason: 'Nature du mail incertaine.' };
  return { action: 'create', status: 'planned', date, reason: 'Nature du mail incertaine : nouvelle dépense prévue à vérifier.' };
}
