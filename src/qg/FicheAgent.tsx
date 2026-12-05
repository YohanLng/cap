import { Sheet } from '../ui/Sheet';
import { SpriteAgent } from './sprites';
import { dureeDepuis, LIBELLE_STATUT, type Activite, type AgentVue, type Pole } from './donnees';
import { heureOuDate } from './temps';

export function FicheAgent({ ouvert, agent, pole, activite, frame, now, onClose }: { ouvert: boolean; agent: AgentVue | null; pole: Pole | null; activite: Activite[]; frame: number; now: number; onClose: () => void }) {
  return (
    <Sheet open={ouvert} onClose={onClose} title={agent?.prenom ?? ''}>
      {agent && (
        <div className="stack qg-fiche">
          <div className="qg-portrait" style={{ ['--pc' as string]: pole?.couleur ?? '#6c757d' }}>
            <SpriteAgent id={agent.id} couleur={pole?.couleur ?? '#6c757d'} statut={agent.statut} echelle={6} frame={frame % 2} />
          </div>
          <div>
            <p className="qg-poste-nom">{agent.poste || 'Agent'}</p>
            <p className="qg-pole-ligne">
              <span className="qg-pastille" style={{ background: pole?.couleur ?? '#6c757d' }} aria-hidden="true" />
              {pole?.nom ?? 'Pôle inconnu'}
            </p>
          </div>
          {agent.presentation && <p>{agent.presentation}</p>}

          <section className="qg-bloc" aria-label="Statut">
            <span className={`qg-statut st-${agent.statut}`}>
              <span className="qg-dot" aria-hidden="true" />
              {LIBELLE_STATUT[agent.statut][0].toUpperCase() + LIBELLE_STATUT[agent.statut].slice(1)}
            </span>
            {agent.statut !== 'absent' && agent.tache && <p className="qg-tache">{agent.tache}</p>}
            {agent.depuis && agent.statut !== 'absent' && <p className="small muted">{dureeDepuis(agent.depuis, now)}</p>}
          </section>

          <Liste titre="Outils" items={agent.outils} />
          <Liste titre="Skills" items={agent.skills} />

          <p className="small">
            <strong>{agent.missionsTerminees}</strong> {agent.missionsTerminees > 1 ? 'missions terminées' : 'mission terminée'}
          </p>

          <section aria-labelledby="fiche-activite">
            <h3 className="qg-h3" id="fiche-activite">
              Activité récente
            </h3>
            {activite.length === 0 ? (
              <p className="small muted">Rien à signaler pour l’instant.</p>
            ) : (
              <ul className="qg-fil qg-fil-fiche">
                {activite.map((e) => (
                  <li key={e.quand + e.texte}>
                    <time dateTime={e.quand}>{heureOuDate(e.quand, now)}</time>
                    <span>{e.texte}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Sheet>
  );
}

function Liste({ titre, items }: { titre: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <section>
      <h3 className="qg-h3">{titre}</h3>
      <ul className="qg-tags">
        {items.map((t) => (
          <li key={t} className="chip">
            {t}
          </li>
        ))}
      </ul>
    </section>
  );
}
