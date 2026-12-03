import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Check, ChevronLeft, ChevronRight, Mail, PiggyBank, Plus, Repeat, Table2, Wallet } from 'lucide-react';
import { all } from '../lib/db';
import { useLive } from '../lib/useLive';
import { addMonths, compareDate, monthKey, today } from '../lib/tz';
import { formatDateShort, formatEuros, formatMonth, formatRelativeDay, plural } from '../lib/format';
import type { Operation, Recurring, SavingsGoal } from '../lib/types';
import { expensesByCategory, goalProgress, isOverdue, monthlySeries, monthSummary, opMonth } from '../budget/summary';
import { addContribution, ensureRecurringOccurrences, markSettled } from '../budget/actions';
import { FREQ_LABEL, occurrencesBetween } from '../budget/recurring';
import { CategoryChart, MonthlyChart } from '../budget/Charts';
import { OperationSheet } from '../budget/OperationSheet';
import { RecurringSheet } from '../budget/RecurringSheet';
import { GoalSheet } from '../budget/GoalSheet';
import { category } from '../budget/categories';
import { setQuery, useLocation } from '../app/router';
import { EmptyState, PanelHead, Segmented, Skeleton } from '../ui/controls';
import { CategoryBadge } from '../ui/icons';
import { useToast } from '../ui/Toast';
import { parseEuros } from '../lib/format';

type Tab = 'mois' | 'recurrences' | 'epargne';
type Filter = 'all' | 'expense' | 'income' | 'planned';

export default function Budget() {
  const { query } = useLocation();
  const toast = useToast();
  const t = today();
  const month = /^\d{4}-\d{2}$/.test(query.get('mois') ?? '') ? query.get('mois')! : monthKey(t);
  const tab = (['mois', 'recurrences', 'epargne'].includes(query.get('vue') ?? '') ? query.get('vue') : 'mois') as Tab;
  const opId = query.get('operation');
  const [filter, setFilter] = useState<Filter>('all');
  const [newOp, setNewOp] = useState<Partial<Operation> | null>(null);
  const [recSheet, setRecSheet] = useState<Recurring | null | 'new'>(null);
  const [goalSheet, setGoalSheet] = useState<SavingsGoal | null | 'new'>(null);
  const [showTable, setShowTable] = useState(false);
  const [flashId, setFlashId] = useState<string | null>(null);

  useEffect(() => {
    ensureRecurringOccurrences(month + '-01').catch(console.error);
  }, [month]);

  const data = useLive(async () => ({ ops: await all('operations'), goals: await all('goals'), recs: await all('recurrings') }), ['operations', 'goals', 'recurrings']);

  const view = useMemo(() => {
    if (!data) return null;
    const summary = monthSummary(data.ops, data.goals, month, t);
    const monthOps = data.ops
      .filter((o) => opMonth(o) === month)
      .sort((a, b) => compareDate(b.effectiveDate ?? b.plannedDate, a.effectiveDate ?? a.plannedDate) || b.updatedAt - a.updatedAt);
    return { summary, monthOps, series: monthlySeries(data.ops, month, 6), cats: expensesByCategory(data.ops, month) };
  }, [data, month, t]);

  const filtered = (view?.monthOps ?? []).filter((o) => (filter === 'all' ? true : filter === 'planned' ? o.status === 'planned' : o.kind === filter));
  const editing = opId ? data?.ops.find((o) => o.id === opId) ?? null : null;

  const settle = async (op: Operation) => {
    await markSettled(op.id);
    setFlashId(op.id);
    toast({ message: op.kind === 'income' ? 'Marqué encaissé' : 'Marqué payé', action: { label: 'Annuler', run: () => import('../budget/actions').then((m) => m.saveOperation(op)) } });
  };

  const s = view?.summary;
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">Budget</h1>
          <p className="page-sub">Montants confirmés en plein, prévisions en pointillés.</p>
        </div>
        <div className="page-actions">
          <div className="month-nav" role="group" aria-label="Choisir le mois">
            <button type="button" className="icon-btn" aria-label="Mois précédent" onClick={() => setQuery({ mois: monthKey(addMonths(month + '-01', -1)), operation: undefined })}>
              <ChevronLeft />
            </button>
            <span className="month-label" aria-live="polite">
              {formatMonth(month)}
            </span>
            <button type="button" className="icon-btn" aria-label="Mois suivant" onClick={() => setQuery({ mois: monthKey(addMonths(month + '-01', 1)), operation: undefined })}>
              <ChevronRight />
            </button>
          </div>
          <button type="button" className="btn btn-primary hide-mobile" onClick={() => setNewOp({ plannedDate: month === monthKey(t) ? t : month + '-01' })}>
            <Plus aria-hidden="true" /> Ajouter une opération
          </button>
        </div>
      </header>

      <div className="tabs" role="tablist" aria-label="Sections du budget">
        {(
          [
            ['mois', 'Mois'],
            ['recurrences', 'Récurrences'],
            ['epargne', 'Épargne'],
          ] as const
        ).map(([v, l]) => (
          <button key={v} role="tab" type="button" aria-selected={tab === v} onClick={() => setQuery({ vue: v === 'mois' ? undefined : v }, { replace: true })}>
            {l}
          </button>
        ))}
      </div>

      {!data || !view || !s ? (
        <div className="panel">
          <Skeleton lines={5} />
        </div>
      ) : tab === 'mois' ? (
        <div className="budget-grid" key={month}>
          <section className="panel summary-panel" aria-labelledby="sum-title">
            <PanelHead id="sum-title" icon={Wallet} title="Reste à vivre estimé" />
            <p className={`summary-amount num${s.leftCents < 0 ? ' negative' : ''}`}>{formatEuros(s.leftCents)}</p>
            <dl className="formula" aria-label="Calcul du reste à vivre">
              <div className="f-row confirmed">
                <dt>Revenus encaissés</dt>
                <dd className="num">+ {formatEuros(s.receivedCents)}</dd>
              </div>
              <div className="f-row planned">
                <dt>Revenus à encaisser</dt>
                <dd className="num">+ {formatEuros(s.expectedIncomeCents)}</dd>
              </div>
              <div className="f-row confirmed">
                <dt>Dépenses payées</dt>
                <dd className="num">− {formatEuros(s.paidCents)}</dd>
              </div>
              <div className="f-row planned">
                <dt>
                  Charges à venir
                  {s.overdueCount > 0 && <span className="chip chip-warning">{plural(s.overdueCount, 'en retard', 'en retard')}</span>}
                </dt>
                <dd className="num">− {formatEuros(s.upcomingCents)}</dd>
              </div>
              <div className="f-row confirmed">
                <dt>Versements d’épargne</dt>
                <dd className="num">− {formatEuros(s.savingsCents)}</dd>
              </div>
              <div className="f-row total">
                <dt>Reste à vivre estimé</dt>
                <dd className="num">= {formatEuros(s.leftCents)}</dd>
              </div>
            </dl>
            <p className="small muted formula-note">
              <span className="legend-solid" aria-hidden="true" /> confirmé · <span className="legend-dashed" aria-hidden="true" /> prévision. Solde déjà confirmé : <strong className="num">{formatEuros(s.confirmedBalanceCents)}</strong>.
            </p>
          </section>

          <section className="panel chart-panel" aria-labelledby="evo-title">
            <PanelHead
              id="evo-title"
              icon={BarChart3}
              title="Évolution sur 6 mois"
              action={
                <button type="button" className="btn btn-ghost btn-sm" aria-pressed={showTable} onClick={() => setShowTable((v) => !v)}>
                  <Table2 aria-hidden="true" /> {showTable ? 'Graphiques' : 'Tableau'}
                </button>
              }
            />
            {showTable ? (
              <div className="table-wrap">
                <table className="table">
                  <caption className="sr-only">Revenus et dépenses par mois, confirmés et prévus</caption>
                  <thead>
                    <tr>
                      <th scope="col">Mois</th>
                      <th scope="col">Revenus confirmés</th>
                      <th scope="col">Revenus prévus</th>
                      <th scope="col">Dépenses confirmées</th>
                      <th scope="col">Dépenses prévues</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.series.map((m) => (
                      <tr key={m.month}>
                        <th scope="row">{formatMonth(m.month)}</th>
                        <td>{formatEuros(m.incomeConfirmed)}</td>
                        <td>{formatEuros(m.incomePlanned)}</td>
                        <td>{formatEuros(m.expenseConfirmed)}</td>
                        <td>{formatEuros(m.expensePlanned)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <>
                <div className="chart-legend">
                  <span>
                    <i className="sw" style={{ background: 'var(--chart-in)' }} /> Revenus
                  </span>
                  <span>
                    <i className="sw" style={{ background: 'var(--chart-out)' }} /> Dépenses
                  </span>
                  <span>
                    <i className="sw hatch-out" /> Prévu
                  </span>
                </div>
                <MonthlyChart data={view.series} current={month} />
              </>
            )}
          </section>

          <section className="panel" aria-labelledby="cat-title">
            <PanelHead id="cat-title" title="Dépenses par catégorie" />
            {view.cats.length ? (
              showTable ? (
                <div className="table-wrap">
                  <table className="table">
                    <caption className="sr-only">Dépenses du mois par catégorie</caption>
                    <thead>
                      <tr>
                        <th scope="col">Catégorie</th>
                        <th scope="col">Confirmé</th>
                        <th scope="col">Prévu</th>
                        <th scope="col">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {view.cats.map((c) => (
                        <tr key={c.id}>
                          <th scope="row">{c.label}</th>
                          <td>{formatEuros(c.confirmed)}</td>
                          <td>{formatEuros(c.planned)}</td>
                          <td>{formatEuros(c.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <CategoryChart data={view.cats} />
              )
            ) : (
              <EmptyState compact icon={BarChart3} title="Aucune dépense ce mois-ci" />
            )}
          </section>

          <section className="panel ops-panel" aria-labelledby="ops-title">
            <PanelHead
              id="ops-title"
              title="Opérations du mois"
              action={
                <Segmented
                  label="Filtrer les opérations"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: 'all', label: 'Tout' },
                    { value: 'expense', label: 'Dépenses' },
                    { value: 'income', label: 'Revenus' },
                    { value: 'planned', label: 'Prévu' },
                  ]}
                />
              }
            />
            {filtered.length ? (
              <ul className="list">
                {filtered.map((op) => (
                  <li key={op.id} className={flashId === op.id ? 'flash' : undefined} onAnimationEnd={() => setFlashId(null)}>
                    <div className="op-row">
                      <button type="button" className="list-row" onClick={() => setQuery({ operation: op.id })}>
                        <CategoryBadge id={op.category} />
                        <span className="list-main">
                          <span className="list-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{op.label}</span>
                            {op.recurringId && <Repeat size={14} aria-label="récurrent" className="muted" style={{ flex: 'none' }} />}
                            {op.sources?.length ? <Mail size={14} aria-label="rattaché à un mail" className="muted" style={{ flex: 'none' }} /> : null}
                          </span>
                          <span className="list-sub" style={{ display: 'block' }}>
                            {category(op.category).label} · {formatRelativeDay(op.effectiveDate ?? op.plannedDate)}
                          </span>
                        </span>
                        <span className="list-end">
                          <span className={`num ${op.status === 'planned' ? 'amount-planned' : op.kind === 'income' ? 'amount-in' : 'amount-out'}`}>
                            {op.kind === 'income' ? '+' : '−'} {formatEuros(op.amountCents)}
                          </span>
                          {op.status === 'planned' ? <span className={`chip ${isOverdue(op, t) ? 'chip-warning' : 'chip-planned'}`}>{isOverdue(op, t) ? 'En retard' : 'Prévu'}</span> : <span className="chip chip-positive">{op.kind === 'income' ? 'Encaissé' : 'Payé'}</span>}
                        </span>
                      </button>
                      {op.status === 'planned' && (
                        <button type="button" className="icon-btn settle-btn" onClick={() => settle(op)} aria-label={`Marquer « ${op.label} » comme ${op.kind === 'income' ? 'encaissé' : 'payé'}`} title={op.kind === 'income' ? 'Marquer encaissé' : 'Marquer payé'}>
                          <Check />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState compact icon={Wallet} title={view.monthOps.length ? 'Aucune opération pour ce filtre' : 'Aucune opération ce mois-ci'} action={<button type="button" className="btn btn-secondary btn-sm" onClick={() => setNewOp({ plannedDate: month === monthKey(t) ? t : month + '-01' })}><Plus aria-hidden="true" /> Ajouter une opération</button>} />
            )}
          </section>
        </div>
      ) : tab === 'recurrences' ? (
        <RecurringList recs={data.recs} onOpen={(r) => setRecSheet(r)} onNew={() => setRecSheet('new')} />
      ) : (
        <Goals goals={data.goals} onOpen={(g) => setGoalSheet(g)} onNew={() => setGoalSheet('new')} />
      )}

      <button type="button" className="fab" aria-label="Ajouter une opération" onClick={() => (tab === 'recurrences' ? setRecSheet('new') : tab === 'epargne' ? setGoalSheet('new') : setNewOp({ plannedDate: month === monthKey(t) ? t : month + '-01' }))}>
        <Plus />
      </button>

      <OperationSheet
        open={!!newOp || !!editing}
        operation={editing}
        defaults={newOp ?? undefined}
        onClose={() => {
          setNewOp(null);
          if (opId) setQuery({ operation: undefined }, { replace: true });
        }}
        onEditRecurring={(r) => {
          setQuery({ operation: undefined }, { replace: true });
          setRecSheet(r);
        }}
      />
      <RecurringSheet open={recSheet !== null} recurring={recSheet === 'new' ? null : recSheet} onClose={() => setRecSheet(null)} />
      <GoalSheet open={goalSheet !== null} goal={goalSheet === 'new' ? null : goalSheet} onClose={() => setGoalSheet(null)} />
    </div>
  );
}

function RecurringList({ recs, onOpen, onNew }: { recs: Recurring[]; onOpen: (r: Recurring) => void; onNew: () => void }) {
  const t = today();
  const next = (r: Recurring) => occurrencesBetween(r, t, addMonths(t, 13)).find((d) => !(r.skippedDates ?? []).includes(d));
  const groups: [string, Recurring[]][] = [
    ['Revenus', recs.filter((r) => r.kind === 'income')],
    ['Abonnements', recs.filter((r) => r.kind === 'expense' && r.isSubscription)],
    ['Charges', recs.filter((r) => r.kind === 'expense' && !r.isSubscription)],
  ];
  const monthlyCost = recs.filter((r) => r.active && r.kind === 'expense').reduce((s, r) => s + r.amountCents * ({ weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 } as const)[r.frequency], 0);
  if (!recs.length)
    return (
      <div className="panel">
        <EmptyState icon={Repeat} title="Aucune opération récurrente" action={<button type="button" className="btn btn-primary" onClick={onNew}><Plus aria-hidden="true" /> Ajouter une récurrence</button>}>
          Salaire, loyer, abonnements : leurs échéances seront créées chaque mois, sans doublon.
        </EmptyState>
      </div>
    );
  return (
    <div className="stack">
      <div className="row wrap" style={{ justifyContent: 'space-between' }}>
        <p className="muted">
          Charges récurrentes : environ <strong className="num">{formatEuros(Math.round(monthlyCost), { round: true })}</strong> par mois.
        </p>
        <button type="button" className="btn btn-secondary hide-mobile" onClick={onNew}>
          <Plus aria-hidden="true" /> Ajouter une récurrence
        </button>
      </div>
      {groups
        .filter(([, list]) => list.length)
        .map(([title, list]) => (
          <section key={title} className="panel" aria-label={title}>
            <PanelHead title={title} />
            <ul className="list">
              {list.map((r) => {
                const n = next(r);
                return (
                  <li key={r.id}>
                    <button type="button" className="list-row" onClick={() => onOpen(r)}>
                      <CategoryBadge id={r.category} />
                      <span className="list-main">
                        <span className="list-title" style={{ display: 'block' }}>
                          {r.label}
                        </span>
                        <span className="list-sub" style={{ display: 'block' }}>
                          {FREQ_LABEL[r.frequency]} · {r.active ? (n ? `prochaine le ${formatDateShort(n, false)}` : 'terminée') : 'arrêtée'}
                        </span>
                      </span>
                      <span className={`num ${r.kind === 'income' ? 'amount-in' : 'amount-out'}`}>{formatEuros(r.amountCents)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
    </div>
  );
}

function Goals({ goals, onOpen, onNew }: { goals: SavingsGoal[]; onOpen: (g: SavingsGoal) => void; onNew: () => void }) {
  const toast = useToast();
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  if (!goals.length)
    return (
      <div className="panel">
        <EmptyState icon={PiggyBank} title="Aucun objectif d’épargne" action={<button type="button" className="btn btn-primary" onClick={onNew}><Plus aria-hidden="true" /> Créer un objectif</button>}>
          Fixez un montant cible et suivez vos versements.
        </EmptyState>
      </div>
    );
  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-secondary hide-mobile" onClick={onNew}>
          <Plus aria-hidden="true" /> Créer un objectif
        </button>
      </div>
      <div className="goals-grid">
        {goals.map((g) => {
          const p = goalProgress(g);
          return (
            <section key={g.id} className="panel goal" aria-labelledby={`goal-${g.id}`}>
              <button type="button" className="goal-head" onClick={() => onOpen(g)}>
                <span>
                  <span className="goal-name" id={`goal-${g.id}`}>
                    {g.name}
                  </span>
                  <span className="small muted">{g.deadline ? `Échéance : ${formatDateShort(g.deadline)}` : 'Sans échéance'}</span>
                </span>
                <ChevronRight aria-hidden="true" className="muted" />
              </button>
              <p className="goal-amounts">
                <span className="num goal-saved">{formatEuros(p.savedCents, { round: true })}</span>
                <span className="muted"> sur {formatEuros(g.targetCents, { round: true })}</span>
              </p>
              <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.ratio * 100)} aria-label={`Progression ${g.name}`}>
                <span style={{ transform: `scaleX(${p.ratio})` }} />
              </div>
              <p className="small muted">{p.remainingCents ? `Encore ${formatEuros(p.remainingCents, { round: true })} · ${Math.round(p.ratio * 100)} %` : 'Objectif atteint'}</p>
              <form
                className="contrib"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const c = parseEuros(amounts[g.id] ?? '');
                  if (!c || c <= 0) {
                    toast({ message: 'Indiquez un montant de versement', tone: 'error' });
                    return;
                  }
                  await addContribution(g.id, c);
                  setAmounts((a) => ({ ...a, [g.id]: '' }));
                  toast({ message: `Versement de ${formatEuros(c)} ajouté` });
                }}
              >
                <label className="sr-only" htmlFor={`c-${g.id}`}>
                  Montant du versement pour {g.name}
                </label>
                <div className="amount-input" style={{ flex: 1 }}>
                  <input id={`c-${g.id}`} className="input" inputMode="decimal" placeholder="Versement" value={amounts[g.id] ?? ''} onChange={(e) => setAmounts((a) => ({ ...a, [g.id]: e.target.value }))} />
                </div>
                <button type="submit" className="btn btn-secondary">
                  Verser
                </button>
              </form>
            </section>
          );
        })}
      </div>
    </div>
  );
}
