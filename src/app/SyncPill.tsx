import { AlertTriangle, CloudOff, Loader2, RefreshCw, CheckCircle2 } from 'lucide-react';
import { useApp } from './AppState';
import { href, Link } from './router';
import { formatDateTime } from '../lib/format';

/** État de synchronisation Google, toujours visible (barre latérale / en-tête mobile). */
export function SyncPill({ compact }: { compact?: boolean }) {
  const { auth, syncing, pendingCount, conflictCount, settings, sync } = useApp();
  if (!settings?.googleClientId && !pendingCount) return null;

  let icon = <CheckCircle2 aria-hidden="true" />;
  let label = 'Agenda synchronisé';
  let detail = settings?.lastSyncAt ? `Dernière synchro ${formatDateTime(settings.lastSyncAt)}` : '';
  let tone = 'positive';
  if (syncing) {
    icon = <Loader2 className="spin" aria-hidden="true" />;
    label = 'Synchronisation…';
    tone = 'accent';
  } else if (conflictCount) {
    icon = <AlertTriangle aria-hidden="true" />;
    label = `${conflictCount} conflit${conflictCount > 1 ? 's' : ''} à résoudre`;
    tone = 'warning';
  } else if (auth !== 'connected') {
    icon = <CloudOff aria-hidden="true" />;
    label = pendingCount ? `${pendingCount} modif. en attente` : 'Google non connecté';
    detail = pendingCount ? 'Conservées sur cet appareil' : '';
    tone = pendingCount ? 'warning' : 'muted';
  } else if (pendingCount) {
    icon = <RefreshCw aria-hidden="true" />;
    label = `${pendingCount} à envoyer`;
    tone = 'accent';
  }

  if (compact) {
    return (
      <Link className={`sync-dot tone-${tone}`} to={href('agenda', { synchro: '1' })} aria-label={`${label}. Ouvrir l’état de synchronisation`}>
        {icon}
      </Link>
    );
  }
  return (
    <div className={`sync-pill tone-${tone}`}>
      <Link to={href('agenda', { synchro: '1' })} className="sync-pill-main" aria-label={`${label}. Ouvrir l’état de synchronisation`}>
        {icon}
        <span>
          <span className="sync-pill-label">{label}</span>
          {detail && <span className="sync-pill-detail">{detail}</span>}
        </span>
      </Link>
      {auth === 'connected' && !syncing && (
        <button type="button" className="icon-btn sm" onClick={() => sync()} aria-label="Synchroniser maintenant">
          <RefreshCw />
        </button>
      )}
    </div>
  );
}
