import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, CloudOff, Plus, Repeat, RefreshCw } from 'lucide-react';
import { all } from '../lib/db';
import { useLive } from '../lib/useLive';
import { useNow } from '../lib/useNow';
import { MOBILE, useMedia } from '../lib/useMedia';
import { addDays, addMonths, instantMinutes, instantTime, isDateStr, minutesToTime, monthKey, parisToInstant, startOfMonth, startOfWeek, today, weekday } from '../lib/tz';
import { formatDayLong, formatMonth, formatRelativeDay, formatTime, formatWeekdayShort, plural } from '../lib/format';
import type { CalEvent, EventInstance } from '../lib/types';
import { expandEvents } from '../agenda/recurrence';
import { detachOccurrence, updateEvent } from '../agenda/sync';
import { EventSheet } from '../agenda/EventSheet';
import { SyncSheet } from '../agenda/SyncSheet';
import { setQuery, useLocation } from '../app/router';
import { useApp } from '../app/AppState';
import { Banner, EmptyState, Segmented, Skeleton } from '../ui/controls';
import { useToast } from '../ui/Toast';

type View = 'jour' | 'semaine' | 'mois';
const HOUR_PX = 48;
const SNAP = 15;

export default function Agenda() {
  const { query } = useLocation();
  const isMobile = useMedia(MOBILE);
  const now = useNow();
  const t = today(now);
  const { auth, pendingCount, conflictCount, settings, connect } = useApp();
  const toast = useToast();
  const date = isDateStr(query.get('jour')) ? query.get('jour')! : t;
  const view = ((['jour', 'semaine', 'mois'] as View[]).includes(query.get('vue') as View) ? query.get('vue') : isMobile ? 'jour' : 'semaine') as View;
  const evKey = query.get('evenement');
  const [creating, setCreating] = useState<{ date: string; time?: string } | null>(null);

  const range = useMemo(() => {
    if (view === 'jour') return { from: addDays(date, -7), to: addDays(date, 7) };
    if (view === 'semaine') return { from: startOfWeek(date), to: addDays(startOfWeek(date), 6) };
    const first = startOfWeek(startOfMonth(date));
    return { from: first, to: addDays(first, 41) };
  }, [view, date]);

  const data = useLive(
    async () => {
      const [events, calendars] = await Promise.all([all('events'), all('calendars')]);
      const hidden = new Set(calendars.filter((c) => !c.visible).map((c) => c.id));
      return { events: events.filter((e) => !hidden.has(e.calendarId)), colors: new Map(calendars.map((c) => [c.id, c.color])) };
    },
    ['events', 'calendars'],
  );
  const instances = useMemo(() => (data ? expandEvents(data.events, range.from, range.to) : []), [data, range]);
  const colorOf = (e: CalEvent) => data?.colors.get(e.calendarId) ?? 'var(--accent)';

  // Panneau de détail ouvert depuis l'URL (liens depuis Aujourd'hui, Mails…)
  const selected = useMemo(() => {
    if (!evKey || !data) return null;
    return instances.find((i) => i.key === evKey) ?? expandEvents(data.events, addDays(date, -400), addDays(date, 400)).find((i) => i.key === evKey) ?? null;
  }, [evKey, instances, data, date]);

  const go = (d: string, v: View = view) => setQuery({ jour: d === t ? undefined : d, vue: v === (isMobile ? 'jour' : 'semaine') ? undefined : v, evenement: undefined });
  const step = (dir: number) => go(view === 'jour' ? addDays(date, dir) : view === 'semaine' ? addDays(date, dir * 7) : addMonths(startOfMonth(date), dir));
  const open = (i: EventInstance) => setQuery({ evenement: i.key, jour: i.startDate === t ? undefined : i.startDate });

  async function move(i: EventInstance, days: number, minutes: number) {
    const e = i.event;
    const before = e;
    let start: string;
    let end: string;
    if (i.allDay) {
      start = addDays(i.start, days);
      end = addDays(i.end, days);
    } else {
      const d = addDays(i.startDate, days);
      const m = instantMinutes(i.start) + minutes;
      const dayShift = Math.floor(m / 1440);
      const s = parisToInstant(addDays(d, dayShift), minutesToTime(m - dayShift * 1440));
      start = s.toISOString();
      end = new Date(s.getTime() + (new Date(i.end).getTime() - new Date(i.start).getTime())).toISOString();
    }
    if (e.recurrence && i.occurrenceDate) await detachOccurrence(e, i.occurrenceDate, { ...e, start, end });
    else await updateEvent({ ...e, start, end });
    const label = i.allDay ? formatRelativeDay(start) : `${formatRelativeDay(addDays(i.startDate, days)).toLowerCase()}, ${formatTime(instantTime(start))}`;
    toast({ message: `Déplacé : ${label}`, action: e.recurrence ? undefined : { label: 'Annuler', run: () => updateEvent(before) } });
  }

  const title = view === 'mois' ? formatMonth(monthKey(date)) : view === 'semaine' ? weekTitle(startOfWeek(date)) : capitalize(formatDayLong(date));

  return (
    <div className="page agenda">
      <header className="page-head">
        <div>
          <h1 className="page-title">Agenda</h1>
          <p className="page-sub" aria-live="polite">
            {title}
          </p>
        </div>
        <div className="page-actions agenda-actions">
          <Segmented
            label="Vue"
            value={view}
            onChange={(v) => go(date, v)}
            options={[
              { value: 'jour', label: 'Jour' },
              { value: 'semaine', label: 'Semaine' },
              { value: 'mois', label: 'Mois' },
            ]}
          />
          <div className="month-nav" role="group" aria-label="Période">
            <button type="button" className="icon-btn" aria-label="Période précédente" onClick={() => step(-1)}>
              <ChevronLeft />
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => go(t)} disabled={date === t}>
              Aujourd’hui
            </button>
            <button type="button" className="icon-btn" aria-label="Période suivante" onClick={() => step(1)}>
              <ChevronRight />
            </button>
          </div>
          <button type="button" className="btn btn-primary hide-mobile" onClick={() => setCreating({ date })}>
            <Plus aria-hidden="true" /> Nouveau rendez-vous
          </button>
        </div>
      </header>

      {settings?.googleClientId && (pendingCount > 0 || conflictCount > 0 || auth !== 'connected') && (
        <div className="agenda-sync">
          <Banner
            tone={conflictCount ? 'warning' : pendingCount ? 'warning' : 'info'}
            icon={conflictCount ? RefreshCw : CloudOff}
            title={conflictCount ? plural(conflictCount, 'conflit de synchronisation à résoudre', 'conflits de synchronisation à résoudre') : pendingCount ? `${plural(pendingCount, 'modification', 'modifications')} en attente d’envoi` : auth === 'expired' ? 'Connexion Google expirée' : 'Google Agenda non connecté'}
            actions={
              <>
                {auth !== 'connected' && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => connect().catch((e) => toast({ message: (e as Error).message, tone: 'error' }))}>
                    {settings.googleConnectedOnce ? 'Reconnecter' : 'Connecter'}
                  </button>
                )}
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setQuery({ synchro: '1' })}>
                  Détails
                </button>
              </>
            }
          >
            {auth !== 'connected' ? 'Les événements affichés viennent du cache de cet appareil ; vos modifications y sont gardées jusqu’à la reconnexion.' : undefined}
          </Banner>
        </div>
      )}

      {!data ? (
        <div className="panel">
          <Skeleton lines={6} />
        </div>
      ) : view === 'jour' ? (
        <DayView key="jour" date={date} today={t} now={now} instances={instances} colorOf={colorOf} onOpen={open} onPick={(d) => go(d, 'jour')} onCreate={() => setCreating({ date })} />
      ) : view === 'semaine' ? (
        isMobile ? (
          <WeekList key="sl" start={startOfWeek(date)} today={t} instances={instances} colorOf={colorOf} onOpen={open} />
        ) : (
          <WeekGrid key={`w${startOfWeek(date)}`} start={startOfWeek(date)} today={t} now={now} instances={instances} colorOf={colorOf} onOpen={open} onMove={move} onCreate={(d, time) => setCreating({ date: d, time })} />
        )
      ) : (
        <MonthGrid key={`m${monthKey(date)}`} date={date} today={t} instances={instances} colorOf={colorOf} onPick={(d) => go(d, 'jour')} compact={isMobile} />
      )}

      <button type="button" className="fab" aria-label="Nouveau rendez-vous" onClick={() => setCreating({ date })}>
        <Plus />
      </button>
      <EventSheet open={!!creating || !!selected} instance={selected} initialDate={creating?.date} initialTime={creating?.time} onClose={() => (creating ? setCreating(null) : setQuery({ evenement: undefined }, { replace: true }))} />
      <SyncSheet open={query.get('synchro') === '1'} onClose={() => setQuery({ synchro: undefined }, { replace: true })} />
    </div>
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function weekTitle(start: string): string {
  const end = addDays(start, 6);
  const f = (d: string, m: boolean) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', ...(m ? { month: 'long' } : {}), timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'));
  return start.slice(5, 7) === end.slice(5, 7) ? `Du ${f(start, false)} au ${f(end, true)}` : `Du ${f(start, true)} au ${f(end, true)}`;
}

function timeRange(i: EventInstance): string {
  if (i.allDay) return 'Journée entière';
  return `${formatTime(instantTime(i.start))} – ${formatTime(instantTime(i.end))}`;
}

// ---------------------------------------------------------------------------
// Vue jour : liste (pensée pour l'iPhone), bandeau de dates en haut.
// ---------------------------------------------------------------------------

function DayView({ date, today: t, now, instances, colorOf, onOpen, onPick, onCreate }: { date: string; today: string; now: Date; instances: EventInstance[]; colorOf: (e: CalEvent) => string; onOpen: (i: EventInstance) => void; onPick: (d: string) => void; onCreate: () => void }) {
  const start = startOfWeek(date);
  const days = Array.from({ length: 7 }, (_, k) => addDays(start, k));
  const list = instances.filter((i) => i.startDate <= date && i.endDate >= date);
  const allDay = list.filter((i) => i.allDay);
  const timed = list.filter((i) => !i.allDay);
  const nowIso = now.toISOString();
  const nowIndex = date === t ? timed.findIndex((i) => i.start > nowIso) : -1;
  const stripRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const el = stripRef.current?.querySelector<HTMLElement>('[aria-current="date"], [aria-pressed="true"]');
    const sel = stripRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? el;
    if (sel) setPill({ x: sel.offsetLeft, w: sel.offsetWidth });
  }, [date]);
  const count = (d: string) => instances.filter((i) => i.startDate <= d && i.endDate >= d).length;

  return (
    <div className="day-view">
      <div className="date-strip panel" ref={stripRef} role="group" aria-label="Jours de la semaine">
        {pill && <span className="date-pill" style={{ width: pill.w, transform: `translateX(${pill.x}px)` }} aria-hidden="true" />}
        <button type="button" className="icon-btn sm strip-nav" aria-label="Semaine précédente" onClick={() => onPick(addDays(date, -7))}>
          <ChevronLeft />
        </button>
        {days.map((d) => (
          <button key={d} type="button" className={`date-cell${d === t ? ' is-today' : ''}`} aria-pressed={d === date} aria-current={d === t ? 'date' : undefined} aria-label={`${formatDayLong(d)}${count(d) ? `, ${plural(count(d), 'événement', 'événements')}` : ''}`} onClick={() => onPick(d)}>
            <span className="date-cell-wd">{formatWeekdayShort(d)}</span>
            <span className="date-cell-n num">{Number(d.slice(8))}</span>
            <span className="date-cell-dots" aria-hidden="true">
              {Array.from({ length: Math.min(3, count(d)) }, (_, k) => (
                <i key={k} />
              ))}
            </span>
          </button>
        ))}
        <button type="button" className="icon-btn sm strip-nav" aria-label="Semaine suivante" onClick={() => onPick(addDays(date, 7))}>
          <ChevronRight />
        </button>
      </div>

      <section className="panel day-list" key={date} aria-label={`Programme du ${formatDayLong(date)}`}>
        <h2 className="day-list-title">{formatRelativeDay(date, now)}</h2>
        {allDay.length > 0 && (
          <div className="allday-chips">
            {allDay.map((i) => (
              <button key={i.key} type="button" className="allday-chip" style={{ ['--c' as string]: colorOf(i.event) }} onClick={() => onOpen(i)}>
                {i.event.title}
              </button>
            ))}
          </div>
        )}
        {timed.length ? (
          <ul className="list">
            {timed.map((i, k) => (
              <li key={i.key}>
                {k === nowIndex && (
                  <div className="now-line" aria-label={`Maintenant, ${formatTime(instantTime(now))}`}>
                    <span>{formatTime(instantTime(now))}</span>
                  </div>
                )}
                <button type="button" className={`list-row event-row${date === t && i.end <= nowIso ? ' past' : ''}`} onClick={() => onOpen(i)}>
                  <span className="event-time num">{i.startDate < date ? 'Suite' : formatTime(instantTime(i.start))}</span>
                  <span className="event-bar" style={{ background: colorOf(i.event) }} aria-hidden="true" />
                  <span className="list-main">
                    <span className="list-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{i.event.title}</span>
                      {(i.event.recurrence || i.event.recurringEventId) && <Repeat size={14} className="muted" aria-label="série" style={{ flex: 'none' }} />}
                    </span>
                    <span className="list-sub" style={{ display: 'block' }}>
                      {timeRange(i)}
                      {i.event.location ? ` · ${i.event.location}` : ''}
                    </span>
                  </span>
                  <ChevronRight size={18} className="muted" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState compact icon={CalendarDays} title={allDay.length ? 'Pas d’autre rendez-vous' : 'Journée libre'} action={<button type="button" className="btn btn-secondary btn-sm" onClick={onCreate}><Plus aria-hidden="true" /> Ajouter un rendez-vous</button>} />
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Semaine sur mobile : liste groupée par jour
// ---------------------------------------------------------------------------

function WeekList({ start, today: t, instances, colorOf, onOpen }: { start: string; today: string; instances: EventInstance[]; colorOf: (e: CalEvent) => string; onOpen: (i: EventInstance) => void }) {
  const days = Array.from({ length: 7 }, (_, k) => addDays(start, k));
  return (
    <div className="stack">
      {days.map((d) => {
        const list = instances.filter((i) => i.startDate <= d && i.endDate >= d);
        return (
          <section key={d} className="panel" aria-label={formatDayLong(d)}>
            <h2 className={`day-list-title${d === t ? ' is-today' : ''}`}>{capitalize(formatDayLong(d))}</h2>
            {list.length ? (
              <ul className="list">
                {list.map((i) => (
                  <li key={i.key}>
                    <button type="button" className="list-row event-row" onClick={() => onOpen(i)}>
                      <span className="event-time num">{i.allDay ? 'Journée' : formatTime(instantTime(i.start))}</span>
                      <span className="event-bar" style={{ background: colorOf(i.event) }} aria-hidden="true" />
                      <span className="list-main">
                        <span className="list-title" style={{ display: 'block' }}>
                          {i.event.title}
                        </span>
                        {i.event.location && (
                          <span className="list-sub" style={{ display: 'block' }}>
                            {i.event.location}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="small muted">Rien de prévu.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Semaine sur PC : grille horaire, glisser-déposer pour déplacer (pas de 15 min)
// ---------------------------------------------------------------------------

interface DragState {
  key: string;
  inst: EventInstance;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  moved: boolean;
}

function WeekGrid({ start, today: t, now, instances, colorOf, onOpen, onMove, onCreate }: { start: string; today: string; now: Date; instances: EventInstance[]; colorOf: (e: CalEvent) => string; onOpen: (i: EventInstance) => void; onMove: (i: EventInstance, days: number, minutes: number) => void; onCreate: (d: string, time: string) => void }) {
  const days = Array.from({ length: 7 }, (_, k) => addDays(start, k));
  const scrollRef = useRef<HTMLDivElement>(null);
  const colsRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = 7 * HOUR_PX - 8;
  }, []);

  const colW = () => (colsRef.current ? colsRef.current.clientWidth / 7 : 100);
  const snap = (d: DragState) => ({ days: Math.round(d.dx / colW()), minutes: d.inst.allDay ? 0 : Math.round(((d.dy / HOUR_PX) * 60) / SNAP) * SNAP });

  const onDown = (e: RPointerEvent, inst: EventInstance) => {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { key: inst.key, inst, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, moved: false };
  };
  const onMoveP = (e: RPointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    dragRef.current = { ...d, dx, dy, moved: true };
    setDrag(dragRef.current);
  };
  const onUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!d) return;
    if (!d.moved) return onOpen(d.inst);
    const s = snap(d);
    if (s.days || s.minutes) onMove(d.inst, s.days, s.minutes);
  };

  const nowMin = instantMinutes(now);
  const allDayRow = days.map((d) => instances.filter((i) => i.allDay && i.startDate <= d && i.endDate >= d));

  return (
    <div className="panel week" onPointerMove={onMoveP} onPointerUp={onUp} onPointerCancel={() => ((dragRef.current = null), setDrag(null))}>
      <div className="week-head">
        <span />
        {days.map((d) => (
          <div key={d} className={`week-day${d === t ? ' is-today' : ''}`}>
            <span className="week-wd">{formatWeekdayShort(d)}</span>
            <span className="week-n num">{Number(d.slice(8))}</span>
          </div>
        ))}
      </div>
      <div className="week-allday">
        <span className="small muted">Journée</span>
        {allDayRow.map((list, k) => (
          <div key={days[k]} className="week-allday-cell">
            {list.map((i) => (
              <button key={i.key} type="button" className="allday-chip" style={{ ['--c' as string]: colorOf(i.event) }} onClick={() => onOpen(i)}>
                {i.event.title}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="week-scroll" ref={scrollRef}>
        <div className="week-body" style={{ height: 24 * HOUR_PX }}>
          <div className="week-hours" aria-hidden="true">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} style={{ top: h * HOUR_PX }}>
                {h ? `${h} h` : ''}
              </span>
            ))}
          </div>
          <div className="week-cols" ref={colsRef}>
            {days.map((d) => {
              const list = instances.filter((i) => !i.allDay && i.startDate <= d && i.endDate >= d);
              const lanes = layoutLanes(list, d);
              return (
                <div
                  key={d}
                  className={`week-col${d === t ? ' is-today' : ''}`}
                  onDoubleClick={(e) => {
                    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    const m = Math.floor(((e.clientY - rect.top) / HOUR_PX) * 2) * 30;
                    onCreate(d, minutesToTime(Math.min(m, 23 * 60)));
                  }}
                >
                  {list.map((i) => {
                    const { top, height, lane, count } = lanes.get(i.key)!;
                    const dragging = drag?.key === i.key && drag.moved;
                    const s = dragging ? snap(drag) : null;
                    return (
                      <button
                        key={i.key}
                        type="button"
                        className={`week-event${dragging ? ' dragging' : ''}${i.end <= now.toISOString() ? ' past' : ''}`}
                        style={{
                          top,
                          height,
                          left: `calc(${(lane / count) * 100}% + 2px)`,
                          width: `calc(${100 / count}% - 4px)`,
                          ['--c' as string]: colorOf(i.event),
                          transform: s ? `translate(${s.days * colW()}px, ${(s.minutes / 60) * HOUR_PX}px)` : undefined,
                        }}
                        onPointerDown={(e) => onDown(e, i)}
                        onClick={(e) => e.preventDefault()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpen(i);
                          }
                        }}
                        aria-label={`${i.event.title}, ${timeRange(i)}. Entrée pour modifier, glisser pour déplacer.`}
                      >
                        <span className="week-event-title">{i.event.title}</span>
                        {height > 34 && <span className="week-event-time">{s ? `${formatTime(minutesToTime(instantMinutes(i.start) + s.minutes))}` : timeRange(i)}</span>}
                      </button>
                    );
                  })}
                  {d === t && (
                    <span className="week-now" style={{ top: (nowMin / 60) * HOUR_PX }} aria-hidden="true">
                      <i />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <p className="small muted week-hint">Glissez un rendez-vous pour le déplacer · double-cliquez sur un créneau pour en créer un.</p>
    </div>
  );
}

function layoutLanes(list: EventInstance[], day: string): Map<string, { top: number; height: number; lane: number; count: number }> {
  const items = list
    .map((i) => {
      const s = i.startDate < day ? 0 : instantMinutes(i.start);
      const e = i.endDate > day ? 1440 : Math.max(instantMinutes(i.end), s + 20);
      return { i, s, e };
    })
    .sort((a, b) => a.s - b.s || b.e - a.e);
  const out = new Map<string, { top: number; height: number; lane: number; count: number }>();
  let cluster: typeof items = [];
  let clusterEnd = -1;
  const lanesEnd: number[] = [];
  const flush = () => {
    const count = Math.max(1, lanesEnd.length);
    for (const c of cluster) out.get(c.i.key)!.count = count;
    cluster = [];
    lanesEnd.length = 0;
  };
  for (const it of items) {
    if (it.s >= clusterEnd) flush();
    let lane = lanesEnd.findIndex((end) => end <= it.s);
    if (lane < 0) lane = lanesEnd.length;
    lanesEnd[lane] = it.e;
    clusterEnd = Math.max(clusterEnd, it.e);
    cluster.push(it);
    out.set(it.i.key, { top: (it.s / 60) * HOUR_PX, height: Math.max(22, ((it.e - it.s) / 60) * HOUR_PX - 2), lane, count: 1 });
  }
  flush();
  return out;
}

// ---------------------------------------------------------------------------
// Mois
// ---------------------------------------------------------------------------

function MonthGrid({ date, today: t, instances, colorOf, onPick, compact }: { date: string; today: string; instances: EventInstance[]; colorOf: (e: CalEvent) => string; onPick: (d: string) => void; compact: boolean }) {
  const first = startOfWeek(startOfMonth(date));
  const cells = Array.from({ length: 42 }, (_, k) => addDays(first, k));
  const month = monthKey(date);
  const wd = Array.from({ length: 7 }, (_, k) => formatWeekdayShort(addDays(first, k)));
  return (
    <div className="panel month">
      <div className="month-wd" aria-hidden="true">
        {wd.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="month-cells">
        {cells.map((d) => {
          const list = instances.filter((i) => i.startDate <= d && i.endDate >= d);
          const out = monthKey(d) !== month;
          return (
            <button key={d} type="button" className={`month-cell${out ? ' out' : ''}${d === t ? ' is-today' : ''}${d === date ? ' is-selected' : ''}${weekday(d) >= 5 ? ' weekend' : ''}`} onClick={() => onPick(d)} aria-label={`${formatDayLong(d)}${list.length ? `, ${plural(list.length, 'événement', 'événements')}` : ''}`}>
              <span className="month-n num">{Number(d.slice(8))}</span>
              {compact ? (
                <span className="month-dots" aria-hidden="true">
                  {list.slice(0, 3).map((i) => (
                    <i key={i.key} style={{ background: colorOf(i.event) }} />
                  ))}
                </span>
              ) : (
                <span className="month-events" aria-hidden="true">
                  {list.slice(0, 3).map((i) => (
                    <span key={i.key} className="month-ev" style={{ ['--c' as string]: colorOf(i.event) }}>
                      {!i.allDay && <b className="num">{formatTime(instantTime(i.start))}</b>} {i.event.title}
                    </span>
                  ))}
                  {list.length > 3 && <span className="month-more">+{list.length - 3}</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
