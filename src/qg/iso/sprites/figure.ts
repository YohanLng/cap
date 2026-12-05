/**
 * Figure d'un personnage en repère logique 16×28 (tête de 8, buste de 10, jambes de 7), de face ou de dos.
 * Les identités viennent du V1 (src/qg/sprites/donnees.ts) : coiffure, peau, accessoires, objet tenu, tenue.
 * Lumière : en haut à gauche, donc le côté droit du corps est toujours le plus sombre.
 * Marge de 1 pixel tout autour pour le contour : toile 18×30, origine logique (1, 1).
 */
import type { Direction, Pose } from '../contrat';
import { ACCESSOIRES, COIFFURES, HAUTS, OBJETS, PERSOS, PERSO_GENERIQUE, type Perso } from '../../sprites/donnees';
import { CHEVEUX, PAL, PEAUX, paletteTeinte } from '../../sprites/pixels';
import { nuance, Toile } from './outils';

export const PERSO_L = 18;
export const PERSO_H = 30;
export const PERSO_OX = 1;
export const PERSO_OY = 1;
/** Ancre : milieu des pieds (rangée des chaussures). */
export const PERSO_ANCRE_X = 9;
export const PERSO_ANCRE_Y = 28;

export function nouvellePersoToile(mir: boolean): Toile {
  const t = new Toile(PERSO_L, PERSO_H, PERSO_OX, PERSO_OY);
  t.mir = mir;
  return t;
}

export const estDos = (d: Direction): boolean => d === 'ne' || d === 'no';
export const estMiroir = (d: Direction): boolean => d === 'so' || d === 'no';

export function persoDe(id: string): Perso {
  return Object.hasOwn(PERSOS, id) ? PERSOS[id] : PERSO_GENERIQUE;
}

export function paletteDe(a: Perso, couleur: string): Record<string, string> {
  const peau = PEAUX[a.peau] ?? PEAUX[1]!;
  const cheveux = CHEVEUX[a.cheveux] ?? PAL.k!;
  return {
    ...paletteTeinte(couleur),
    s: peau,
    S: nuance(peau, 0.8),
    h: cheveux,
    p: PAL[a.bas] ?? PAL.p!,
    k: '#26232f',
  };
}

const TORSE_FACE = ['ccsssscC', 'cccssccC', 'cccccccC', 'cccccccC', 'cccccccC', 'cccccccC', 'cccccccC', 'cccccccC', 'cccccccC', 'CCCCCCCC'];
const TORSE_DOS = ['cccccccC', 'cccccccC', 'cccccccC', 'cccccccC', 'cccccccC', 'cccccccC', 'cccccccC', 'cccccccC', 'cccccccC', 'CCCCCCCC'];

/** Accessoires qui n'ont de sens que de face. */
const SEULEMENT_FACE = new Set(['lunettes', 'monocle', 'barbe', 'barbiche']);

export interface OptFigure {
  dos: boolean;
  pose: Pose;
  frame: number;
  /** Assis : pas de jambes ni de bras (dessinés par l'appelant). */
  assis?: boolean;
  /** Pas d'objet tenu (assis). */
  sansObjet?: boolean;
}

/** Manche d'un bras : pixel à (x, y) logique, sombre si le côté final est le côté droit. */
function manche(t: Toile, pal: Record<string, string>, x: number, y: number): void {
  const xf = t.mir ? 15 - x : x;
  t.pm(x, y, xf >= 8 ? pal.C : pal.c);
}

function bras(t: Toile, pal: Record<string, string>, x: number, y: number, nManche: number, nMain = 2): void {
  for (let i = 0; i < nManche; i++) manche(t, pal, x, y + i);
  for (let i = 0; i < nMain; i++) t.pm(x, y + nManche + i, pal.s);
}

function tete(t: Toile, a: Perso, pal: Record<string, string>, o: OptFigure, dy: number): void {
  const aucune = a.coiffure === 'aucune';
  const accessoires = (a.tete ?? '').split(' ').filter(Boolean);
  const capuche = accessoires.includes('capuche');
  if (!o.dos) {
    t.rect(5, 4 + dy, 6, 6, pal.s);
  } else {
    const fond = a.coiffure === 'chauve' ? pal.s : aucune && capuche ? pal.C : pal.h;
    t.rect(5, 4 + dy, 6, 6, fond);
    // oreilles pour les chauves vus de dos
    if (a.coiffure === 'chauve') {
      t.pm(4, 6 + dy, pal.s);
      t.pm(11, 6 + dy, pal.s);
    }
  }
  const [cx, cy, rows] = COIFFURES[a.coiffure] ?? COIFFURES.court!;
  t.grille(rows, cx, cy + 1 + dy, pal, true);
  if (o.dos) {
    // cheveux longs : tombent dans le dos
    if (a.coiffure === 'long') t.rect(4, 6 + dy, 8, 8, pal.h);
    if (a.coiffure === 'bob') t.rect(4, 6 + dy, 8, 5, pal.h);
    if (a.coiffure === 'chignon') t.rect(5, 8 + dy, 6, 2, pal.h);
  }
  for (const nom of accessoires) {
    if (o.dos && SEULEMENT_FACE.has(nom)) continue;
    const g = ACCESSOIRES[nom];
    if (g) t.grille(g[2], g[0], g[1] + 1 + dy, pal, true);
  }
  if (!o.dos) {
    const ey = 6 + dy;
    t.pm(6, ey, pal.k);
    t.pm(9, ey, pal.k);
    const parle = o.pose === 'discute' && o.frame % 2 === 1;
    const bouche = nuance(pal.s!, 0.58);
    if (parle) {
      t.rectm(8, 8 + dy, 2, 2, '#6b2f33');
    } else {
      t.rectm(8, 8 + dy, 2, 1, bouche);
    }
  }
}

/** Dessine le personnage debout (ou assis sans jambes/bras). Retourne la toile 18×30. */
export function figure(id: string, couleur: string, dir: Direction, o: OptFigure): Toile {
  const a = persoDe(id);
  const pal = paletteDe(a, couleur);
  const t = nouvellePersoToile(estMiroir(dir));
  const oyBase = t.oy;
  const marche = o.pose === 'marche';
  const f = ((Math.trunc(o.frame) % 4) + 4) % 4;

  // ----- jambes (fixes, hors rebond) -----
  if (!o.assis) {
    t.rect(5, 20, 6, 3, pal.p);
    t.rect(8, 20, 3, 3, nuance(pal.p!, 0.82));
    type Jambe = { x: number; long: number; dx: number };
    let gauche: Jambe = { x: 5, long: 4, dx: 0 };
    let droite: Jambe = { x: 9, long: 4, dx: 0 };
    if (marche) {
      if (f === 0) {
        gauche = { x: 5, long: 2, dx: -1 };
        droite = { x: 9, long: 4, dx: 1 };
      } else if (f === 1) {
        gauche = { x: 5, long: 3, dx: 0 };
      } else if (f === 2) {
        gauche = { x: 5, long: 4, dx: 1 };
        droite = { x: 9, long: 2, dx: -1 };
      } else {
        droite = { x: 9, long: 3, dx: 0 };
      }
    }
    for (const [j, ton] of [[gauche, 1], [droite, 0.82]] as const) {
      const x = j.x + j.dx;
      t.rect(x, 23, 2, j.long, nuance(pal.p!, ton));
      // chaussure : 3 pixels de large, jamais plus bas que la rangée 27
      t.rect(x - 1, 23 + j.long, 3, 1, pal.k);
      t.p(x - 1, 23 + j.long, nuance(pal.k!, 1.6));
    }
  }

  // ----- haut du corps (rebond vertical) -----
  let dy = 0;
  if (marche && (f === 1 || f === 3)) dy = -1;
  if (o.pose === 'debout' && o.frame % 2 === 1) dy = 1;
  t.oy = oyBase + dy;

  const torse = o.dos ? TORSE_DOS : TORSE_FACE;
  t.grille(torse, 4, 11, pal);
  t.rect(7, 10, 2, 1, pal.s); // cou
  if (o.dos) t.rect(7, 10, 2, 1, a.coiffure === 'chauve' ? pal.s : pal.h);
  if (a.haut && (!o.dos || a.haut === 'echarpe')) {
    const [hx, hy, rows] = HAUTS[a.haut]!;
    t.grille(rows, hx, hy + 1, pal);
  }

  if (!o.assis) {
    const objetNom = a.objet && !o.sansObjet && !(a.objet === 'tasse' && o.pose === 'tasse') ? a.objet : undefined;
    const tasse = o.pose === 'tasse';
    // bras gauche : tient l'objet, ou balance
    const objet = objetNom ? OBJETS[objetNom] : undefined;
    const balG = marche ? [1, 0, -1, 0][f]! : 0;
    const balD = marche ? [-1, 0, 1, 0][f]! : 0;
    if (objet) {
      bras(t, pal, 3, 11, 2, 2);
      t.grille(objet, 0, 15 - objet.length, pal, true);
    } else {
      bras(t, pal, 3, 11, 5 + balG, 2);
    }
    // bras droit : tasse, geste, ou balancement
    if (tasse) {
      const haut = o.frame % 2 === 0;
      manche(t, pal, 12, 11);
      manche(t, pal, 12, 12);
      t.pm(12, haut ? 10 : 13, pal.s);
      t.grille(['bbb', 'www', 'www'], haut ? 11 : 13, haut ? 8 : 12, pal, true);
    } else if (o.pose === 'discute') {
      if (o.frame % 2 === 0) {
        manche(t, pal, 12, 11);
        manche(t, pal, 13, 11);
        manche(t, pal, 14, 10);
        t.pm(14, 9, pal.s);
        t.pm(14, 8, pal.s);
      } else {
        manche(t, pal, 12, 11);
        manche(t, pal, 13, 10);
        manche(t, pal, 14, 9);
        t.pm(14, 8, pal.s);
        t.pm(15, 7, pal.s);
      }
    } else {
      bras(t, pal, 12, 11, 5 + balD, 2);
    }
  }
  tete(t, a, pal, o, 0);
  t.oy = oyBase;
  return t;
}
