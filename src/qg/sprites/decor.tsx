/** Décor du bureau : plantes, machine à café, canapé, tapis teinté. */
import type { ReactElement } from 'react';
import { paletteTeinte, SvgPixels, Toile } from './pixels';

export type TypeDecor = 'plante' | 'cactus' | 'cafe' | 'canape' | 'tapis';

const GRILLES: Record<'plante' | 'cactus' | 'cafe', readonly string[]> = {
  plante: [
    '.....n......', '..n..nn..e..', '.nn.nnn.ee..', '.nnnnnnneee.', '..nnenneeen.', '.nnnnnnenn..', '..nnennnn...', '...nnnen....',
    '....nnn.....', '.....e......', '.oooooooooo.', '..oooooooo..', '..oooooooo..', '..oooooooo..', '...oooooo...', '...bbbbbb...',
  ],
  cactus: [
    '....nn....', '....nn..n.', 'n...nn..n.', 'nn..nn.nn.', '.nnnnnnn..', '....nn....', '....nn....', '..oooooo..', '..oooooo..', '...oooo...', '...bbbb...',
  ],
  cafe: [
    '..kkkkkkkkkk..', '.kGGGGGGGGGGk.', '.kGggggggggGk.', '.kGgllllllgGk.', '.kGgllllllgGk.', '.kGggrgygngGk.', '.kGGGGGGGGGGk.', '.kGGGkkkkGGGk.',
    '.kGGGkGGkGGGk.', '.kGGGGkkGGGGk.', '.kGGGGGGGGGGk.', '.kGGggggggGGk.', '.kGgwwwwwwgGk.', '.kGgwbbbbwgGk.', '.kGgwwwwwwgGk.', '.kGgggggggGGk.',
    '.kGGGGGGGGGGk.', '.kGGGGGGGGGGk.', '.kkkkkkkkkkkk.', '..kk......kk..',
  ],
};

/** Taille de chaque décor en pixels art (le tapis accepte largeur / hauteur). */
export const DECOR_TAILLES: Record<TypeDecor, readonly [number, number]> = {
  plante: [12, 16],
  cactus: [10, 11],
  cafe: [14, 20],
  canape: [28, 14],
  tapis: [32, 16],
};

function canape(t: Toile, pal: Record<string, string>): void {
  const R = (ch: string, x: number, y: number, w: number, h: number) => t.rect(x, y, w, h, pal[ch]);
  R('C', 2, 0, 24, 7);
  R('c', 3, 1, 10, 5);
  R('c', 15, 1, 10, 5);
  R('L', 3, 1, 10, 1);
  R('L', 15, 1, 10, 1);
  R('C', 0, 4, 4, 9);
  R('c', 1, 5, 2, 7);
  R('C', 24, 4, 4, 9);
  R('c', 25, 5, 2, 7);
  R('c', 4, 7, 20, 4);
  R('C', 13, 7, 2, 4);
  R('L', 4, 7, 9, 1);
  R('L', 15, 7, 9, 1);
  R('C', 2, 11, 24, 2);
  R('k', 3, 13, 2, 1);
  R('k', 23, 13, 2, 1);
}

function tapis(t: Toile, pal: Record<string, string>): void {
  const { l, h } = t;
  t.rect(1, 0, l - 2, h, pal.C);
  t.rect(0, 1, l, h - 2, pal.C);
  t.rect(1, 1, l - 2, h - 2, pal.c);
  t.rect(3, 3, l - 6, h - 6, pal.L);
  t.rect(4, 4, l - 8, h - 8, pal.c);
  for (let x = 6; x < l - 6; x += 4) for (let y = 6 + (((x - 6) / 4) % 2) * 2; y < h - 6; y += 4) t.point(x, y, pal.L);
  for (let y = 1; y < h - 1; y += 2) {
    t.point(0, y, pal.m);
    t.point(l - 1, y, pal.m);
  }
}

/** Élément de décor ; `couleur` teinte le canapé et le tapis (couleur de pôle). */
export function SpriteDecor({ type, couleur = '#6c757d', echelle = 3, largeur, hauteur, className }: { type: TypeDecor; couleur?: string; echelle?: number; largeur?: number; hauteur?: number; className?: string }): ReactElement {
  const [l0, h0] = DECOR_TAILLES[type];
  const t = new Toile(type === 'tapis' ? Math.max(8, largeur ?? l0) : l0, type === 'tapis' ? Math.max(8, hauteur ?? h0) : h0);
  const pal = paletteTeinte(couleur);
  if (type === 'canape') canape(t, pal);
  else if (type === 'tapis') tapis(t, pal);
  else t.grille(GRILLES[type], 0, 0, pal);
  return <SvgPixels toile={t} echelle={echelle} className={className} />;
}
