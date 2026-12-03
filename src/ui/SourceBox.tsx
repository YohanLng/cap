import { ExternalLink, Mail } from 'lucide-react';
import type { SourceRef } from '../lib/types';
import type { SourceMail } from '../mails/schema';
import { safeMailLink } from '../mails/schema';
import { formatDateTime } from '../lib/format';

/** Affiche la source d'une donnée issue de Gmail : texte brut uniquement, lien Gmail validé. */
export function SourceBox({ source, refSource }: { source?: SourceMail; refSource?: SourceRef }) {
  const link = safeMailLink(source?.lien ?? refSource?.mailLink);
  const title = source?.objet ?? refSource?.label ?? 'Mail';
  return (
    <div className="source-box">
      <div className="row" style={{ gap: 8 }}>
        <Mail size={16} aria-hidden="true" className="muted" />
        <strong style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{title}</strong>
      </div>
      {source?.expediteur && <span className="muted">De : {source.expediteur}</span>}
      {source?.date && <span className="muted">Reçu le {formatDateTime(source.date)}</span>}
      {link ? (
        <a href={link} target="_blank" rel="noopener noreferrer" className="row" style={{ gap: 6, fontWeight: 600 }}>
          Ouvrir dans Gmail <ExternalLink size={14} aria-hidden="true" />
        </a>
      ) : (
        <span className="muted">Lien Gmail indisponible{source?.id ? ` (identifiant : ${source.id})` : ''}</span>
      )}
    </div>
  );
}
