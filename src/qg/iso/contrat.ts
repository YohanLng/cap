/**
 * Bureau V2 — contrat entre les trois parties de la vue isométrique.
 *  - Sacha : plan du bureau, chemins, simulation (src/qg/iso/plan.ts, chemins.ts, simulation.ts) — logique pure, testable.
 *  - Lou   : sprites isométriques en données de pixels (src/qg/iso/sprites/).
 *  - Léo   : rendu canvas, caméra (déplacement, zoom), clic → fiche (src/qg/iso/Bureau.tsx…).
 * Ce fichier ne contient que des types et des constantes : chacun l'importe, personne ne le modifie seul.
 */
import type { StatutAgent } from '../sprites';

export type { StatutAgent };

/* ---------- Projection isométrique (2:1) ---------- */
/** Une case du sol fait 32×16 pixels art à l'écran. */
export const TUILE_L = 32;
export const TUILE_H = 16;
/** Case (gx, gy) → coin haut du losange, en pixels art : x = (gx - gy) * 16, y = (gx + gy) * 8. */
export function versEcran(gx: number, gy: number): { x: number; y: number } {
  return { x: (gx - gy) * (TUILE_L / 2), y: (gx + gy) * (TUILE_H / 2) };
}

/* ---------- Images en pixels (produites par Lou, dessinées par Léo) ---------- */
export interface ImagePixels {
  l: number;
  h: number;
  /** Point d'ancrage dans l'image (pieds du personnage, centre de la base d'un meuble) : il est posé sur le centre de la case. */
  ancreX: number;
  ancreY: number;
  /** l×h couleurs '#rrggbb' en lignes (de haut en bas), null = transparent. */
  px: (string | null)[];
}

/** Directions isométriques : vers le haut-droite de l'écran (ne), haut-gauche (no), bas-droite (se), bas-gauche (so). */
export type Direction = 'ne' | 'no' | 'se' | 'so';
export type Pose = 'debout' | 'marche' | 'assis' | 'tape' | 'tasse' | 'discute';

/** Sols et murs. */
export type TypeSol = 'parquet' | 'moquette' | 'carrelage' | 'beton';
/** Meubles et objets posés sur une case (orientés par Direction). */
export type TypeObjet =
  | 'bureau' // meuble d'un poste (bureau + écran + chaise), ancré sur la case d'assise : dessiné à partir de `Poste`, jamais posé dans `Plan.objets`
  | 'bureau-directeur' // idem, pour le poste du Directeur (`Poste.directeur`)
  | 'machine-cafe'
  | 'comptoir'
  | 'table-haute'
  | 'table-reunion'
  | 'chaise'
  | 'canape'
  | 'plante'
  | 'toilettes'
  | 'lavabo'
  | 'porte'
  | 'etagere'
  | 'tableau-blanc';

/* ---------- Plan du bureau (produit par Sacha) ---------- */
export interface Case {
  sol: TypeSol | null; // null = vide (hors plateforme)
  /** Murs bas sur les bords nord/ouest de la case (vue isométrique : on ne dessine que ces deux côtés). */
  murN?: boolean;
  murO?: boolean;
  /** Teinte de zone (couleur du pôle) pour le tapis/sol, facultative. */
  teinte?: string;
  marchable: boolean;
}

export interface Objet {
  type: TypeObjet;
  gx: number;
  gy: number;
  direction: Direction;
  /** Teinte (couleur du pôle pour un tapis, un canapé…). */
  teinte?: string;
}

export type TypeLieu = 'cafe' | 'toilettes' | 'canape' | 'reunion' | 'plante' | 'fenetre';

/** Point d'intérêt où un agent peut se tenir (case marchable + direction du regard). */
export interface Lieu {
  type: TypeLieu;
  gx: number;
  gy: number;
  direction: Direction;
}

export interface Poste {
  agentId: string;
  pole: string;
  /** Case d'assise (marchable) et regard vers l'écran. */
  gx: number;
  gy: number;
  direction: Direction;
  /** Poste du Directeur : le meuble dessiné est `bureau-directeur` (sinon `bureau`). */
  directeur?: boolean;
}

export interface Zone {
  id: string; // id du pôle, ou 'cafeteria', 'toilettes', 'detente', 'reunion'
  nom: string;
  couleur?: string;
  x: number; // rectangle en cases
  y: number;
  l: number;
  h: number;
}

export interface Plan {
  largeur: number; // en cases
  hauteur: number;
  cases: Case[]; // largeur × hauteur, ligne par ligne (index = gy * largeur + gx)
  objets: Objet[];
  postes: Poste[];
  lieux: Lieu[];
  zones: Zone[];
}

/* ---------- Simulation (produite par Sacha) ---------- */
export type Activite = 'au-poste' | 'marche' | 'cafe' | 'toilettes' | 'canape' | 'discute' | 'reunion' | 'absent';

export interface EtatVisuel {
  id: string;
  /** Position continue en cases (le centre de la case (gx, gy) vaut gx + 0.5, gy + 0.5). */
  x: number;
  y: number;
  direction: Direction;
  pose: Pose;
  activite: Activite;
  /** Statut réel (etat.json) : sert aux bulles (accord « ! », attente « … »). */
  statut: StatutAgent;
  /** Indicateur à afficher au-dessus de la tête, ou null. */
  bulle: 'travail' | 'cafe' | 'attente' | 'accord' | 'discute' | null;
}
