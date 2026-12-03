import { useEffect, useMemo, useState } from 'react';
import { Repeat, Trash2 } from 'lucide-react';
import { Sheet } from '../ui/Sheet';
import { Field, Segmented } from '../ui/controls';
import { useToast } from '../ui/Toast';
import { SourceBox } from '../ui/SourceBox';
import { centsToInput, formatEuros, parseEuros } from '../lib/format';
import { today } from '../lib/tz';
import type { Frequency, Operation, OpKind, Recurring } from '../lib/types';
import { categoriesFor } from './categories';
import { deleteOperation, newOperation, newRecurring, restoreOperation, saveOperation, saveRecurring } from './actions';
import { FREQ_LABEL } from './recurring';
import { get } from '../lib/db';

interface Props {
  open: boolean;
  operation: Operation | null;
  defaults?: Partial<Operation>;
  onClose: () => void;
  onEditRecurring?: (rec: Recurring) => void;
}

/** Ajout et modification d'une dépense ou d'un revenu (avec option « se répète »). */
export function OperationSheet({ open, operation, defaults, onClose, onEditRecurring }: Props) {
  const toast = useToast();
  const isNew = !operation;
  const [draft, setDraft] = useState<Operation>(() => operation ?? newOperation(defaults));
  const [amount, setAmount] = useState('');
  const [repeat, setRepeat] = useState<Frequency | ''>('');
  const [submitted, setSubmitted] = useState(false);
  const [rec, setRec] = useState<Recurring | undefined>();

  useEffect(() => {
    if (!open) return;
    const base = operation ?? newOperation(defaults);
    setDraft(base);
    setAmount(base.amountCents ? centsToInput(base.amountCents) : '');
    setRepeat('');
    setSubmitted(false);
    setRec(undefined);
    if (base.recurringId) get('recurrings', base.recurringId).then(setRec);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, operation?.id]);

  const cents = parseEuros(amount);
  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    if (cents === null || cents <= 0) e.amount = 'Indiquez un montant supérieur à 0, par exemple 12,50.';
    if (!draft.label.trim()) e.label = 'Donnez un libellé, par exemple « Courses ».';
    return e;
  }, [cents, draft.label]);

  const set = <K extends keyof Operation>(k: K, v: Operation[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const setKind = (kind: OpKind) =>
    setDraft((d) => ({
      ...d,
      kind,
      category: categoriesFor(kind).some((c) => c.id === d.category) ? d.category : categoriesFor(kind)[0].id,
      status: d.status === 'planned' ? 'planned' : kind === 'income' ? 'received' : 'paid',
    }));
  const settled = draft.status !== 'planned';

  async function submit() {
    setSubmitted(true);
    if (Object.keys(errors).length) return;
    const op: Operation = { ...draft, label: draft.label.trim(), amountCents: cents!, effectiveDate: settled ? (draft.effectiveDate ?? draft.plannedDate) : undefined };
    if (isNew && repeat) {
      await saveRecurring(newRecurring({ kind: op.kind, label: op.label, amountCents: op.amountCents, category: op.category, frequency: repeat, startDate: op.plannedDate, isSubscription: !!op.isSubscription }));
      toast({ message: `${op.kind === 'income' ? 'Revenu' : 'Dépense'} récurrente ajoutée` });
    } else {
      await saveOperation(op);
      toast({ message: isNew ? (op.kind === 'income' ? 'Revenu ajouté' : 'Dépense ajoutée') : 'Modifications enregistrées' });
    }
    onClose();
  }

  async function remove() {
    const removed = await deleteOperation(draft.id);
    onClose();
    if (removed) toast({ message: 'Opération supprimée', action: { label: 'Annuler', run: () => restoreOperation(removed) } });
  }

  const statusLabel = draft.kind === 'income' ? 'Encaissé' : 'Payé';

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={isNew ? (draft.kind === 'income' ? 'Nouveau revenu' : 'Nouvelle dépense') : draft.label || 'Opération'}
      labelledBy="op-sheet-title"
      footer={
        <>
          {!isNew && (
            <button type="button" className="btn btn-danger" onClick={remove}>
              <Trash2 aria-hidden="true" /> Supprimer
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn btn-secondary hide-mobile" onClick={onClose}>
            Annuler
          </button>
          <button type="submit" form="op-form" className="btn btn-primary">
            {isNew ? 'Ajouter' : 'Enregistrer'}
          </button>
        </>
      }
    >
      <form
        id="op-form"
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Segmented
          full
          label="Type d’opération"
          value={draft.kind}
          onChange={setKind}
          options={[
            { value: 'expense', label: 'Dépense' },
            { value: 'income', label: 'Revenu' },
          ]}
        />
        <Field label="Montant" error={submitted ? errors.amount : undefined}>
          {(id, d) => (
            <div className="amount-input">
              <input id={id} aria-describedby={d} data-autofocus className="input" inputMode="decimal" autoComplete="off" placeholder="0,00" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={submitted && !!errors.amount} />
            </div>
          )}
        </Field>
        <Field label="Libellé" error={submitted ? errors.label : undefined}>
          {(id, d) => <input id={id} aria-describedby={d} className="input" value={draft.label} onChange={(e) => set('label', e.target.value)} placeholder={draft.kind === 'income' ? 'Salaire, remboursement…' : 'Courses, loyer, abonnement…'} aria-invalid={submitted && !!errors.label} />}
        </Field>
        <div className="form-grid">
          <Field label="Catégorie">
            {(id) => (
              <select id={id} className="select" value={draft.category} onChange={(e) => set('category', e.target.value)}>
                {categoriesFor(draft.kind).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Date prévue">
            {(id) => <input id={id} type="date" className="input" value={draft.plannedDate} onChange={(e) => set('plannedDate', e.target.value || today())} />}
          </Field>
        </div>
        <div className="stack-sm">
          <span className="field-label" id="status-label">
            Statut
          </span>
          <Segmented
            full
            label="Statut"
            value={settled ? 'settled' : 'planned'}
            onChange={(v) => setDraft((d) => ({ ...d, status: v === 'planned' ? 'planned' : d.kind === 'income' ? 'received' : 'paid', effectiveDate: v === 'planned' ? undefined : (d.effectiveDate ?? today()) }))}
            options={[
              { value: 'planned', label: 'Prévu' },
              { value: 'settled', label: statusLabel },
            ]}
          />
        </div>
        {settled && (
          <Field label={`Date effective (${statusLabel.toLowerCase()} le)`}>
            {(id) => <input id={id} type="date" className="input" value={draft.effectiveDate ?? ''} onChange={(e) => set('effectiveDate', e.target.value || undefined)} />}
          </Field>
        )}
        {draft.kind === 'expense' && (
          <label className="check">
            <input type="checkbox" checked={!!draft.isSubscription} onChange={(e) => set('isSubscription', e.target.checked)} />
            <span>C’est un abonnement</span>
          </label>
        )}
        {isNew && (
          <Field label="Répétition" hint={repeat ? 'Les échéances suivantes seront créées automatiquement, sans doublon.' : undefined}>
            {(id, d) => (
              <select id={id} aria-describedby={d} className="select" value={repeat} onChange={(e) => setRepeat(e.target.value as Frequency | '')}>
                <option value="">Une seule fois</option>
                {(Object.keys(FREQ_LABEL) as Frequency[]).map((f) => (
                  <option key={f} value={f}>
                    {FREQ_LABEL[f]}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        {rec && (
          <div className="banner info">
            <Repeat aria-hidden="true" />
            <div className="banner-body">
              <span className="banner-title">Échéance de « {rec.label} »</span>
              <span className="small">
                {FREQ_LABEL[rec.frequency]} · {formatEuros(rec.amountCents)}. Modifier ici ne change que cette échéance.
              </span>
              {onEditRecurring && (
                <div className="banner-actions">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEditRecurring(rec)}>
                    Modifier toutes les échéances
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        <Field label="Note">
          {(id) => <textarea id={id} className="textarea" value={draft.notes ?? ''} onChange={(e) => set('notes', e.target.value || undefined)} rows={2} />}
        </Field>
        {draft.sources?.length ? (
          <div className="stack-sm">
            <span className="field-label">Rattaché depuis Gmail</span>
            {draft.sources.map((s) => (
              <SourceBox key={s.suggestionKey} refSource={s} />
            ))}
          </div>
        ) : null}
      </form>
    </Sheet>
  );
}
