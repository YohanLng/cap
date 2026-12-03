import { AlertTriangle, CheckCircle2, CloudOff, Copy, Loader2, RefreshCw } from 'lucide-react';
import { Sheet } from '../ui/Sheet';
import { Banner, PanelHead } from '../ui/controls';
import { useToast } from '../ui/Toast';
import { useApp } from '../app/AppState';
import { href, Link } from '../app/router';
import { all, put, updateSettings } from '../lib/db';
import { useLive } from '../lib/useLive';
import { formatDateTime, formatDayLong, formatTime, plural } from '../lib/format';
import { instantDate, instantTime, today, addDays } from '../lib/tz';
import type { CalEvent, EventInstance } from '../lib/types';
import { deleteEvent, findDuplicates, resolveConflict } from './sync';
import { expandEvents } from './recurrence';

function when(e: CalEvent | null): string {
  if (!e) return 'Supprimé';
  if (e.allDay) return `${formatDayLong(e.start)}, journée entière`;
  return `${formatDayLong(instantDate(e.start))}, ${formatTime(instantTime(e.start))} – ${formatTime(instantTime(e.end))}`;
}

const OP_LABEL: Record<string, string> = { create: 'Création', update: 'Modification', delete: 'Suppression', 'series-update': 'Modification de série', 'series-delete': 'Suppression de série' };

/** État de la synchronisation Google : connexion, file d'attente, conflits, doublons, agendas. */
export function SyncSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const { auth, syncing, connect, sync, settings, lastReport } = useApp();
  const data = useLive(
    async () => {
      const [outbox, conflicts, calendars, events] = await Promise.all([all('outbox'), all('conflicts'), all('calendars'), all('events')]);
      const t = today();
      const hidden = new Set(calendars.filter((c) => !c.visible).map((c) => c.id));
      const dups = findDuplicates(expandEvents(events.filter((e) => !hidden.has(e.calendarId)), addDays(t, -7), addDays(t, 120)));
      return { outbox, conflicts, calendars, events: new Map(events.map((e) => [e.id, e])), dups };
    },
    ['outbox', 'conflicts', 'calendars', 'events'],
  );
  const configured = !!settings?.googleClientId;

  async function doConnect() {
    try {
      await connect();
      toast({ message: 'Google Agenda connecté' });
    } catch (e) {
      toast({ message: (e as Error).message, tone: 'error' });
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Synchronisation Google" labelledBy="sync-sheet-title" wide>
      <div className="stack">
        {!configured ? (
          <Banner tone="info" icon={CloudOff} title="Google Agenda n’est pas configuré" actions={<Link className="btn btn-primary btn-sm" to={href('settings', { section: 'google' })}>Configurer</Link>}>
            Vos rendez-vous restent sur cet appareil. Ajoutez votre identifiant client OAuth dans Paramètres pour les synchroniser avec vos autres appareils.
          </Banner>
        ) : auth === 'connected' ? (
          <Banner
            tone="info"
            icon={syncing ? Loader2 : CheckCircle2}
            title={syncing ? 'Synchronisation en cours…' : 'Connecté à Google Agenda'}
            actions={
              <button type="button" className="btn btn-secondary btn-sm" disabled={syncing} onClick={() => sync()}>
                <RefreshCw aria-hidden="true" /> Synchroniser maintenant
              </button>
            }
          >
            {settings?.lastSyncAt ? `Dernière synchronisation : ${formatDateTime(settings.lastSyncAt)}.` : 'Pas encore synchronisé.'} {lastReport?.pulled ? `${plural(lastReport.pulled, 'événement mis à jour', 'événements mis à jour')}.` : ''}
          </Banner>
        ) : (
          <Banner
            tone={data?.outbox.length ? 'warning' : 'info'}
            icon={CloudOff}
            title={auth === 'connecting' ? 'Connexion en cours…' : auth === 'expired' ? 'La connexion Google a expiré' : 'Google Agenda non connecté'}
            actions={
              <button type="button" className="btn btn-primary btn-sm" onClick={doConnect} disabled={auth === 'connecting'}>
                {auth === 'expired' || settings?.googleConnectedOnce ? 'Reconnecter Google' : 'Connecter Google'}
              </button>
            }
          >
            {data?.outbox.length
              ? `${plural(data.outbox.length, 'modification est conservée', 'modifications sont conservées')} sur cet appareil. Elles seront envoyées à la reconnexion, sans créer de doublon.`
              : 'Les événements déjà téléchargés restent affichés hors connexion. Le jeton Google n’est gardé qu’en mémoire : reconnectez-vous après un rechargement.'}
          </Banner>
        )}

        {settings?.lastSyncError && auth !== 'connected' && (
          <p className="small muted">Dernière erreur : {settings.lastSyncError}</p>
        )}

        {!!data?.conflicts.length && (
          <section aria-labelledby="conf-title" className="stack-sm">
            <PanelHead id="conf-title" icon={AlertTriangle} title={plural(data.conflicts.length, 'conflit à résoudre', 'conflits à résoudre')} />
            <p className="small muted">Cet événement a été modifié à la fois ici et dans Google. Rien n’a été écrasé : choisissez la version à garder.</p>
            {data.conflicts.map((c) => (
              <div key={c.key} className="conflict">
                <div className="conflict-cols">
                  <div className="conflict-col">
                    <span className="chip chip-accent">Sur cet appareil</span>
                    <strong>{c.local?.title ?? 'Supprimé ici'}</strong>
                    <span className="small muted">{c.local ? when(c.local) : 'Vous avez supprimé cet événement.'}</span>
                  </div>
                  <div className="conflict-col">
                    <span className="chip">Dans Google</span>
                    <strong>{c.remote?.title ?? 'Supprimé dans Google'}</strong>
                    <span className="small muted">{c.remote ? when(c.remote) : 'L’événement n’existe plus dans Google.'}</span>
                  </div>
                </div>
                <div className="row wrap">
                  <button type="button" className="btn btn-primary btn-sm" onClick={async () => (await resolveConflict(c.key, 'local'), toast({ message: 'Votre version sera envoyée' }), sync())}>
                    Garder ma version
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={async () => (await resolveConflict(c.key, 'remote'), toast({ message: 'Version Google conservée' }))}>
                    Garder la version Google
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        <section aria-labelledby="outbox-title" className="stack-sm">
          <PanelHead id="outbox-title" title="Modifications en attente" />
          {data?.outbox.length ? (
            <ul className="list">
              {data.outbox.map((o) => {
                const e = data.events.get(o.key);
                return (
                  <li key={o.key} className="list-row" style={{ minHeight: 48 }}>
                    <span className="list-main">
                      <span className="list-title" style={{ display: 'block' }}>
                        {e?.title ?? o.fields?.title ?? 'Événement supprimé'}
                      </span>
                      <span className="list-sub" style={{ display: 'block' }}>
                        {OP_LABEL[o.kind]}
                        {o.blocked ? ' · en conflit' : o.lastError ? ` · dernier essai : ${o.lastError}` : ''}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="small muted">Aucune. Tout ce qui a été modifié ici est déjà dans Google.</p>
          )}
        </section>

        {!!data?.dups.length && (
          <section aria-labelledby="dup-title" className="stack-sm">
            <PanelHead id="dup-title" icon={Copy} title={plural(data.dups.length, 'doublon possible', 'doublons possibles')} />
            <p className="small muted">Même titre et même horaire. Supprimez la copie en trop, ou ignorez si c’est voulu.</p>
            {data.dups.map((g) => (
              <div key={g[0].key} className="conflict">
                <strong>{g[0].event.title}</strong>
                <span className="small muted">{g[0].allDay ? formatDayLong(g[0].startDate) : `${formatDayLong(g[0].startDate)}, ${formatTime(instantTime(g[0].start))}`}</span>
                <ul className="list">
                  {g.map((i: EventInstance) => (
                    <li key={i.key} className="list-row" style={{ minHeight: 44 }}>
                      <span className="list-main small">{data.calendars.find((c) => c.id === i.event.calendarId)?.summary ?? 'Sur cet appareil'}</span>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={async () => {
                          await deleteEvent(i.event);
                          toast({ message: 'Copie supprimée' });
                        }}
                      >
                        Supprimer cette copie
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}

        {!!data?.calendars.length && (
          <section aria-labelledby="cals-title" className="stack-sm">
            <PanelHead id="cals-title" title="Agendas affichés" />
            {data.calendars.map((c) => (
              <label key={c.id} className="check">
                <input
                  type="checkbox"
                  checked={c.visible}
                  onChange={async (e) => {
                    await put('calendars', { ...c, visible: e.target.checked });
                    if (e.target.checked) sync();
                  }}
                />
                <span className="dot" style={{ background: c.color }} aria-hidden="true" />
                <span>{c.summary}</span>
              </label>
            ))}
            <label className="field">
              <span className="field-label">Agenda dans lequel écrire les nouveaux rendez-vous</span>
              <select className="select" value={settings?.writeCalendarId ?? ''} onChange={(e) => updateSettings({ writeCalendarId: e.target.value })}>
                {data.calendars
                  .filter((c) => c.writable)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.summary}
                    </option>
                  ))}
              </select>
            </label>
          </section>
        )}
      </div>
    </Sheet>
  );
}
