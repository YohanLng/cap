import { useMemo, useRef, useState } from 'react';
import { Building2, CloudOff, RefreshCw, TriangleAlert } from 'lucide-react';
import { setQuery, useLocation } from '../app/router';
import { MOBILE, useMedia } from '../lib/useMedia';
import { useNow } from '../lib/useNow';
import { Segmented, Skeleton } from '../ui/controls';
import { compter, fusionner, grouperParPole, useQG } from './donnees';
import { useFrame } from './useFrame';
import { OpenSpace } from './OpenSpace';
import Bureau from './iso/Bureau';
import { FicheAgent } from './FicheAgent';
import { heureOuDate, heureParis } from './temps';
import './qg.css';

const NB_FIL = 15;
const CLE_VUE = 'cap.qg.vue';
type ModeVue = 'plan' | 'liste';

/** Vue mémorisée (plan par défaut) : la liste reste l'alternative pour le clavier et les lecteurs d'écran. */
function lireVue(): ModeVue {
  try {
    return localStorage.getItem(CLE_VUE) === 'liste' ? 'liste' : 'plan';
  } catch {
    return 'plan';
  }
}

export default function QG() {
  const { query } = useLocation();
  const { statut, donnees, actualiser } = useQG();
  const frame = useFrame();
  const mobile = useMedia(MOBILE);
  const now = useNow(30_000).getTime();
  const echelle = mobile ? 2 : 3;
  const [mode, setMode] = useState<ModeVue>(lireVue);
  const changerVue = (m: ModeVue) => {
    setMode(m);
    try {
      localStorage.setItem(CLE_VUE, m);
    } catch {
      /* stockage indisponible : le choix vaut pour cette session */
    }
  };

  const vue = useMemo(() => {
    if (!donnees) return null;
    const agents = fusionner(donnees.agents, donnees.etat);
    return { agents, poles: grouperParPole(donnees.agents, agents), compteurs: compter(agents) };
  }, [donnees]);

  const prenoms = useMemo(() => new Map(donnees?.agents.agents.map((a) => [a.id, a.prenom]) ?? []), [donnees]);
  const choisi = vue?.agents.find((a) => a.id === query.get('agent')) ?? null;
  const poleChoisi = choisi ? (donnees?.agents.poles.find((p) => p.id === choisi.pole) ?? null) : null;
  // On garde la dernière fiche pendant l'animation de fermeture du panneau.
  const derniereFiche = useRef<{ agent: typeof choisi; pole: typeof poleChoisi }>({ agent: null, pole: null });
  if (choisi) derniereFiche.current = { agent: choisi, pole: poleChoisi };
  const ouvrir = (id: string) => setQuery({ agent: id });
  const fermer = () => setQuery({ agent: undefined }, { replace: true });

  const horsLigne = typeof navigator !== 'undefined' && navigator.onLine === false;
  const derniere = donnees ? (donnees.etat.misAJour ?? donnees.recu) : null;
  const probleme = statut === 'erreur' || horsLigne;

  return (
    <div className="page qg">
      <header className="page-head">
        <div>
          <h1 className="page-title">QG</h1>
          <p className="page-sub">L’open space de Hayon Corporate, en direct.</p>
        </div>
      </header>

      <section className="qg-bandeau panel panel-glass" aria-label="Situation du QG">
        <div className="qg-mission">
          <Building2 aria-hidden="true" />
          <div>
            <span className="qg-etiquette">Mission en cours</span>
            <strong>{vue ? (donnees!.etat.mission?.titre ?? 'Aucune mission en cours') : '…'}</strong>
          </div>
        </div>
        {vue && (
          <ul className="qg-compteurs" aria-label="Agents par état">
            <li className="st-travail">
              <span className="qg-dot" aria-hidden="true" />
              <strong>{vue.compteurs.travail}</strong> au travail
            </li>
            <li className="st-pause">
              <span className="qg-dot" aria-hidden="true" />
              <strong>{vue.compteurs.pause}</strong> en pause
            </li>
            <li className="st-accord">
              <span className="qg-dot" aria-hidden="true" />
              <strong>{vue.compteurs.accord}</strong> attend{vue.compteurs.accord > 1 ? 'ent' : ''} ton accord
            </li>
          </ul>
        )}
        <div className="qg-maj">
          <div className="qg-maj-texte" role="status">
            {probleme ? (
              <span className="qg-alerte">
                {horsLigne ? <CloudOff aria-hidden="true" /> : <TriangleAlert aria-hidden="true" />}
                {horsLigne ? 'Hors ligne' : 'Données indisponibles'}
                {derniere ? ` · dernières données de ${heureOuDate(derniere, now)}` : ''}
              </span>
            ) : derniere ? (
              <span className="muted">Mis à jour à {heureParis(derniere)}</span>
            ) : (
              <span className="muted">Chargement…</span>
            )}
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={actualiser} disabled={statut === 'chargement' && !!donnees} aria-busy={statut === 'chargement'}>
            <RefreshCw className={statut === 'chargement' ? 'qg-tourne' : undefined} aria-hidden="true" />
            Actualiser
          </button>
        </div>
      </section>

      {!vue ? (
        <div className="panel" style={{ marginTop: 'var(--s-4)' }}>
          {statut === 'erreur' ? <p>Impossible de charger le QG pour l’instant. Réessaie avec « Actualiser ».</p> : <Skeleton lines={5} />}
        </div>
      ) : (
        <div className={`qg-layout${mode === 'plan' ? ' qg-layout-plan' : ''}`}>
          <div className="qg-principal">
            <div className="qg-vue-barre">
              <Segmented<ModeVue>
                label="Affichage du bureau"
                value={mode}
                onChange={changerVue}
                options={[
                  { value: 'plan', label: 'Vue plan' },
                  { value: 'liste', label: 'Vue liste' },
                ]}
              />
            </div>
            {mode === 'plan' ? <Bureau def={donnees!.agents} agents={vue.agents} choisi={choisi?.id ?? null} onOpen={ouvrir} /> : <OpenSpace poles={vue.poles} echelle={echelle} frame={frame} onOpen={ouvrir} />}
          </div>
          <aside className="qg-aside panel" aria-labelledby="qg-fil-titre">
            <h2 className="panel-title" id="qg-fil-titre">
              Activité
            </h2>
            {donnees!.etat.activite.length === 0 ? (
              <p className="small muted">Aucune activité récente.</p>
            ) : (
              <ul className="qg-fil">
                {donnees!.etat.activite.slice(0, NB_FIL).map((e) => (
                  <li key={e.quand + e.agent + e.texte}>
                    <time dateTime={e.quand}>{heureOuDate(e.quand, now)}</time>
                    <span>
                      <strong>{prenoms.get(e.agent) ?? e.agent}</strong> {e.texte}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}

      <FicheAgent
        ouvert={!!choisi}
        agent={derniereFiche.current.agent}
        pole={derniereFiche.current.pole}
        activite={derniereFiche.current.agent ? (donnees?.etat.activite.filter((e) => e.agent === derniereFiche.current.agent!.id).slice(0, 6) ?? []) : []}
        frame={frame}
        now={now}
        onClose={fermer}
      />
    </div>
  );
}
