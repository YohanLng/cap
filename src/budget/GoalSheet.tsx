import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Sheet } from '../ui/Sheet';
import { Field } from '../ui/controls';
import { useToast } from '../ui/Toast';
import { centsToInput, formatDateShort, formatEuros, parseEuros } from '../lib/format';
import { newId } from '../lib/ids';
import type { SavingsGoal } from '../lib/types';
import { deleteGoal, saveGoal } from './actions';

export function GoalSheet({ open, goal, onClose }: { open: boolean; goal: SavingsGoal | null; onClose: () => void }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [deadline, setDeadline] = useState('');
  const [submitted, setSubmitted] = useState(false);
  useEffect(() => {
    if (!open) return;
    setName(goal?.name ?? '');
    setTarget(goal ? centsToInput(goal.targetCents) : '');
    setDeadline(goal?.deadline ?? '');
    setSubmitted(false);
  }, [open, goal]);
  const cents = parseEuros(target);
  const errTarget = cents === null || cents <= 0 ? 'Indiquez un montant cible.' : undefined;
  const errName = !name.trim() ? 'Donnez un nom à l’objectif.' : undefined;

  async function submit() {
    setSubmitted(true);
    if (errTarget || errName) return;
    await saveGoal({ id: goal?.id ?? newId(), name: name.trim(), targetCents: cents!, deadline: deadline || undefined, contributions: goal?.contributions ?? [], createdAt: goal?.createdAt ?? Date.now(), demo: goal?.demo });
    toast({ message: goal ? 'Objectif mis à jour' : 'Objectif créé' });
    onClose();
  }

  async function removeContribution(id: string) {
    if (!goal) return;
    await saveGoal({ ...goal, contributions: goal.contributions.filter((c) => c.id !== id) });
    toast({ message: 'Versement retiré' });
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={goal ? goal.name : 'Nouvel objectif d’épargne'}
      labelledBy="goal-sheet-title"
      footer={
        <>
          {goal && (
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                await deleteGoal(goal.id);
                toast({ message: 'Objectif supprimé' });
                onClose();
              }}
            >
              <Trash2 aria-hidden="true" /> Supprimer
            </button>
          )}
          <span className="spacer" />
          <button type="submit" form="goal-form" className="btn btn-primary">
            {goal ? 'Enregistrer' : 'Créer'}
          </button>
        </>
      }
    >
      <form id="goal-form" className="stack" noValidate onSubmit={(e) => (e.preventDefault(), submit())}>
        <Field label="Nom" error={submitted ? errName : undefined}>
          {(id, h) => <input id={id} aria-describedby={h} data-autofocus className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Vacances, voiture, fonds de sécurité…" />}
        </Field>
        <div className="form-grid">
          <Field label="Montant cible" error={submitted ? errTarget : undefined}>
            {(id, h) => (
              <div className="amount-input">
                <input id={id} aria-describedby={h} className="input" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="0,00" />
              </div>
            )}
          </Field>
          <Field label="Échéance (facultatif)">
            {(id) => <input id={id} type="date" className="input" value={deadline} onChange={(e) => setDeadline(e.target.value)} />}
          </Field>
        </div>
        {goal && goal.contributions.length > 0 && (
          <div className="stack-sm">
            <span className="field-label">Versements</span>
            <ul className="list">
              {[...goal.contributions].reverse().map((c) => (
                <li key={c.id} className="list-row" style={{ minHeight: 48 }}>
                  <span className="list-main">{formatDateShort(c.date)}</span>
                  <span className="num amount-in">{formatEuros(c.amountCents)}</span>
                  <button type="button" className="icon-btn sm" aria-label={`Retirer le versement du ${formatDateShort(c.date)}`} onClick={() => removeContribution(c.id)}>
                    <Trash2 />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </form>
    </Sheet>
  );
}
