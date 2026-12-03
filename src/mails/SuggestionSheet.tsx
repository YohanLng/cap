import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarPlus, Link2, Receipt } from 'lucide-react';
import { Sheet } from '../ui/Sheet';
import { Banner, Field } from '../ui/controls';
import { useToast } from '../ui/Toast';
import { SourceBox } from '../ui/SourceBox';
import { all, getSettings } from '../lib/db';
import { useLive } from '../lib/useLive';
import { formatEuros, formatRelativeDay } from '../lib/format';
import { LOCAL_CALENDAR } from '../agenda/sync';
import { proposeForExpense, type ExpenseProposal } from '../budget/reconcile';
import { href, navigate } from '../app/router';
import type { DepenseSuggeree, NatureDepense, RendezVousSuggere, StoredSuggestion } from './schema';
import { applyEventSuggestion, applyExpenseSuggestion, ignoreSuggestion, restoreSuggestion } from './importer';

const NATURE: Record<NatureDepense, string> = {
  facture: 'Facture à payer',
  recu: 'Reçu',
  confirmation_paiement: 'Confirmation de paiement',
  prelevement_annonce: 'Prélèvement annoncé',
  autre: 'Autre',
};

/** Vérifier, corriger puis valider ou ignorer une suggestion issue du bilan Gmail. */
export function SuggestionSheet({ suggestion, onClose }: { suggestion: StoredSuggestion | null; onClose: () => void }) {
  const toast = useToast();
  const [ev, setEv] = useState<RendezVousSuggere | null>(null);
  const [ex, setEx] = useState<DepenseSuggeree | null>(null);
  const [amount, setAmount] = useState('');
  const [calendarId, setCalendarId] = useState('local');
  const [chosen, setChosen] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const ctx = useLive(async () => ({ ops: await all('operations'), recs: await all('recurrings'), cals: [LOCAL_CALENDAR, ...(await all('calendars')).filter((c) => c.writable)] }), ['operations', 'recurrings', 'calendars']);

  useEffect(() => {
    if (!suggestion) return;
    setEv(suggestion.event ? { ...suggestion.event } : null);
    setEx(suggestion.expense ? { ...suggestion.expense } : null);
    setAmount(suggestion.expense?.montant != null ? String(suggestion.expense.montant).replace('.', ',') : '');
    setChosen(undefined);
    setError(null);
    getSettings().then((s) => setCalendarId(s.googleConnectedOnce && s.writeCalendarId ? s.writeCalendarId : 'local'));
  }, [suggestion]);

  const exEdited = useMemo<DepenseSuggeree | null>(() => {
    if (!ex) return null;
    const n = amount.trim() ? Number(amount.replace(/\s/g, '').replace(',', '.')) : NaN;
    return { ...ex, montant: Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null, devise: ex.devise };
  }, [ex, amount]);
  const proposal: ExpenseProposal | null = useMemo(() => (exEdited && ctx ? proposeForExpense(exEdited, ctx.ops, ctx.recs) : null), [exEdited, ctx]);
  const opById = (id: string) => ctx?.ops.find((o) => o.id === id);
  const pending = suggestion?.status === 'pending';

  async function validate() {
    if (!suggestion) return;
    setError(null);
    try {
      if (ev) {
        const e = await applyEventSuggestion(suggestion.key, ev, calendarId);
        toast({ message: 'Rendez-vous ajouté à l’agenda', action: { label: 'Voir', run: () => navigate(href('agenda', { jour: e.allDay ? e.start : undefined, evenement: e.id })) } });
      } else if (exEdited && proposal) {
        if (proposal.action === 'ambiguous' && !chosen && exEdited.montant === null) throw new Error('Complétez le montant.');
        const op = await applyExpenseSuggestion(suggestion.key, exEdited, proposal.action === 'ambiguous' && !chosen ? { action: 'create', status: exEdited.nature === 'confirmation_paiement' ? 'paid' : 'planned', date: exEdited.dateEcheance ?? exEdited.dateOperation ?? new Date().toISOString().slice(0, 10), reason: '' } : proposal, chosen);
        toast({ message: 'Budget mis à jour', action: { label: 'Voir', run: () => navigate(href('budget', { mois: (op.effectiveDate ?? op.plannedDate).slice(0, 7), operation: op.id })) } });
      }
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function ignore() {
    if (!suggestion) return;
    await ignoreSuggestion(suggestion.key);
    onClose();
    toast({ message: 'Suggestion ignorée', action: { label: 'Annuler', run: () => restoreSuggestion(suggestion) } });
  }

  const missing = (ev?.champsManquants ?? ex?.champsManquants ?? []).filter((m) => !(m === 'montant' && exEdited?.montant !== null));
  const ambiguities = ev?.ambiguites ?? ex?.ambiguites ?? [];

  return (
    <Sheet
      open={!!suggestion}
      onClose={onClose}
      title={ev ? 'Rendez-vous détecté' : 'Dépense détectée'}
      labelledBy="sug-sheet-title"
      footer={
        pending ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={ignore}>
              Ignorer
            </button>
            <span className="spacer" />
            <button type="button" className="btn btn-primary" onClick={validate}>
              {ev ? 'Ajouter à l’agenda' : proposal?.action === 'link' ? (proposal.markPaid ? 'Passer au statut payé' : 'Rapprocher') : proposal?.action === 'already' ? 'Rattacher' : proposal?.action === 'ambiguous' && chosen ? 'Rapprocher' : 'Ajouter au budget'}
            </button>
          </>
        ) : undefined
      }
    >
      {suggestion && (
        <div className="stack">
          {!pending && (
            <Banner tone="info" icon={Link2} title={suggestion.status === 'applied' ? `Déjà validée : ${suggestion.applied?.action ?? ''}` : 'Suggestion ignorée'}>
              {suggestion.decidedAt ? `Le ${new Date(suggestion.decidedAt).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}.` : ''} Elle ne sera pas rejouée, même si le rapport est réimporté.
            </Banner>
          )}
          <SourceBox source={(ev ?? ex)?.source} />
          {(missing.length > 0 || ambiguities.length > 0) && (
            <Banner tone="warning" icon={AlertTriangle} title="À vérifier avant de valider">
              {[missing.length ? `À compléter : ${missing.join(', ')}` : '', ...ambiguities].filter(Boolean).join(' · ')}
            </Banner>
          )}
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}

          {ev && (
            <fieldset className="stack" disabled={!pending} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
              <legend className="sr-only">Champs extraits</legend>
              <Field label="Titre">{(id) => <input id={id} className="input" value={ev.titre} onChange={(e) => setEv({ ...ev, titre: e.target.value })} />}</Field>
              <label className="check">
                <input type="checkbox" checked={ev.journeeEntiere} onChange={(e) => setEv({ ...ev, journeeEntiere: e.target.checked })} />
                <span>Journée entière</span>
              </label>
              <div className="form-grid">
                <Field label="Date">{(id) => <input id={id} type="date" className="input" value={ev.date ?? ''} aria-invalid={!ev.date} onChange={(e) => setEv({ ...ev, date: e.target.value || null })} />}</Field>
                {!ev.journeeEntiere && (
                  <div className="form-grid" style={{ gap: 'var(--s-3)' }}>
                    <Field label="Début">{(id) => <input id={id} type="time" className="input" value={ev.heureDebut ?? ''} aria-invalid={!ev.heureDebut} onChange={(e) => setEv({ ...ev, heureDebut: e.target.value || null })} />}</Field>
                    <Field label="Fin">{(id) => <input id={id} type="time" className="input" value={ev.heureFin ?? ''} onChange={(e) => setEv({ ...ev, heureFin: e.target.value || null })} />}</Field>
                  </div>
                )}
              </div>
              <Field label="Lieu">{(id) => <input id={id} className="input" value={ev.lieu ?? ''} onChange={(e) => setEv({ ...ev, lieu: e.target.value || null })} />}</Field>
              <Field label="Agenda">
                {(id) => (
                  <select id={id} className="select" value={calendarId} onChange={(e) => setCalendarId(e.target.value)}>
                    {(ctx?.cals ?? [LOCAL_CALENDAR]).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.summary}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </fieldset>
          )}

          {ex && (
            <fieldset className="stack" disabled={!pending} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
              <legend className="sr-only">Champs extraits</legend>
              <div className="form-grid">
                <Field label="Nature">
                  {(id) => (
                    <select id={id} className="select" value={ex.nature} onChange={(e) => setEx({ ...ex, nature: e.target.value as NatureDepense })}>
                      {(Object.keys(NATURE) as NatureDepense[]).map((n) => (
                        <option key={n} value={n}>
                          {NATURE[n]}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="Montant (€)" hint={ex.devise !== 'EUR' ? `Montant d’origine en ${ex.devise} : saisissez l’équivalent en euros.` : undefined}>
                  {(id, d) => (
                    <div className="amount-input">
                      <input id={id} aria-describedby={d} className="input" inputMode="decimal" value={amount} aria-invalid={exEdited?.montant === null} onChange={(e) => setAmount(e.target.value)} />
                    </div>
                  )}
                </Field>
                <Field label="Marchand" className="full">
                  {(id) => <input id={id} className="input" value={ex.marchand} onChange={(e) => setEx({ ...ex, marchand: e.target.value })} />}
                </Field>
                <Field label="Date de l’opération">{(id) => <input id={id} type="date" className="input" value={ex.dateOperation ?? ''} onChange={(e) => setEx({ ...ex, dateOperation: e.target.value || null })} />}</Field>
                <Field label="Échéance">{(id) => <input id={id} type="date" className="input" value={ex.dateEcheance ?? ''} onChange={(e) => setEx({ ...ex, dateEcheance: e.target.value || null })} />}</Field>
              </div>
              {ex.devise !== 'EUR' && (
                <label className="check">
                  <input type="checkbox" checked={false} onChange={() => setEx({ ...ex, devise: 'EUR' })} />
                  <span>J’ai saisi le montant en euros</span>
                </label>
              )}
              <label className="check">
                <input type="checkbox" checked={ex.abonnement} onChange={(e) => setEx({ ...ex, abonnement: e.target.checked })} />
                <span>Abonnement</span>
              </label>
            </fieldset>
          )}

          {ex && proposal && pending && (
            <div className={`proposal ${proposal.action}`}>
              <span className="proposal-icon" aria-hidden="true">
                {proposal.action === 'create' ? <Receipt /> : proposal.action === 'ambiguous' ? <AlertTriangle /> : <Link2 />}
              </span>
              <div className="stack-sm" style={{ flex: 1, minWidth: 0 }}>
                <strong>
                  {proposal.action === 'create' && (proposal.status === 'paid' ? 'Nouvelle dépense payée' : 'Nouvelle échéance prévue')}
                  {proposal.action === 'link' && (proposal.markPaid ? 'Passer l’opération prévue au statut payé' : 'Rapprocher de l’opération prévue')}
                  {proposal.action === 'already' && 'Rattacher à l’opération existante'}
                  {proposal.action === 'ambiguous' && 'Cas ambigu : à vous de choisir'}
                </strong>
                <span className="small muted">{proposal.reason}</span>
                {(proposal.action === 'link' || proposal.action === 'already') && opById(proposal.opId) && <OpLine op={opById(proposal.opId)!} />}
                {proposal.action === 'ambiguous' && proposal.candidates.length > 0 && (
                  <div className="stack-sm" role="radiogroup" aria-label="Opération à rapprocher">
                    {proposal.candidates.map((id) => (
                      <label key={id} className="check">
                        <input type="radio" name="cand" checked={chosen === id} onChange={() => setChosen(id)} />
                        {opById(id) && <OpLine op={opById(id)!} />}
                      </label>
                    ))}
                    <label className="check">
                      <input type="radio" name="cand" checked={!chosen} onChange={() => setChosen(undefined)} />
                      <span>Aucune : créer une nouvelle opération</span>
                    </label>
                  </div>
                )}
              </div>
            </div>
          )}
          {ev && pending && (
            <div className="proposal create">
              <span className="proposal-icon" aria-hidden="true">
                <CalendarPlus />
              </span>
              <div className="stack-sm">
                <strong>Ajouter à l’agenda</strong>
                <span className="small muted">{ev.date ? formatRelativeDay(ev.date).replace(/\.$/, '') : 'Date à compléter'} · la source restera rattachée au rendez-vous.</span>
              </div>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}

function OpLine({ op }: { op: { label: string; amountCents: number; plannedDate: string; status: string } }) {
  return (
    <span className="op-line">
      <span>{op.label}</span>
      <span className="muted small">
        {formatRelativeDay(op.plannedDate)} · {formatEuros(op.amountCents)} · {op.status === 'planned' ? 'prévu' : 'payé'}
      </span>
    </span>
  );
}
