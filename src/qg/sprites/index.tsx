/**
 * Contrat des sprites du bureau QG (pixel art), par Lou.
 * L'interface (Léo) n'utilise QUE ces exports. Rendu : SVG de <rect> sur une grille de pixels
 * (shape-rendering crispEdges), mis à l'échelle ×3 ou ×4. Détail : personnage.tsx (agents),
 * bureau.tsx (poste, bulle), decor.tsx (plantes, café, canapé, tapis), donnees.ts (grilles).
 */
import type { ReactElement } from 'react';
import { SpriteAgentImpl, type StatutAgent } from './personnage';

export type { StatutAgent } from './personnage';
export { nbFrames, PERSO_H, PERSO_L } from './personnage';
export { POSTE_H, POSTE_L, SpriteBulle, SpritePoste } from './bureau';
export { DECOR_TAILLES, SpriteDecor, type TypeDecor } from './decor';

export interface SpriteProps {
  /** Identifiant de l'agent (`agents.json` → agents[].id). Id inconnu = sprite générique. */
  id: string;
  /** Couleur du pôle (`agents.json` → poles[].couleur), portée par la tenue. */
  couleur: string;
  statut: StatutAgent;
  /** Échelle d'affichage (1 pixel art = `echelle` px CSS). Défaut 3. */
  echelle?: number;
  /** Image de l'animation à afficher (0, 1, 2…). Tout entier ≥ 0 accepté (modulo `nbFrames`). */
  frame?: number;
  className?: string;
}

/** Personnage seul (décoratif : aria-hidden, le libellé est porté par le bouton parent). */
export function SpriteAgent(props: SpriteProps): ReactElement {
  return <SpriteAgentImpl {...props} />;
}
