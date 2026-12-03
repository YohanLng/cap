import { useMemo, useState } from 'react';
import { AlertTriangle, CalendarDays, CalendarPlus, ChevronRight, Clock3, Inbox, MapPin, MailCheck, Plus, Receipt, Sparkles, Wallet } from 'lucide-react';
import { all, updateSettings } from '../lib/db';
import { useLive } from '../lib/useLive';
import { useNow } from '../lib/useNow';
import { addDays, monthKey, parisParts, today } from '../lib/tz';
import { formatDayLong, formatDuration, formatEuros, formatIn, formatRelativeDay, formatTime, plural } from '../lib/format';
import { instantTime } from '../lib/tz';
import type { EventInstance } from '../lib/types';
import { expandEvents } from '../agenda/recurrence';
import { monthSummary, upcomingPayments, isOverdue } from '../budget/summary';
import { reportStatus } from '../mails/importer';
import { href, Link } from '../app/router';
import { useApp } from '../app/AppState';
import { Banner, EmptyState, PanelHead, Skeleton } from '../ui/controls';
import { CategoryBadge } from '../ui/icons';
import { useToast } from '../ui/Toast';
import { OperationSheet } from '../budget/OperationSheet';
import { EventSheet } from '../agenda/EventSheet';
import { DayRibbon } from './DayRibbon';
import { seedDemo } from '../lib/demo';

function eventTimeLabel(i: EventInstance, date: string): string {
  if (i.allDay) return 'Journée';
  if (i.startDate < date) return 'Suite';
  return formatTime(instantTime(i.start));
}

export default function Today() {
  const now = useNow();
  const t = today(now);
  const toast = useToast();
  const { settings, pendingCount, auth } = useApp();
  const [sheet, setSheet] = useState<'expense' | 'event' | null>(null);

  const data = useLive(
    async () => {
      const [events, calendars, ops, goals, suggestions, reports] = await Promise.all([all('events'), all('calendars'), all('operations'), all('goals'), all('suggestions'), all('reports')]);
      const hidden = new Set(calendars.filter((c) => !c.visible).map((c) => c.id));
      return { events: events.filter((e) => !hidden.has(e.calendarId)), ops, goals, suggestions, reports, colors: new Map(calendars.map((c) => [c.id, c.color])) };
    },
    ['events', 'calendars', 'operations', 'goals', 'suggestions', 'reports'],
  );

  const view = useMemo(() => {
    if (!data) return null;
    const inst = expandEvents(data.events, t, addDays(t, 14));
    const todayList = inst.filter((i) => i.startDate <= t && i.endDate >= t);
    const nowIso = now.toISOString();
    const next = inst.find((i) => !i.allDay && i.end > nowIso);
    const tomorrow = inst.filter((i) => i.startDate <= addDays(t, 1) && i.endDate >= addDays(t, 1));
    const summary = monthSummary(data.ops, data.goals, monthKey(t), t);
    const payments = upcomingPayments(data.ops, t, 14);
    const pending = data.suggestions.filter((s) => s.status === 'pending');
    const status = reportStatus(data.reports, now, settings?.reportHour ?? 18);
    const isEmpty = !data.events.length && !data.ops.length && !data.reports.length;
    return { todayList, next, tomorrow, summary, payments, pending, status, isEmpty };
  }, [data, t, now, settings?.reportHour]);

  const hour = parisParts(now).h;
  const greeting = hour < 5 ? 'Bonne nuit' : hour < 12 ? 'Bonjour' : hour < 18 ? 'Bon après-midi' : 'Bonsoir';

  return (
    <div className="page today">
      <header className="today-head">
        <div>
          <p className="today-greeting">{greeting}</p>
          <h1 className="today-date">{formatDayLong(t)}</h1>
        </div>
        <div className="page-actions hide-mobile">
          <button type="button" className="btn btn-secondary" onClick={() => setSheet('expense')}>
            <Receipt aria-hidden="true" /> Ajouter une dépense
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setSheet('event')}>
            <CalendarPlus aria-hidden="true" /> Ajouter un rendez-vous
          </button>
        </div>
      </header>

      {!view ? (
        <div className="panel">
          <Skeleton lines={4} />
        </div>
      ) : (
        <>
          {view.isEmpty && !settings?.onboarded && (
            <section className="panel welcome" aria-labelledby="welcome-title">
              <div className="welcome-text">
                <h2 id="welcome-title">Votre journée, votre budget et vos mails, au même endroit</h2>
                <p className="muted">
                  Tout est enregistré dans ce navigateur, sur cet appareil. Rien n’est envoyé ailleurs, sauf vers votre Google Agenda si vous le connectez.
                </p>
              </div>
              <div className="row wrap">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={async () => {
                    await seedDemo();
                    await updateSettings({ onboarded: true });
                    toast({ message: 'Exemples ajoutés — retirez-les d’un clic dans Paramètres' });
                  }}
                >
                  <Sparkles aria-hidden="true" /> Explorer avec des exemples
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => updateSettings({ onboarded: true })}>
                  Commencer vide
                </button>
              </div>
            </section>
          )}

          {(pendingCount > 0 && auth !== 'connected') && (
            <Banner tone="warning" icon={AlertTriangle} title={`${plural(pendingCount, 'modification d’agenda attend', 'modifications d’agenda attendent')} d’être envoyée${pendingCount > 1 ? 's' : ''} à Google`} actions={<Link className="btn btn-secondary btn-sm" to={href('agenda', { synchro: '1' })}>Reconnecter Google</Link>}>
              Elles sont conservées sur cet appareil et partiront à la reconnexion.
            </Banner>
          )}

          <section className="panel panel-glass hero" aria-labelledby="next-title">
            <div className="hero-next">
              <h2 id="next-title" className="hero-kicker">
                <Clock3 aria-hidden="true" /> Prochain rendez-vous
              </h2>
              {view.next ? (
                <Link className="next-card" to={href('agenda', { jour: view.next.startDate, evenement: view.next.key })}>
                  <span className="next-time num">{formatTime(instantTime(view.next.start))}</span>
                  <span className="next-body">
                    <span className="next-title">{view.next.event.title}</span>
                    <span className="next-meta">
                      {view.next.start <= now.toISOString() ? (
                        <span className="chip chip-now">En cours</span>
                      ) : (
                        <span className="chip chip-now">{view.next.startDate === t ? formatIn(Math.round((new Date(view.next.start).getTime() - now.getTime()) / 60000)) : formatRelativeDay(view.next.startDate, now)}</span>
                      )}
                      <span className="muted small">{formatDuration(Math.round((new Date(view.next.end).getTime() - new Date(view.next.start).getTime()) / 60000))}</span>
                    </span>
                    {view.next.event.location && (
                      <span className="next-loc small muted">
                        <MapPin aria-hidden="true" /> {view.next.event.location}
                      </span>
                    )}
                  </span>
                  <ChevronRight className="next-chevron" aria-hidden="true" />
                </Link>
              ) : (
                <p className="muted next-none">Aucun rendez-vous prévu dans les deux prochaines semaines.</p>
              )}
            </div>
            <div className="hero-ribbon">
              <DayRibbon instances={view.todayList} now={now} date={t} isToday />
            </div>
          </section>

          <div className="today-grid">
            <div className="today-main">
            <section className="panel today-program" aria-labelledby="program-title">
              <PanelHead
                id="program-title"
                icon={CalendarDays}
                title="Programme du jour"
                action={
                  <Link className="btn btn-ghost btn-sm" to={href('agenda', { jour: t })}>
                    Voir l’agenda
                  </Link>
                }
              />
              {view.todayList.length ? (
                <ul className="list agenda-list">
                  {view.todayList.map((i) => {
                    const past = !i.allDay && i.end <= now.toISOString();
                    const current = !i.allDay && i.start <= now.toISOString() && i.end > now.toISOString();
                    return (
                      <li key={i.key}>
                        <Link className={`list-row event-row${past ? ' past' : ''}${current ? ' current' : ''}`} to={href('agenda', { jour: t, evenement: i.key })}>
                          <span className="event-time num">{eventTimeLabel(i, t)}</span>
                          <span className="event-bar" style={{ background: data!.colors.get(i.event.calendarId) ?? 'var(--accent)' }} aria-hidden="true" />
                          <span className="list-main">
                            <span className="list-title" style={{ display: 'block' }}>
                              {i.event.title}
                            </span>
                            <span className="list-sub" style={{ display: 'block' }}>
                              {i.allDay ? 'Toute la journée' : `${formatTime(instantTime(i.start))} – ${formatTime(instantTime(i.end))}`}
                              {i.event.location ? ` · ${i.event.location}` : ''}
                            </span>
                          </span>
                          {current && <span className="chip chip-now">En cours</span>}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <EmptyState compact icon={CalendarDays} title="Journée libre" action={<button type="button" className="btn btn-secondary btn-sm" onClick={() => setSheet('event')}><Plus aria-hidden="true" /> Ajouter un rendez-vous</button>}>
                  Rien de prévu aujourd’hui.
                </EmptyState>
              )}
              {view.tomorrow.length > 0 && (
                <div className="tomorrow">
                  <span className="small muted">Demain</span>
                  <span className="small">{view.tomorrow.slice(0, 3).map((i) => `${i.allDay ? '' : formatTime(instantTime(i.start)) + ' '}${i.event.title}`).join(' · ')}{view.tomorrow.length > 3 ? ` · +${view.tomorrow.length - 3}` : ''}</span>
                </div>
              )}
            </section>

            <section className="panel" aria-labelledby="gmail-title">
                <PanelHead
                  id="gmail-title"
                  icon={MailCheck}
                  title="À valider depuis Gmail"
                  action={
                    <Link className="btn btn-ghost btn-sm" to={href('mails')}>
                      Mails
                    </Link>
                  }
                />
                {view.status.missing && (
                  <Banner tone="now" icon={Inbox} title={`Bilan de ${settings?.reportHour ?? 18} h non importé`} actions={<Link className="btn btn-secondary btn-sm" to={href('mails', { rattrapage: '1' })}>Préparer le rattrapage</Link>}>
                    {view.status.lastCompleteEnd ? `Dernier bilan complet : ${formatRelativeDay(today(new Date(view.status.lastCompleteEnd)), now).toLowerCase()}.` : 'Aucun bilan importé pour l’instant.'}
                  </Banner>
                )}
                {view.pending.length ? (
                  <ul className="list" style={{ marginTop: view.status.missing ? 'var(--s-3)' : 0 }}>
                    {view.pending.slice(0, 4).map((s) => (
                      <li key={s.key}>
                        <Link className="list-row" to={href('mails', { suggestion: s.key })}>
                          <span className={`sug-icon ${s.kind}`} aria-hidden="true">
                            {s.kind === 'event' ? <CalendarPlus /> : <Receipt />}
                          </span>
                          <span className="list-main">
                            <span className="list-title" style={{ display: 'block' }}>
                              {s.kind === 'event' ? s.event!.titre || 'Rendez-vous' : s.expense!.marchand || 'Dépense'}
                            </span>
                            <span className="list-sub" style={{ display: 'block' }}>
                              {s.kind === 'event' ? (s.event!.date ? formatRelativeDay(s.event!.date, now) : 'Date à préciser') : s.expense!.montant !== null ? formatEuros(Math.round(s.expense!.montant * 100)) : 'Montant à préciser'}
                            </span>
                          </span>
                          {(s.event?.champsManquants.length || s.expense?.champsManquants.length || s.event?.ambiguites.length || s.expense?.ambiguites.length) ? <span className="chip chip-warning">À compléter</span> : <span className="chip chip-accent">Prêt</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : !view.status.missing ? (
                  <EmptyState compact icon={MailCheck} title="Tout est à jour">
                    Aucune suggestion en attente.
                  </EmptyState>
                ) : null}
              </section>
            </div>

            <div className="today-side">
              <section className="panel money" aria-labelledby="left-title">
                <PanelHead
                  id="left-title"
                  icon={Wallet}
                  title="Reste à vivre estimé"
                  action={
                    <Link className="btn btn-ghost btn-sm" to={href('budget')}>
                      Budget
                    </Link>
                  }
                />
                {data!.ops.length ? (
                  <Link className="money-link" to={href('budget')}>
                    <span className={`money-amount num${view.summary.leftCents < 0 ? ' negative' : ''}`}>{formatEuros(view.summary.leftCents, { round: true })}</span>
                    <span className="small muted">jusqu’à la fin du mois</span>
                    <MoneyBar s={view.summary} />
                  </Link>
                ) : (
                  <EmptyState compact icon={Wallet} title="Pas encore de budget" action={<button type="button" className="btn btn-secondary btn-sm" onClick={() => setSheet('expense')}><Plus aria-hidden="true" /> Ajouter une opération</button>}>
                    Ajoutez votre salaire et vos charges pour estimer ce qu’il reste.
                  </EmptyState>
                )}
              </section>

              <section className="panel" aria-labelledby="pay-title">
                <PanelHead id="pay-title" icon={Receipt} title="Paiements à venir" />
                {view.payments.length ? (
                  <ul className="list">
                    {view.payments.slice(0, 5).map((op) => (
                      <li key={op.id}>
                        <Link className="list-row" to={href('budget', { mois: monthKey(op.plannedDate), operation: op.id })}>
                          <CategoryBadge id={op.category} />
                          <span className="list-main">
                            <span className="list-title" style={{ display: 'block' }}>
                              {op.label}
                            </span>
                            <span className="list-sub" style={{ display: 'block' }}>
                              {formatRelativeDay(op.plannedDate, now)}
                            </span>
                          </span>
                          <span className="list-end">
                            <span className="amount-out num">{formatEuros(op.amountCents)}</span>
                            {isOverdue(op, t) && <span className="chip chip-warning">En retard</span>}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState compact icon={Receipt} title="Rien à payer d’ici deux semaines" />
                )}
              </section>

            </div>
          </div>
        </>
      )}

      <button type="button" className="fab" aria-label="Ajouter une dépense" onClick={() => setSheet('expense')}>
        <Plus />
      </button>
      <OperationSheet open={sheet === 'expense'} operation={null} onClose={() => setSheet(null)} />
      <EventSheet open={sheet === 'event'} instance={null} onClose={() => setSheet(null)} />
    </div>
  );
}

/** Barre de composition du reste à vivre : confirmé (plein) / prévu (hachuré). */
function MoneyBar({ s }: { s: ReturnType<typeof monthSummary> }) {
  const income = s.receivedCents + s.expectedIncomeCents || 1;
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / income) * 100))}%`;
  return (
    <span className="money-bar-wrap">
      <span className="money-bar" aria-hidden="true">
        <span className="seg paid" style={{ width: pct(s.paidCents + s.savingsCents) }} />
        <span className="seg upcoming" style={{ width: pct(s.upcomingCents) }} />
      </span>
      <span className="money-legend small">
        <span>
          <i className="sw paid" /> Payé {formatEuros(s.paidCents + s.savingsCents, { round: true })}
        </span>
        <span>
          <i className="sw upcoming" /> À venir {formatEuros(s.upcomingCents, { round: true })}
        </span>
        <span className="muted">sur {formatEuros(s.receivedCents + s.expectedIncomeCents, { round: true })} de revenus</span>
      </span>
    </span>
  );
}

