/**
 * Contrat des sprites du bureau QG (pixel art).
 * Lou (pixel art) remplit ce dossier ; l'interface (Léo) n'utilise QUE ces exports.
 * Rendu : SVG de <rect> sur une grille de pixels, affiché avec `image-rendering: pixelated`
 * (ou shape-rendering="crispEdges"), mis à l'échelle ×3 ou ×4.
 *
 * VERSION PROVISOIRE : silhouettes simples, à remplacer par Lou.
 */
import type { ReactElement } from 'react';

/** États affichés dans le bureau (identiques à `etat.json` → agents[id].statut). */
export type StatutAgent = 'travail' | 'pause' | 'attente' | 'accord' | 'absent';

export interface SpriteProps {
  /** Identifiant de l'agent (`agents.json` → agents[].id). Id inconnu = sprite générique. */
  id: string;
  /** Couleur du pôle (`agents.json` → poles[].couleur), portée par la tenue. */
  couleur: string;
  statut: StatutAgent;
  /** Échelle d'affichage (1 pixel art = `echelle` px CSS). Défaut 3. */
  echelle?: number;
  /** Image de l'animation à afficher (0, 1, 2…). L'interface l'incrémente ; ignorer si statique. */
  frame?: number;
  className?: string;
}

/** Taille de la grille d'un personnage, en pixels art. */
export const PERSO_L = 16;
export const PERSO_H = 24;

/** Nombre d'images de la boucle d'animation pour un statut (1 = statique). */
export function nbFrames(_statut: StatutAgent): number {
  return 2;
}

/** Personnage seul (décoratif : aria-hidden, le libellé est porté par le bouton parent). */
export function SpriteAgent({ couleur, statut, echelle = 3, frame = 0, className }: SpriteProps): ReactElement {
  const bob = statut === 'travail' && frame % 2 === 1 ? 1 : 0;
  return (
    <svg
      className={className}
      width={PERSO_L * echelle}
      height={PERSO_H * echelle}
      viewBox={`0 0 ${PERSO_L} ${PERSO_H}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      opacity={statut === 'absent' ? 0.25 : 1}
    >
      <rect x={5} y={2 + bob} width={6} height={6} fill="#f1c7a0" />
      <rect x={5} y={1 + bob} width={6} height={2} fill="#3b2a20" />
      <rect x={4} y={9} width={8} height={9} fill={couleur} />
      <rect x={5} y={18} width={2} height={5} fill="#2d3540" />
      <rect x={9} y={18} width={2} height={5} fill="#2d3540" />
    </svg>
  );
}

/** Poste de travail (bureau + écran) ; écran allumé si `allume`. Grille 32×24 recommandée. */
export const POSTE_L = 32;
export const POSTE_H = 24;
export function SpritePoste({ allume, echelle = 3, className }: { allume: boolean; echelle?: number; className?: string }): ReactElement {
  return (
    <svg className={className} width={POSTE_L * echelle} height={POSTE_H * echelle} viewBox={`0 0 ${POSTE_L} ${POSTE_H}`} shapeRendering="crispEdges" aria-hidden="true">
      <rect x={10} y={4} width={12} height={9} fill="#2b2f36" />
      <rect x={11} y={5} width={10} height={7} fill={allume ? '#8fd3ff' : '#1a1d22'} />
      <rect x={15} y={13} width={2} height={3} fill="#2b2f36" />
      <rect x={2} y={16} width={28} height={3} fill="#a0703f" />
      <rect x={4} y={19} width={2} height={5} fill="#7a5230" />
      <rect x={26} y={19} width={2} height={5} fill="#7a5230" />
    </svg>
  );
}

/** Petit indicateur au-dessus de la tête : « ! » pour accord, « … » pour attente, bulle pour travail, tasse pour pause. */
export function SpriteBulle({ statut, echelle = 3, frame = 0 }: { statut: StatutAgent; echelle?: number; frame?: number }): ReactElement | null {
  if (statut === 'absent') return null;
  const c = statut === 'accord' ? '#e5484d' : '#ffffff';
  return (
    <svg width={8 * echelle} height={8 * echelle} viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden="true">
      <rect x={0} y={0} width={8} height={6} fill={c} opacity={frame % 2 ? 0.85 : 1} />
      <rect x={2} y={6} width={2} height={2} fill={c} />
    </svg>
  );
}
