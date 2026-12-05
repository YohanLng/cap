import { memo } from 'react';
import { nbFrames, PERSO_H, POSTE_H, POSTE_L, SpriteAgent, SpriteBulle, SpritePoste } from './sprites';
import { libelleAgent, type AgentVue, type PoleVue } from './donnees';

/** Décalage vertical du poste sous le personnage, en pixels art (la tête dépasse au-dessus de l'écran). */
const DECALAGE = 5;

const PosteAgent = memo(function PosteAgent({ agent, couleur, echelle, frame, onOpen }: { agent: AgentVue; couleur: string; echelle: number; frame: number; onOpen: (id: string) => void }) {
  const f = frame % nbFrames(agent.statut);
  const haut = Math.max(PERSO_H, DECALAGE + POSTE_H);
  return (
    <button type="button" className={`qg-agent st-${agent.statut}`} aria-label={libelleAgent(agent)} onClick={() => onOpen(agent.id)}>
      <span className="qg-scene" style={{ width: POSTE_L * echelle, height: haut * echelle }} aria-hidden="true">
        <SpriteAgent className="qg-perso" id={agent.id} couleur={couleur} statut={agent.statut} echelle={echelle} frame={f} />
        <SpritePoste className="qg-poste" allume={agent.statut === 'travail'} echelle={echelle} />
        {agent.statut !== 'absent' && (
          <span className="qg-bulle">
            <SpriteBulle statut={agent.statut} echelle={echelle} frame={f} />
          </span>
        )}
      </span>
      <span className="qg-nom" aria-hidden="true">
        <span className="qg-dot" />
        {agent.prenom}
      </span>
    </button>
  );
});

export function OpenSpace({ poles, echelle, frame, onOpen }: { poles: PoleVue[]; echelle: number; frame: number; onOpen: (id: string) => void }) {
  const cellule = POSTE_L * echelle;
  return (
    <div className="qg-space" style={{ ['--cell' as string]: `${cellule}px` }}>
      {poles.map((p) => (
        <section key={p.id} className="qg-zone" style={{ ['--pc' as string]: p.couleur, ['--n' as string]: Math.min(p.agents.length, 3) }} aria-labelledby={`pole-${p.id}`}>
          <h3 className="qg-zone-titre" id={`pole-${p.id}`}>
            {p.nom}
          </h3>
          <div className="qg-zone-agents">
            {p.agents.map((a) => (
              <PosteAgent key={a.id} agent={a} couleur={p.couleur} echelle={echelle} frame={frame} onOpen={onOpen} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
