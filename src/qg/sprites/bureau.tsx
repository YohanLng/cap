/** Poste de travail (32×24) et bulle d'état (8×8). */
import type { ReactElement } from 'react';
import { PAL, SvgPixels, Toile } from './pixels';
import type { StatutAgent } from './personnage';

export const POSTE_L = 32;
export const POSTE_H = 24;

const cachePoste = new Map<boolean, Toile>();

function poste(allume: boolean): Toile {
  const t = new Toile(POSTE_L, POSTE_H);
  const R = (ch: string, x: number, y: number, w: number, h: number) => t.rect(x, y, w, h, PAL[ch]);
  // écran (la tête du personnage dépasse au-dessus)
  R('G', 8, 9, 16, 8);
  R(allume ? 'l' : 'k', 9, 10, 14, 6);
  if (allume) {
    R('G', 10, 11, 4, 1); R('n', 15, 11, 5, 1);
    R('G', 12, 12, 6, 1); R('y', 19, 12, 3, 1);
    R('y', 10, 13, 2, 1); R('G', 13, 13, 6, 1);
    R('n', 12, 14, 3, 1); R('G', 16, 14, 5, 1);
  } else {
    R('G', 10, 11, 1, 1); R('G', 11, 12, 1, 1); R('G', 17, 10, 2, 1); R('G', 16, 11, 2, 1);
    R('r', 22, 16, 1, 1);
  }
  // bureau
  R('m', 2, 17, 28, 1);
  R('b', 2, 18, 28, 1);
  R('G', 3, 19, 26, 1);
  R('b', 4, 20, 2, 4);
  R('b', 26, 20, 2, 4);
  R('G', 4, 23, 2, 1);
  R('G', 26, 23, 2, 1);
  // clavier, souris, tasse, post-it
  R('g', 11, 17, 10, 1);
  for (let x = 12; x < 21; x += 2) R('G', x, 17, 1, 1);
  R('w', 23, 17, 2, 1);
  R('w', 27, 15, 2, 2);
  R('b', 27, 15, 2, 1);
  R('y', 4, 15, 2, 2);
  return t;
}

/** Poste de travail (bureau + écran) ; écran allumé si `allume`. */
export function SpritePoste({ allume, echelle = 3, className }: { allume: boolean; echelle?: number; className?: string }): ReactElement {
  let t = cachePoste.get(allume);
  if (!t) cachePoste.set(allume, (t = poste(allume)));
  return <SvgPixels toile={t} echelle={echelle} className={className} />;
}

const BULLE = ['.kkkkk..', 'kwwwwwk.', 'kwwwwwk.', 'kwwwwwk.', 'kwwwwwk.', '.kkkkk..', '..kwk...', '...k....'];
const cacheBulle = new Map<string, Toile>();

function bulle(statut: StatutAgent, f: number): Toile {
  const t = new Toile(8, 8);
  if (statut === 'pause') {
    t.grille(['kkkkkk..', 'kbbbbkk.', 'kwwwwk.k', 'kwwwwkk.', '.kkkk...'], 0, 3, PAL);
    const x = f % 2 ? 1 : 2;
    [[x, 2], [x + 1, 1], [x, 0], [x + 2, 2], [x + 3, 1]].forEach(([px, py]) => t.point(px!, py!, PAL.g));
    return t;
  }
  t.grille(BULLE, 0, 0, PAL);
  if (statut === 'accord') {
    t.rect(1, 1, 5, 4, PAL.r);
    const c = f % 2 ? PAL.y : PAL.w;
    t.rect(3, 1, 1, 2, c);
    t.point(3, 4, c);
  } else if (statut === 'travail') {
    // trois points qui s'allument un à un : 1, 2, 3, 2
    const n = [1, 2, 3, 2][f % 4]!;
    for (let i = 0; i < 3; i++) t.point(1 + i * 2, 3, i < n ? PAL.G : PAL.g);
    t.point(1, 2, undefined);
  } else {
    // attente : « … » dont un point est plus sombre à tour de rôle
    for (let i = 0; i < 3; i++) t.point(1 + i * 2, 3, i === f % 4 ? PAL.k : PAL.g);
  }
  return t;
}

/** Indicateur au-dessus de la tête : bulle (travail), tasse + vapeur (pause), « … » (attente), « ! » rouge (accord). */
export function SpriteBulle({ statut, echelle = 3, frame = 0 }: { statut: StatutAgent; echelle?: number; frame?: number }): ReactElement | null {
  if (statut === 'absent') return null;
  const n = ({ travail: 4, pause: 2, attente: 4, accord: 2, absent: 1 } as const)[statut];
  const f = Math.abs(Math.trunc(frame)) % n;
  const cle = `${statut}${f}`;
  let t = cacheBulle.get(cle);
  if (!t) cacheBulle.set(cle, (t = bulle(statut, f)));
  return <SvgPixels toile={t} echelle={echelle} />;
}
