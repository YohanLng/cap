/**
 * Outils pixel art du bureau QG : palette, toile de pixels, fusion en <rect> SVG.
 * Palette fixe : 24 couleurs (4 peaux, 7 cheveux, 13 communes) + déclinaisons de la couleur du pôle.
 */
import type { ReactElement } from 'react';

/** Couleurs communes (une lettre = une couleur dans les grilles de sprites). */
export const PAL: Record<string, string> = {
  k: '#1d1f26', // contour, yeux, cheveux noirs
  w: '#ffffff',
  p: '#34405a', // pantalon bleu nuit
  g: '#8d95a1',
  G: '#4a5160',
  b: '#8a5a2b', // bois, café
  y: '#f2c94c',
  r: '#e5484d',
  n: '#3fb27f',
  e: '#2a7a50', // vert foncé
  l: '#8fd3ff', // bleu clair (écrans)
  m: '#f1e6c8', // crème
  o: '#e8833a', // orange
};
export const PEAUX = ['#f6d3b3', '#e2aa80', '#b57a4f', '#6e4529'];
export const CHEVEUX: Record<string, string> = {
  noir: PAL.k!,
  brun: '#5a3820',
  blond: '#d9a441',
  roux: '#a8432a',
  gris: '#b3b8c2',
  bleu: '#3a5ca8',
  rose: '#d9669f',
  teal: '#2fa79a',
};

/** Mélange une couleur #rrggbb avec du noir (f < 1) ou du blanc (f > 1). */
export function nuance(hex: string, f: number): string {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const x = f <= 1 ? v * f : v + (255 - v) * (f - 1);
    return Math.max(0, Math.min(255, Math.round(x)));
  });
  return `#${ch.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Palette d'un personnage ou d'un décor teinté : lettres communes + c (pôle), C (foncé), L (clair). */
export function paletteTeinte(couleur: string): Record<string, string> {
  return { ...PAL, c: couleur, C: nuance(couleur, 0.68), L: nuance(couleur, 1.35) };
}

/** Toile de pixels : chaque case porte une couleur CSS ou rien. */
export class Toile {
  readonly px: (string | undefined)[];
  constructor(readonly l: number, readonly h: number) {
    this.px = new Array<string | undefined>(l * h).fill(undefined);
  }
  point(x: number, y: number, couleur: string | undefined): void {
    if (couleur && x >= 0 && y >= 0 && x < this.l && y < this.h) this.px[y * this.l + x] = couleur;
  }
  /** Pose une grille de caractères (« . » ou espace = transparent) à partir de (x0, y0). */
  grille(rows: readonly string[], x0: number, y0: number, pal: Record<string, string>): void {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const ch = row[i]!;
        if (ch !== '.' && ch !== ' ') this.point(x0 + i, y0 + j, pal[ch]);
      }
    });
  }
  rect(x: number, y: number, w: number, h: number, couleur: string | undefined): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.point(x + i, y + j, couleur);
  }
  /** Rectangles fusionnés (lignes de même couleur regroupées, puis colonnes identiques). */
  rects(): ReactElement[] {
    type R = { x: number; y: number; w: number; h: number; f: string };
    const ouverts = new Map<string, R>();
    const tous: R[] = [];
    for (let y = 0; y < this.h; y++) {
      const vus = new Set<string>();
      let x = 0;
      while (x < this.l) {
        const f = this.px[y * this.l + x];
        if (!f) {
          x++;
          continue;
        }
        let w = 1;
        while (x + w < this.l && this.px[y * this.l + x + w] === f) w++;
        const cle = `${x}|${w}|${f}`;
        const prev = ouverts.get(cle);
        if (prev && prev.y + prev.h === y) prev.h++;
        else {
          const r = { x, y, w, h: 1, f };
          ouverts.set(cle, r);
          tous.push(r);
        }
        vus.add(cle);
        x += w;
      }
    }
    return tous.map((r) => <rect key={`${r.x},${r.y},${r.w},${r.h}`} x={r.x} y={r.y} width={r.w} height={r.h} fill={r.f} />);
  }
}

/** Enveloppe SVG commune : net à toutes les tailles, décoratif. */
export function SvgPixels({ toile, echelle, className, opacity }: { toile: Toile; echelle: number; className?: string; opacity?: number }): ReactElement {
  return (
    <svg
      className={className}
      width={toile.l * echelle}
      height={toile.h * echelle}
      viewBox={`0 0 ${toile.l} ${toile.h}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      opacity={opacity}
    >
      {toile.rects()}
    </svg>
  );
}
