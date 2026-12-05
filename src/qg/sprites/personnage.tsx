/** Composition d'un personnage 16×24 : corps, tête, coiffure, accessoires, bras selon l'état. */
import type { ReactElement } from 'react';
import { ACCESSOIRES, COIFFURES, HAUTS, OBJETS, PERSOS, PERSO_GENERIQUE } from './donnees';
import { CHEVEUX, PAL, PEAUX, paletteTeinte, SvgPixels, Toile } from './pixels';

export type StatutAgent = 'travail' | 'pause' | 'attente' | 'accord' | 'absent';
export const PERSO_L = 16;
export const PERSO_H = 24;

const IMAGES: Record<StatutAgent, number> = { travail: 4, pause: 4, attente: 4, accord: 2, absent: 1 };
export const nbFrames = (statut: StatutAgent): number => IMAGES[statut] ?? 1;

const JAMBES = ['.pppppp.', '.pppppp.', '.pp..pp.', '.pp..pp.', 'kkk..kkk'];
const TORSE = ['ccsssscC', 'cccssccC', 'cccccccC', 'cccccccC', 'cccccccC', 'cccccccC', 'cccccccC', 'cccccccC', 'CCCCCCCC'];

/** Bras droit levé qui salue (accord) : deux positions. */
type Pt = readonly [string, number, number];
const SALUT: Pt[] = [['c', 12, 10], ['c', 12, 9], ['c', 13, 8], ['s', 13, 7], ['s', 13, 6]];
const SALUT2: Pt[] = [['c', 12, 10], ['c', 12, 9], ['c', 13, 8], ['c', 13, 7], ['s', 14, 6], ['s', 14, 5]];
/** Hauteur des mains au clavier selon l'image (main droite, main gauche). */
const FRAPPE_D = [15, 14, 14, 15];
const FRAPPE_G = [14, 15, 14, 15];

function dessiner(id: string, couleur: string, statut: StatutAgent, f: number): Toile {
  const a = Object.hasOwn(PERSOS, id) ? PERSOS[id] : PERSO_GENERIQUE;
  const pal: Record<string, string> = { ...paletteTeinte(couleur), s: PEAUX[a.peau] ?? PEAUX[1]!, h: CHEVEUX[a.cheveux] ?? PAL.k!, p: PAL[a.bas] ?? PAL.p! };
  const t = new Toile(PERSO_L, PERSO_H);
  const pose = (pts: readonly Pt[]) => pts.forEach(([ch, x, y]) => t.point(x, y, pal[ch]));
  const objet = a.objet && !(a.objet === 'tasse' && statut === 'pause') ? OBJETS[a.objet] : undefined;
  const typing = statut === 'travail';

  // jambes, torse, cou
  t.grille(JAMBES, 4, 19, pal);
  t.grille(TORSE, 4, 10, pal);
  t.rect(7, 9, 2, 1, pal.s);
  if (a.haut) t.grille(HAUTS[a.haut]![2], HAUTS[a.haut]![0], HAUTS[a.haut]![1], pal);

  // bras gauche : tient l'objet (main à hauteur de poitrine) ou pend / tape
  if (objet) {
    pose([['c', 3, 10], ['c', 3, 11], ['s', 3, 12], ['s', 3, 13]]);
    t.grille(objet, 0, 14 - objet.length, pal);
  } else if (typing) {
    const hy = FRAPPE_G[f] ?? 14;
    pose([['c', 3, 10], ['c', 3, 11], ['c', 3, 12], ['C', 4, 13], ['s', 5, hy], ['s', 6, hy]]);
  } else pose([['c', 3, 10], ['c', 3, 11], ['c', 3, 12], ['c', 3, 13], ['c', 3, 14], ['s', 3, 15], ['s', 3, 16]]);

  // bras droit selon l'état
  if (statut === 'accord') pose(f % 2 ? SALUT2 : SALUT);
  else if (statut === 'pause') {
    const haut = f % 4 === 1 || f % 4 === 2;
    const my = haut ? 7 : 11;
    pose([['c', 12, 10], ['c', 12, 11], ['s', 12, haut ? 9 : 12]]);
    t.grille(['bbb', 'www', 'www'], haut ? 11 : 13, my, pal);
    if (haut) t.point(12, 10, pal.c);
  } else if (typing) {
    const hy = FRAPPE_D[f] ?? 15;
    pose([['c', 12, 10], ['c', 12, 11], ['c', 12, 12], ['C', 11, 13], ['s', 9, hy], ['s', 10, hy]]);
  } else pose([['c', 12, 10], ['c', 12, 11], ['c', 12, 12], ['c', 12, 13], ['c', 12, 14], ['s', 12, 15], ['s', 12, 16]]);

  // tête : visage, coiffure, accessoires, puis yeux et bouche
  t.rect(5, 3, 6, 6, pal.s);
  const [cx, cy, cr] = COIFFURES[a.coiffure] ?? COIFFURES.court!;
  t.grille(cr, cx, cy, pal);
  for (const nom of (a.tete ?? '').split(' ').filter(Boolean)) {
    const g = ACCESSOIRES[nom];
    if (g) t.grille(g[2], g[0], g[1], pal);
  }
  const clin = statut === 'attente' && f % 4 === 3;
  const ey = typing ? 6 : 5;
  if (!clin) {
    t.point(6, ey, pal.k);
    t.point(9, ey, pal.k);
    if (statut === 'accord') {
      t.point(6, ey + 1, pal.k);
      t.point(9, ey + 1, pal.k);
    }
  }
  if (statut === 'accord') t.rect(7, 7, 2, 1, pal.k);
  else t.rect(7, 7, 2, 1, pal.b);
  return t;
}

/** Silhouette fantôme du poste vide (une seule teinte). */
function fantome(t: Toile): Toile {
  const o = new Toile(t.l, t.h);
  t.px.forEach((c, i) => c && o.point(i % t.l, Math.floor(i / t.l), PAL.g));
  return o;
}

const cache = new Map<string, Toile>();

/** Personnage seul (décoratif : aria-hidden, le libellé est porté par le bouton parent). */
export function SpriteAgentImpl({ id, couleur, statut, echelle = 3, frame = 0, className }: { id: string; couleur: string; statut: StatutAgent; echelle?: number; frame?: number; className?: string }): ReactElement {
  const f = Math.abs(Math.trunc(frame)) % nbFrames(statut);
  const cle = `${id}|${couleur}|${statut}|${f}`;
  let t = cache.get(cle);
  if (!t) {
    t = dessiner(id, couleur, statut === 'absent' ? 'attente' : statut, statut === 'absent' ? 0 : f);
    if (statut === 'absent') t = fantome(t);
    cache.set(cle, t);
  }
  return <SvgPixels toile={t} echelle={echelle} className={className} opacity={statut === 'absent' ? 0.3 : undefined} />;
}
