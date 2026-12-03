import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Sheet } from '../ui/Sheet';
import { Field, Segmented } from '../ui/controls';
import { useToast } from '../ui/Toast';
import { centsToInput, parseEuros } from '../lib/format';
import type { Frequency, Recurring } from '../lib/types';
import { categoriesFor } from './categories';
import { deleteRecurring, newRecurring, saveRecurring } from './actions';
import { FREQ_LABEL } from './recurring';

/** Revenu, charge ou abonnement récurrent : les échéances futures sont générées sans doublon. */
export function RecurringSheet({ open, recurring, onClose }: { open: boolean; recurring: Recurring | null; onClose: () => void }) {
  const toast = useToast();
  const [d, setD] = useState<Recurring>(() => recurring ?? newRecurring());
  const [amount, setAmount] = useState('');
  const [aliases, setAliases] = useState('');
  const [submitted, setSubmitted] = useState(false);
  useEffect(() => {
    if (!open) return;
    const base = recurring ?? newRecurring();
    setD(base);
    setAmount(base.amountCents ? centsToInput(base.amountCents) : '');
    setAliases((base.aliases ?? []).join(', '));
    setSubmitted(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, recurring?.id]);
  const cents = parseEuros(amount);
  const errAmount = cents === null || cents <= 0 ? 'Indiquez un montant supérieur à 0.' : undefined;
  const errLabel = !d.label.trim() ? 'Donnez un nom, par exemple « Loyer ».' : undefined;
  const set = <K extends keyof Recurring>(k: K, v: Recurring[K]) => setD((x) => ({ ...x, [k]: v }));

  async function submit() {
    setSubmitted(true);
    if (errAmount || errLabel) return;
    await saveRecurring({ ...d, label: d.label.trim(), amountCents: cents!, aliases: aliases.split(',').map((s) => s.trim()).filter(Boolean) });
    toast({ message: recurring ? 'Récurrence mise à jour' : 'Récurrence ajoutée' });
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={recurring ? d.label : 'Nouvelle récurrence'}
      labelledBy="rec-sheet-title"
      footer={
        <>
          {recurring && (
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                await deleteRecurring(recurring.id);
                toast({ message: 'Récurrence supprimée (échéances futures retirées)' });
                onClose();
              }}
            >
              <Trash2 aria-hidden="true" /> Supprimer
            </button>
          )}
          <span className="spacer" />
          <button type="submit" form="rec-form" className="btn btn-primary">
            {recurring ? 'Enregistrer' : 'Ajouter'}
          </button>
        </>
      }
    >
      <form id="rec-form" className="stack" noValidate onSubmit={(e) => (e.preventDefault(), submit())}>
        <Segmented
          full
          label="Type"
          value={d.kind}
          onChange={(k) => setD((x) => ({ ...x, kind: k, category: categoriesFor(k)[0].id, isSubscription: k === 'expense' && x.isSubscription }))}
          options={[
            { value: 'expense', label: 'Charge' },
            { value: 'income', label: 'Revenu' },
          ]}
        />
        <Field label="Nom" error={submitted ? errLabel : undefined}>
          {(id, h) => <input id={id} aria-describedby={h} data-autofocus className="input" value={d.label} onChange={(e) => set('label', e.target.value)} />}
        </Field>
        <div className="form-grid">
          <Field label="Montant" error={submitted ? errAmount : undefined}>
            {(id, h) => (
              <div className="amount-input">
                <input id={id} aria-describedby={h} className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" />
              </div>
            )}
          </Field>
          <Field label="Fréquence">
            {(id) => (
              <select id={id} className="select" value={d.frequency} onChange={(e) => set('frequency', e.target.value as Frequency)}>
                {(Object.keys(FREQ_LABEL) as Frequency[]).map((f) => (
                  <option key={f} value={f}>
                    {FREQ_LABEL[f]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Première échéance">
            {(id) => <input id={id} type="date" className="input" value={d.startDate} onChange={(e) => e.target.value && set('startDate', e.target.value)} />}
          </Field>
          <Field label="Fin (facultatif)">
            {(id) => <input id={id} type="date" className="input" value={d.endDate ?? ''} min={d.startDate} onChange={(e) => set('endDate', e.target.value || undefined)} />}
          </Field>
          <Field label="Catégorie" className="full">
            {(id) => (
              <select id={id} className="select" value={d.category} onChange={(e) => set('category', e.target.value)}>
                {categoriesFor(d.kind).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        {d.kind === 'expense' && (
          <label className="check">
            <input type="checkbox" checked={d.isSubscription} onChange={(e) => set('isSubscription', e.target.checked)} />
            <span>Abonnement</span>
          </label>
        )}
        <Field label="Autres noms du marchand" hint="Séparés par des virgules. Aident à rapprocher les reçus Gmail (ex. « Fibrenet, FIBRENET SAS »).">
          {(id, h) => <input id={id} aria-describedby={h} className="input" value={aliases} onChange={(e) => setAliases(e.target.value)} />}
        </Field>
        <label className="check">
          <input type="checkbox" checked={d.active} onChange={(e) => set('active', e.target.checked)} />
          <span>Active (décocher pour arrêter les prochaines échéances)</span>
        </label>
      </form>
    </Sheet>
  );
}
