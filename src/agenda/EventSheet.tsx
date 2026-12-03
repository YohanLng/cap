import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Sparkles, Trash2 } from 'lucide-react';
import { Sheet } from '../ui/Sheet';
import { Field, Segmented } from '../ui/controls';
import { useToast } from '../ui/Toast';
import { SourceBox } from '../ui/SourceBox';
import { all, getSettings } from '../lib/db';
import { newId } from '../lib/ids';
import { useLive } from '../lib/useLive';
import { addDays, diffDays, instantDate, instantTime, minutesToTime, parisToInstant, timeToMinutes, today } from '../lib/tz';
import { formatDayLong, formatTime } from '../lib/format';
import type { CalEvent, EventInstance, Recurrence } from '../lib/types';
import { parseQuick } from './quickParse';
import { recurrenceLabel } from './recurrence';
import { createEvent, deleteEvent, deleteGoogleSeries, detachOccurrence, LOCAL_CALENDAR, undoDeletion, updateEvent, updateGoogleSeries } from './sync';

interface Draft {
  title: string;
  allDay: boolean;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  location: string;
  description: string;
  calendarId: string;
  repeat: Recurrence['freq'] | '';
}

function draftFrom(inst: EventInstance | null, date: string, calendarId: string, time?: string): Draft {
  if (!inst) return { title: '', allDay: false, date, endDate: date, startTime: time ?? '', endTime: time ? minutesToTime(Math.min(timeToMinutes(time) + 60, 23 * 60 + 59)) : '', location: '', description: '', calendarId, repeat: '' };
  const e = inst.event;
  return {
    title: e.title,
    allDay: inst.allDay,
    date: inst.startDate,
    endDate: inst.endDate,
    startTime: inst.allDay ? '' : instantTime(inst.start),
    endTime: inst.allDay ? '' : instantTime(inst.end),
    location: e.location ?? '',
    description: e.description ?? '',
    calendarId: e.calendarId,
    repeat: e.recurrence?.freq ?? '',
  };
}

function safeCalendarLink(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (u.hostname === 'www.google.com' || u.hostname === 'calendar.google.com') ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Création / modification / déplacement / suppression d'un rendez-vous. */
export function EventSheet({ open, instance, initialDate, initialTime, onClose }: { open: boolean; instance: EventInstance | null; initialDate?: string; initialTime?: string; onClose: () => void }) {
  const toast = useToast();
  const calendars = useLive(async () => [LOCAL_CALENDAR, ...(await all('calendars')).filter((c) => c.writable)], ['calendars']);
  const isNew = !instance;
  const ev = instance?.event;
  const isLocalSeries = !!ev?.recurrence;
  const isGoogleSeries = !!ev?.recurringEventId;
  const [scope, setScope] = useState<'one' | 'series'>('one');
  const [draft, setDraft] = useState<Draft>(() => draftFrom(instance, initialDate ?? today(), 'local'));
  const [quick, setQuick] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSubmitted(false);
    setScope('one');
    setQuick('');
    getSettings().then((s) => {
      const defaultCal = s.googleConnectedOnce && s.writeCalendarId ? s.writeCalendarId : 'local';
      setDraft(draftFrom(instance, initialDate ?? today(), defaultCal, initialTime));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, instance?.key]);

  const parsed = useMemo(() => (quick.trim() ? parseQuick(quick) : null), [quick]);
  useEffect(() => {
    if (!parsed) return;
    setDraft((d) => ({
      ...d,
      title: parsed.title || d.title,
      date: parsed.date ?? d.date,
      endDate: parsed.date ?? d.endDate,
      allDay: parsed.allDay,
      startTime: parsed.startTime ?? (parsed.allDay ? '' : d.startTime),
      endTime: parsed.endTime ?? (parsed.allDay ? '' : d.endTime),
      repeat: parsed.recurrence?.freq ?? d.repeat,
    }));
  }, [parsed]);

  const seriesTextOnly = isGoogleSeries && scope === 'series';
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const errors = useMemo(() => {
    const e: Partial<Record<keyof Draft, string>> = {};
    if (!draft.title.trim()) e.title = 'Ajoutez un titre.';
    if (!draft.date) e.date = 'Choisissez une date.';
    if (!draft.allDay && !draft.startTime) e.startTime = 'Précisez l’heure, ou cochez « Journée entière ».';
    if (draft.allDay && draft.endDate < draft.date) e.endDate = 'La fin doit être le même jour ou après.';
    return e;
  }, [draft]);

  const crossesMidnight = !draft.allDay && draft.startTime && draft.endTime && draft.endTime <= draft.startTime;

  function buildTimes(): { start: string; end: string } {
    if (draft.allDay) return { start: draft.date, end: addDays(draft.endDate < draft.date ? draft.date : draft.endDate, 1) };
    const s = parisToInstant(draft.date, draft.startTime);
    const endTime = draft.endTime || instantTime(new Date(s.getTime() + 3600_000));
    const endDay = draft.endTime && draft.endTime <= draft.startTime ? addDays(draft.date, 1) : draft.date;
    return { start: s.toISOString(), end: parisToInstant(endDay, endTime).toISOString() };
  }

  async function submit() {
    setSubmitted(true);
    if (Object.keys(errors).length && !seriesTextOnly) return;
    const fields = { title: draft.title.trim(), location: draft.location.trim() || undefined, description: draft.description.trim() || undefined };
    if (seriesTextOnly && ev?.recurringEventId) {
      await updateGoogleSeries(ev.calendarId, ev.recurringEventId, { title: fields.title, location: fields.location ?? '', description: fields.description ?? '' });
      toast({ message: 'Série modifiée' });
      onClose();
      return;
    }
    const times = buildTimes();
    const recurrence: Recurrence | undefined = draft.repeat ? { freq: draft.repeat, interval: 1 } : undefined;
    if (isNew) {
      const e: CalEvent = { id: newId(), calendarId: draft.calendarId, ...fields, allDay: draft.allDay, ...times, recurrence, updatedAt: Date.now() };
      await createEvent(e);
      toast({ message: 'Rendez-vous ajouté' });
    } else if (isLocalSeries && scope === 'one' && instance?.occurrenceDate) {
      await detachOccurrence(ev!, instance.occurrenceDate, { ...ev!, ...fields, allDay: draft.allDay, ...times });
      toast({ message: 'Occurrence modifiée' });
    } else if (isLocalSeries && scope === 'series' && instance?.occurrenceDate) {
      // Décale toute la série du même nombre de jours que l'occurrence modifiée.
      const shift = diffDays(instance.occurrenceDate, draft.date);
      const firstDate = addDays(ev!.allDay ? ev!.start : instantDate(ev!.start), shift);
      const startT = draft.allDay ? firstDate : parisToInstant(firstDate, draft.startTime).toISOString();
      const duration = new Date(times.end).getTime() - new Date(times.start).getTime();
      const endT = draft.allDay ? addDays(firstDate, diffDays(times.start, times.end)) : new Date(new Date(startT).getTime() + duration).toISOString();
      await updateEvent({ ...ev!, ...fields, allDay: draft.allDay, start: startT, end: endT, recurrence: recurrence ?? undefined });
      toast({ message: 'Série modifiée' });
    } else {
      await updateEvent({ ...ev!, ...fields, calendarId: ev!.googleId ? ev!.calendarId : draft.calendarId, allDay: draft.allDay, ...times, recurrence: ev!.recurringEventId ? undefined : recurrence });
      toast({ message: 'Rendez-vous modifié' });
    }
    onClose();
  }

  async function remove() {
    if (!ev) return;
    if (isLocalSeries && scope === 'one' && instance?.occurrenceDate) {
      const before = ev;
      await updateEvent({ ...ev, exdates: [...(ev.exdates ?? []), instance.occurrenceDate] });
      onClose();
      toast({ message: 'Occurrence supprimée', action: { label: 'Annuler', run: () => updateEvent(before) } });
      return;
    }
    const snap = isGoogleSeries && scope === 'series' ? await deleteGoogleSeries(ev.calendarId, ev.recurringEventId!) : await deleteEvent(ev);
    onClose();
    toast({ message: scope === 'series' ? 'Série supprimée' : 'Rendez-vous supprimé', action: { label: 'Annuler', run: () => undoDeletion(snap) } });
  }

  const calLink = safeCalendarLink(ev?.htmlLink);
  const calendarLocked = !isNew && !!ev?.googleId;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={isNew ? 'Nouveau rendez-vous' : 'Rendez-vous'}
      labelledBy="event-sheet-title"
      footer={
        <>
          {!isNew && (
            <button type="button" className="btn btn-danger" onClick={remove}>
              <Trash2 aria-hidden="true" /> {scope === 'series' ? 'Supprimer la série' : 'Supprimer'}
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn btn-secondary hide-mobile" onClick={onClose}>
            Annuler
          </button>
          <button type="submit" form="event-form" className="btn btn-primary">
            {isNew ? 'Ajouter' : 'Enregistrer'}
          </button>
        </>
      }
    >
      <form
        id="event-form"
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {isNew && (
          <div className="quick-add">
            <Field label="Saisie rapide" hint={parsed ? undefined : 'Par exemple « Demain, courses à 18 h » ou « lundi 9h30-10h dentiste ».'}>
              {(id, d) => (
                <div className="quick-input">
                  <Sparkles aria-hidden="true" />
                  <input id={id} aria-describedby={d} data-autofocus className="input" value={quick} onChange={(e) => setQuick(e.target.value)} placeholder="Décrivez le rendez-vous" autoComplete="off" enterKeyHint="done" />
                </div>
              )}
            </Field>
            {parsed && (
              <div className="quick-preview" aria-live="polite">
                <span className="small muted">Compris :</span>
                {parsed.title && <span className="chip chip-accent">{parsed.title}</span>}
                {parsed.date && <span className="chip chip-accent">{formatDayLong(parsed.date)}</span>}
                {parsed.allDay && <span className="chip chip-accent">Journée entière</span>}
                {parsed.startTime && (
                  <span className="chip chip-accent">
                    {formatTime(parsed.startTime)}
                    {parsed.endTime ? ` – ${formatTime(parsed.endTime)}` : ''}
                  </span>
                )}
                {parsed.recurrence && <span className="chip chip-accent">{recurrenceLabel(parsed.recurrence)}</span>}
                {parsed.missing.map((m) => (
                  <span key={m} className="chip chip-warning">
                    {m === 'heure' ? 'Heure à préciser' : m === 'date' ? 'Date à préciser' : 'Titre à préciser'}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {(isLocalSeries || isGoogleSeries) && (
          <div className="stack-sm">
            <span className="field-label">Appliquer à</span>
            <Segmented
              full
              label="Portée de la modification"
              value={scope}
              onChange={setScope}
              options={[
                { value: 'one', label: 'Cette occurrence' },
                { value: 'series', label: 'Toute la série' },
              ]}
            />
            {seriesTextOnly && <span className="field-hint">Pour une série Google, seuls le titre, le lieu et la note s’appliquent à toute la série. Changez l’horaire d’une occurrence à la fois, ou dans Google Agenda.</span>}
          </div>
        )}

        <Field label="Titre" error={submitted ? errors.title : undefined}>
          {(id, d) => <input id={id} aria-describedby={d} className="input" value={draft.title} onChange={(e) => set('title', e.target.value)} aria-invalid={submitted && !!errors.title} {...(!isNew ? { 'data-autofocus': true } : {})} />}
        </Field>

        <fieldset className="stack" disabled={seriesTextOnly} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <label className="check">
            <input type="checkbox" checked={draft.allDay} onChange={(e) => set('allDay', e.target.checked)} />
            <span>Journée entière</span>
          </label>
          <div className="form-grid">
            <Field label={draft.allDay ? 'Du' : 'Date'} error={submitted ? errors.date : undefined}>
              {(id, d) => <input id={id} aria-describedby={d} type="date" className="input" value={draft.date} onChange={(e) => setDraft((x) => ({ ...x, date: e.target.value, endDate: x.endDate < e.target.value ? e.target.value : x.endDate }))} aria-invalid={submitted && !!errors.date} />}
            </Field>
            {draft.allDay ? (
              <Field label="Au" error={submitted ? errors.endDate : undefined}>
                {(id, d) => <input id={id} aria-describedby={d} type="date" className="input" min={draft.date} value={draft.endDate} onChange={(e) => set('endDate', e.target.value)} />}
              </Field>
            ) : (
              <div className="form-grid" style={{ gap: 'var(--s-3)' }}>
                <Field label="Début" error={submitted ? errors.startTime : undefined}>
                  {(id, d) => <input id={id} aria-describedby={d} type="time" className="input" value={draft.startTime} onChange={(e) => set('startTime', e.target.value)} aria-invalid={submitted && !!errors.startTime} />}
                </Field>
                <Field label="Fin" hint={crossesMidnight ? 'Le lendemain' : undefined}>
                  {(id, d) => <input id={id} aria-describedby={d} type="time" className="input" value={draft.endTime} onChange={(e) => set('endTime', e.target.value)} />}
                </Field>
              </div>
            )}
          </div>
          {!isGoogleSeries && (
            <Field label="Répétition">
              {(id) => (
                <select id={id} className="select" value={draft.repeat} onChange={(e) => set('repeat', e.target.value as Draft['repeat'])} disabled={isLocalSeries && scope === 'one'}>
                  <option value="">Ne se répète pas</option>
                  <option value="DAILY">Tous les jours</option>
                  <option value="WEEKLY">Chaque semaine</option>
                  <option value="MONTHLY">Chaque mois</option>
                  <option value="YEARLY">Chaque année</option>
                </select>
              )}
            </Field>
          )}
        </fieldset>

        <Field label="Lieu">
          {(id) => <input id={id} className="input" value={draft.location} onChange={(e) => set('location', e.target.value)} autoComplete="off" />}
        </Field>
        <Field label="Note">
          {(id) => <textarea id={id} className="textarea" rows={2} value={draft.description} onChange={(e) => set('description', e.target.value)} />}
        </Field>
        <Field label="Agenda" hint={calendarLocked ? 'Un événement Google reste dans son agenda.' : draft.calendarId === 'local' ? 'Visible uniquement sur cet appareil.' : 'Synchronisé avec Google Agenda.'}>
          {(id, d) => (
            <select id={id} aria-describedby={d} className="select" value={draft.calendarId} onChange={(e) => set('calendarId', e.target.value)} disabled={calendarLocked}>
              {(calendars ?? [LOCAL_CALENDAR]).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.summary}
                </option>
              ))}
            </select>
          )}
        </Field>
        {ev?.source && (
          <div className="stack-sm">
            <span className="field-label">Ajouté depuis Gmail</span>
            <SourceBox refSource={ev.source} />
          </div>
        )}
        {calLink && (
          <a href={calLink} target="_blank" rel="noopener noreferrer" className="btn btn-ghost" style={{ justifySelf: 'start' }}>
            Ouvrir dans Google Agenda <ExternalLink aria-hidden="true" />
          </a>
        )}
      </form>
    </Sheet>
  );
}
