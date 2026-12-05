/** Sols (losanges 32×16), murs bas et tranche de la plateforme. */
import type { ImagePixels, TypeSol } from '../contrat';
import { TUILE_H, TUILE_L } from '../contrat';
import { boite, bruit, melange, nuance, teinteValide, Toile, versImage } from './outils';

/** Palette neutre : le thème de Cap est noir et violet, donc pas de vert ni de couleur criarde au sol. */
export const SOL = {
  parquet: ['#c9a47b', '#bf9a70', '#d2af87'],
  parquetJoint: '#a2805c',
  moquette: '#7c798b',
  carrelage: ['#e6e8ec', '#d0d5db'],
  carrelageJoint: '#a9b0bb',
  beton: '#918e9b',
  betonJoint: '#7d7a88',
};

function tuile(fn: (u: number, v: number, x: number, y: number) => string): Toile {
  const t = new Toile(TUILE_L, TUILE_H, TUILE_L / 2, TUILE_H / 2);
  for (let y = 0; y < TUILE_H; y++) {
    for (let x = 0; x < TUILE_L; x++) {
      const px = x + 0.5 - TUILE_L / 2;
      const py = y + 0.5 - TUILE_H / 2;
      if (Math.abs(px) / 16 + Math.abs(py) / 8 > 1) continue;
      const somme = py / 8 + 1;
      const diff = px / 16;
      const u = (somme + diff) / 2;
      const v = (somme - diff) / 2;
      t.p(x - TUILE_L / 2, y - TUILE_H / 2, fn(u, v, x, y));
    }
  }
  return t;
}

const frac = (x: number): number => x - Math.floor(x);

export function spriteSolImpl(type: TypeSol, teinte?: string): ImagePixels {
  switch (type) {
    case 'parquet':
      return versImage(
        tuile((u, v) => {
          const lame = Math.floor(v * 4);
          if (frac(v * 4) < 0.25) return SOL.parquetJoint;
          const joint = bruit(lame, 1) * 0.8 + 0.1;
          if (Math.abs(u - joint) < 0.045 && frac(v * 4) < 0.5) return SOL.parquetJoint;
          const ton = SOL.parquet[Math.floor(bruit(lame, 2 + (u > joint ? 1 : 0)) * 3) % 3]!;
          return ton;
        }),
        false,
      );
    case 'moquette': {
      const base = teinte ? melange(SOL.moquette, teinteValide(teinte, SOL.moquette), 0.42) : SOL.moquette;
      return versImage(
        tuile((u, v) => {
          const b = bruit(Math.floor(u * 16), Math.floor(v * 16), 5);
          if (b > 0.86) return nuance(base, 1.1);
          if (b < 0.12) return nuance(base, 0.92);
          // liseré clair le long du bord de la case (tapis)
          return base;
        }),
        false,
      );
    }
    case 'carrelage': {
      const [a, b] = SOL.carrelage as [string, string];
      const lueur = teinte ? teinteValide(teinte, a) : undefined;
      return versImage(
        tuile((u, v) => {
          if (frac(u * 2) < 0.125 || frac(v * 2) < 0.125) return SOL.carrelageJoint;
          const damier = (Math.floor(u * 2) + Math.floor(v * 2)) % 2 === 0;
          const c = damier ? a : b;
          return lueur ? melange(c, lueur, 0.12) : c;
        }),
        false,
      );
    }
    default:
      return versImage(
        tuile((u, v) => {
          if ((frac(u * 2) < 0.06 && v > 0.5) || (frac(v * 2) < 0.06 && u > 0.5)) return SOL.betonJoint;
          const b = bruit(Math.floor(u * 16), Math.floor(v * 16), 9);
          if (b > 0.9) return nuance(SOL.beton, 1.1);
          if (b < 0.1) return nuance(SOL.beton, 0.92);
          return SOL.beton;
        }),
        false,
      );
  }
}

export const MUR_H = 14;
const MUR_EP = 0.1;
const PLATRE = '#f1ece3';

function faceMur(teinte?: string) {
  const bande = teinte ? teinteValide(teinte, '') || undefined : undefined;
  return (_a: number, z: number): string => {
    if (z < 2) return '#c9bfb0'; // plinthe
    if (bande && z >= 6.5 && z < 8.5) return melange(PLATRE, bande, 0.55);
    if (z > MUR_H - 1.5) return '#faf6ee';
    return PLATRE;
  };
}

/** Mur bas : le bord nord (en haut à droite du losange) ou ouest (en haut à gauche). */
export function spriteMurImpl(cote: 'N' | 'O', teinte?: string): ImagePixels {
  const t = new Toile(64, 40, 32, 28);
  const interieur = faceMur(teinte);
  if (cote === 'N') {
    boite(t, 'ne', { f: [1 - MUR_EP, 1], l: [0, 1], z: [0, MUR_H], haut: '#fffaf0', arriere: interieur, droite: '#e4ddd0', base: PLATRE });
  } else {
    boite(t, 'no', { f: [1 - MUR_EP, 1], l: [0, 1], z: [0, MUR_H], haut: '#fffaf0', arriere: interieur, gauche: '#e4ddd0', base: PLATRE });
  }
  return versImage(t);
}

const TRANCHE = 7;
const DALLE = '#6d6880';

/** Tranche visible sous une case de bord : face sud (gauche à l'écran), face est (droite), ou les deux. */
export function spriteBordImpl(cote: 'S' | 'E' | 'SE' = 'SE'): ImagePixels {
  const t = new Toile(40, 30, 20, 8);
  const face = (_a: number, z: number): string => {
    const d = -z; // profondeur sous le sol
    if (d < 1) return '#9a95ad'; // arête claire
    if (d > TRANCHE - 1.5) return '#4a4659';
    return DALLE;
  };
  boite(t, 'se', { f: [0, 1], l: [0, 1], z: [-TRANCHE, 0], avant: face, droite: face });
  const cut = new Toile(40, 30, 20, 8);
  for (let y = -8; y < 22; y++) {
    for (let x = -20; x < 20; x++) {
      const c = t.get(x, y);
      if (!c) continue;
      if (cote === 'S' && x >= 0) continue;
      if (cote === 'E' && x < 0) continue;
      cut.p(x, y, c);
    }
  }
  return versImage(cut);
}
