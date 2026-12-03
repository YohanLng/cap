import { all, get, getSettings, put, putMany } from '../lib/db';
import { newId, normalize, sha256Hex } from '../lib/ids';
import { addDays, instantDate, parisToInstant, today } from '../lib/tz';
import type { CalEvent, Operation, SourceRef } from '../lib/types';
import { createEvent } from '../agenda/sync';
import { guessCategory } from '../budget/categories';
import { newOperation, saveOperation } from '../budget/actions';
import type { ExpenseProposal } from '../budget/reconcile';
import { extractJson, validateReport, type BilanGmail, type DepenseSuggeree, type RendezVousSuggere, type StoredReport, type StoredSuggestion } from './schema';

/** Clé stable d'une suggestion : un même mail produit la même clé d'un rapport à l'autre. */
export function suggestionKey(kind: 'event' | 'expense', s: RendezVousSuggere | DepenseSuggeree): string {
  const src = s.source.id ?? `${normalize(s.source.expediteur ?? '')}|${normalize(s.source.objet ?? '')}|${s.source.date ?? ''}`;
  const what = kind === 'event' ? `${normalize((s as RendezVousSuggere).titre)}|${(s as RendezVousSuggere).date ?? ''}` : `${normalize((s as DepenseSuggeree).marchand)}|${(s as DepenseSuggeree).montant ?? ''}|${(s as DepenseSuggeree).nature}`;
  return `${kind}:${src}:${what}`;
}

export interface ImportPreview {
  ok: true;
  report: BilanGmail;
  id: string;
  hash: string;
  warnings: string[];
  alreadyImported: boolean;
  newSuggestions: number;
  knownSuggestions: number;
}

export type ImportAnalysis = ImportPreview | { ok: false; errors: string[] };

/** Étape 1 : lire, valider et comparer avec l'historique (n'écrit rien). */
export async function analyzeReport(text: string): Promise<ImportAnalysis> {
  let raw: unknown;
  try {
    raw = extractJson(text);
  } catch (e) {
    return { ok: false, errors: [e instanceof SyntaxError ? `JSON invalide : ${e.message}` : (e as Error).message] };
  }
  const v = validateReport(raw);
  if (!v.ok) return v;
  const { report } = v;
  const warnings = [...v.warnings];
  const settings = await getSettings();
  const approved = new Set(settings.approvedAdSenders.map((s) => s.toLowerCase()));
  for (const p of report.publicites) {
    if (p.statut === 'corbeille' && !approved.has(p.adresse)) warnings.push(`${p.adresse} a été mis à la corbeille sans figurer dans votre liste approuvée : vérifiez la corbeille Gmail.`);
  }
  const hash = await sha256Hex(JSON.stringify(report));
  const id = report.rapportId || `empreinte-${hash.slice(0, 16)}`;
  const existing = await all('reports');
  const alreadyImported = existing.some((r) => r.id === id || r.hash === hash);
  const known = new Set((await all('suggestions')).map((s) => s.key));
  const keys = [...report.rendezVousSuggeres.map((s) => suggestionKey('event', s)), ...report.depensesSuggerees.map((s) => suggestionKey('expense', s))];
  const unique = new Set(keys);
  const knownSuggestions = [...unique].filter((k) => known.has(k)).length;
  return { ok: true, report, id, hash, warnings, alreadyImported, newSuggestions: unique.size - knownSuggestions, knownSuggestions };
}

/**
 * Étape 2 : enregistrer dans l'historique.
 * Réimporter un rapport ne crée rien de nouveau ; une suggestion déjà connue (même mail)
 * garde sa décision précédente et n'est jamais rejouée.
 */
export async function saveReport(p: ImportPreview): Promise<{ added: number }> {
  if (p.alreadyImported) return { added: 0 };
  const stored: StoredReport = { id: p.id, hash: p.hash, importedAt: Date.now(), report: p.report, warnings: p.warnings };
  await put('reports', stored);
  const known = new Set((await all('suggestions')).map((s) => s.key));
  const fresh: StoredSuggestion[] = [];
  const now = Date.now();
  for (const s of p.report.rendezVousSuggeres) {
    const key = suggestionKey('event', s);
    if (known.has(key)) continue;
    known.add(key);
    fresh.push({ key, reportId: p.id, kind: 'event', event: s, status: 'pending', firstSeenAt: now });
  }
  for (const s of p.report.depensesSuggerees) {
    const key = suggestionKey('expense', s);
    if (known.has(key)) continue;
    known.add(key);
    fresh.push({ key, reportId: p.id, kind: 'expense', expense: s, status: 'pending', firstSeenAt: now });
  }
  await putMany('suggestions', fresh);
  return { added: fresh.length };
}

function sourceRef(sug: StoredSuggestion): SourceRef {
  const src = (sug.event ?? sug.expense)!.source;
  return {
    kind: 'gmail',
    reportId: sug.reportId,
    suggestionKey: sug.key,
    mailId: src.id,
    mailLink: src.lien,
    label: src.objet ?? src.expediteur ?? 'Mail',
  };
}

async function pendingSuggestion(key: string): Promise<StoredSuggestion> {
  const sug = await get('suggestions', key);
  if (!sug) throw new Error('Suggestion introuvable.');
  if (sug.status !== 'pending') throw new Error('Cette suggestion a déjà été traitée.');
  return sug;
}

/** Valide un rendez-vous (éventuellement corrigé) et le crée dans l'Agenda. */
export async function applyEventSuggestion(key: string, edited: RendezVousSuggere, calendarId: string): Promise<CalEvent> {
  const sug = await pendingSuggestion(key);
  if (!edited.titre || !edited.date || (!edited.journeeEntiere && !edited.heureDebut)) throw new Error('Complétez le titre, la date et l’heure.');
  const allDay = edited.journeeEntiere || !edited.heureDebut;
  let start: string;
  let end: string;
  if (allDay) {
    start = edited.date;
    end = addDays(edited.date, 1);
  } else {
    const s = parisToInstant(edited.date, edited.heureDebut!);
    start = s.toISOString();
    end = edited.heureFin && edited.heureFin > edited.heureDebut! ? parisToInstant(edited.date, edited.heureFin).toISOString() : new Date(s.getTime() + 3600_000).toISOString();
  }
  const ev: CalEvent = {
    id: newId(),
    calendarId,
    title: edited.titre,
    location: edited.lieu ?? undefined,
    description: edited.source.lien ? `Depuis Gmail : ${edited.source.lien}` : undefined,
    allDay,
    start,
    end,
    source: sourceRef(sug),
    updatedAt: Date.now(),
  };
  await createEvent(ev);
  await put('suggestions', { ...sug, event: edited, status: 'applied', decidedAt: Date.now(), applied: { table: 'events', id: ev.id, action: 'Rendez-vous ajouté', at: Date.now() } });
  return ev;
}

/** Valide une dépense selon la proposition choisie (création, rapprochement, passage à payé). */
export async function applyExpenseSuggestion(key: string, edited: DepenseSuggeree, proposal: ExpenseProposal, chosenOpId?: string): Promise<Operation> {
  const sug = await pendingSuggestion(key);
  const ref = sourceRef(sug);
  if (edited.montant === null) throw new Error('Complétez le montant.');
  const cents = Math.round(edited.montant * 100);
  let op: Operation;
  let action: string;
  const targetId = proposal.action === 'ambiguous' ? chosenOpId : proposal.action === 'create' ? undefined : proposal.opId;

  if (targetId) {
    const existing = await get('operations', targetId);
    if (!existing) throw new Error('Opération introuvable.');
    const markPaid = proposal.action === 'link' ? proposal.markPaid : edited.nature === 'confirmation_paiement';
    op = {
      ...existing,
      sources: [...(existing.sources ?? []).filter((s) => s.suggestionKey !== key), ref],
      ...(markPaid && existing.status === 'planned' ? { status: 'paid' as const, effectiveDate: edited.dateOperation ?? today() } : {}),
    };
    action = markPaid && existing.status === 'planned' ? 'Passée au statut payé' : 'Rapprochée de l’opération existante';
  } else {
    const status = proposal.action === 'create' ? proposal.status : edited.nature === 'confirmation_paiement' ? 'paid' : 'planned';
    const date = proposal.action === 'create' ? proposal.date : (edited.dateEcheance ?? edited.dateOperation ?? today());
    op = newOperation({
      kind: 'expense',
      label: edited.marchand,
      amountCents: cents,
      category: guessCategory(`${edited.categorie ?? ''} ${edited.marchand}`, 'expense'),
      plannedDate: date,
      effectiveDate: status === 'paid' ? (edited.dateOperation ?? date) : undefined,
      status,
      isSubscription: edited.abonnement,
      notes: edited.reference ? `Référence : ${edited.reference}` : undefined,
      sources: [ref],
    });
    action = status === 'paid' ? 'Dépense payée ajoutée' : 'Échéance ajoutée';
  }
  await saveOperation(op);
  await put('suggestions', { ...sug, expense: edited, status: 'applied', decidedAt: Date.now(), applied: { table: 'operations', id: op.id, action, at: Date.now() } });
  return op;
}

export async function ignoreSuggestion(key: string): Promise<void> {
  const sug = await pendingSuggestion(key);
  await put('suggestions', { ...sug, status: 'ignored', decidedAt: Date.now() });
}

export async function restoreSuggestion(s: StoredSuggestion): Promise<void> {
  await put('suggestions', s);
}

// ---------------------------------------------------------------------------
// Bilan de 18 h manquant ?
// ---------------------------------------------------------------------------

export interface ReportStatus {
  /** Dernier créneau de 18 h passé (instant ISO). */
  slot: string;
  /** Vrai si aucun rapport complet ne couvre ce créneau. */
  missing: boolean;
  /** Fin du dernier rapport complet. */
  lastCompleteEnd?: string;
  /** Début conseillé pour le prompt de rattrapage. */
  catchUpFrom: string;
}

export function reportStatus(reports: StoredReport[], now = new Date(), hour = 18): ReportStatus {
  const t = today(now);
  const hh = `${String(hour).padStart(2, '0')}:00`;
  let slot = parisToInstant(t, hh);
  if (slot.getTime() > now.getTime()) slot = parisToInstant(addDays(t, -1), hh);
  const complete = reports.filter((r) => r.report.complet).map((r) => r.report.periode.fin).sort((a, b) => Date.parse(b) - Date.parse(a));
  const lastCompleteEnd = complete[0];
  const tolerance = 30 * 60_000;
  const missing = !lastCompleteEnd || Date.parse(lastCompleteEnd) < slot.getTime() - tolerance;
  const defaultFrom = parisToInstant(addDays(instantDate(slot), -1), hh).toISOString();
  return { slot: slot.toISOString(), missing, lastCompleteEnd, catchUpFrom: lastCompleteEnd ? new Date(lastCompleteEnd).toISOString() : defaultFrom };
}
