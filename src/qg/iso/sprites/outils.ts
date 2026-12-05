/**
 * Outils de dessin pixel art isométrique (données pures, aucun DOM) :
 * toile de pixels, boîtes et cylindres en projection 2:1, contour, rognage.
 * Repère « scène » : (0, 0) = centre du losange de la case ; x vers la droite, y vers le bas ;
 * la hauteur z (en pixels) fait monter vers le haut de l'écran.
 */
import type { Direction, ImagePixels } from '../contrat';
import { nuance } from '../../sprites/pixels';

export { nuance };

/** Toile de pixels avec une origine décalée (ox, oy) : p(0, 0) tombe au point d'ancrage. */
export class Toile {
  readonly px: (string | null)[];
  /** Si vrai, les méthodes « m » (pm, gm…) retournent le dessin dans un repère logique de 16 colonnes. */
  mir = false;
  constructor(readonly l: number, readonly h: number, public ox = 0, public oy = 0) {
    this.px = new Array<string | null>(l * h).fill(null);
  }
  get(x: number, y: number): string | null {
    const X = x + this.ox;
    const Y = y + this.oy;
    return X < 0 || Y < 0 || X >= this.l || Y >= this.h ? null : (this.px[Y * this.l + X] ?? null);
  }
  p(x: number, y: number, c: string | null | undefined): void {
    if (!c) return;
    const X = x + this.ox;
    const Y = y + this.oy;
    if (X < 0 || Y < 0 || X >= this.l || Y >= this.h) return;
    this.px[Y * this.l + X] = c;
  }
  /** Point dans le repère logique 16 colonnes, retourné si `mir`. */
  pm(x: number, y: number, c: string | null | undefined): void {
    this.p(this.mir ? 15 - x : x, y, c);
  }
  rect(x: number, y: number, w: number, h: number, c: string | null | undefined): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.p(x + i, y + j, c);
  }
  rectm(x: number, y: number, w: number, h: number, c: string | null | undefined): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.pm(x + i, y + j, c);
  }
  /** Grille de caractères (« . » = transparent). `m` : retournée si `mir`. */
  grille(rows: readonly string[], x0: number, y0: number, pal: Record<string, string>, m = false): void {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const ch = row[i]!;
        if (ch === '.' || ch === ' ') continue;
        if (m) this.pm(x0 + i, y0 + j, pal[ch]);
        else this.p(x0 + i, y0 + j, pal[ch]);
      }
    });
  }
  /** Ligne de Bresenham. */
  ligne(x0: number, y0: number, x1: number, y1: number, c: string): void {
    let x = x0;
    let y = y0;
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let n = 0; n < 400; n++) {
      this.p(x, y, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }
  /** Copie une autre toile (de même repère d'ancrage) par-dessus celle-ci. */
  poser(autre: Toile, dx = 0, dy = 0): void {
    for (let Y = 0; Y < autre.h; Y++) {
      for (let X = 0; X < autre.l; X++) {
        const c = autre.px[Y * autre.l + X];
        if (c) this.p(X - autre.ox + dx, Y - autre.oy + dy, c);
      }
    }
  }
  /** Efface les pixels de cette toile là où `masque` a un pixel. */
  masquer(masque: Toile): void {
    for (let Y = 0; Y < this.h; Y++) {
      for (let X = 0; X < this.l; X++) {
        const x = X - this.ox;
        const y = Y - this.oy;
        if (masque.get(x, y)) this.px[Y * this.l + X] = null;
      }
    }
  }
  vide(): boolean {
    return this.px.every((c) => !c);
  }
}

/** Contour : chaque pixel vide voisin (4 voisins) d'un pixel plein prend une teinte sombre du voisin. */
export function contour(t: Toile, interdit?: Toile, force = 0.42): Toile {
  const o = new Toile(t.l, t.h, t.ox, t.oy);
  const voisins: [number, number][] = [[0, 1], [-1, 0], [1, 0], [0, -1]];
  for (let y = -t.oy; y < t.h - t.oy; y++) {
    for (let x = -t.ox; x < t.l - t.ox; x++) {
      if (t.get(x, y)) continue;
      if (interdit?.get(x, y)) continue;
      for (const [dx, dy] of voisins) {
        const c = t.get(x + dx, y + dy);
        if (c) {
          o.p(x, y, nuance(c, force));
          break;
        }
      }
    }
  }
  return o;
}

/** Ajoute le contour à la toile elle-même. */
export function cerner(t: Toile, interdit?: Toile, force?: number): void {
  const c = contour(t, interdit, force);
  t.poser(c);
}

/** Convertit en ImagePixels, rogné au contenu (l'ancre est recalculée). */
export function versImage(t: Toile, rogner = true): ImagePixels {
  let x0 = 0;
  let y0 = 0;
  let x1 = t.l - 1;
  let y1 = t.h - 1;
  if (rogner) {
    x0 = t.l;
    y0 = t.h;
    x1 = -1;
    y1 = -1;
    for (let y = 0; y < t.h; y++) {
      for (let x = 0; x < t.l; x++) {
        if (t.px[y * t.l + x]) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) return { l: 1, h: 1, ancreX: 0, ancreY: 0, px: [null] };
  }
  const l = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const px: (string | null)[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px.push(t.px[y * t.l + x] ?? null);
  return { l, h, ancreX: t.ox - x0, ancreY: t.oy - y0, px };
}

/* ---------- Projection ---------- */
/** Case (u, v dans [0, 1]) et hauteur z → pixel de la scène. */
export const proj = (u: number, v: number, z: number): [number, number] => [(u - v) * 16, (u + v - 1) * 8 - z];

/** Repère « meuble » : f = vers l'avant (dans `dir`), l = latéral ; (0.5, 0.5) = centre de la case. */
export function versUV(dir: Direction, f: number, l: number): [number, number] {
  const F = f - 0.5;
  const L = l - 0.5;
  switch (dir) {
    case 'ne': return [0.5 + L, 0.5 - F];
    case 'se': return [0.5 + F, 0.5 + L];
    case 'so': return [0.5 - L, 0.5 + F];
    default: return [0.5 - F, 0.5 - L];
  }
}
export function depuisUV(dir: Direction, u: number, v: number): [number, number] {
  const U = u - 0.5;
  const V = v - 0.5;
  switch (dir) {
    case 'ne': return [0.5 - V, 0.5 + U];
    case 'se': return [0.5 + U, 0.5 + V];
    case 'so': return [0.5 + V, 0.5 - U];
    default: return [0.5 - U, 0.5 - V];
  }
}
/** Position écran d'un point du repère meuble. */
export function ecran(dir: Direction, f: number, l: number, z: number): [number, number] {
  const [u, v] = versUV(dir, f, l);
  return proj(u, v, z);
}

export type Fn = (a: number, b: number) => string | null | undefined;
export type Face = string | Fn;

export interface SpecBoite {
  f: [number, number];
  l: [number, number];
  z: [number, number];
  /** (f, l) */
  haut?: Face;
  /** (l, z) : face avant / arrière */
  avant?: Face;
  arriere?: Face;
  /** (f, z) : faces latérales (gauche = côté l petit, droite = côté l grand) */
  gauche?: Face;
  droite?: Face;
  /** Couleur de base de toutes les faces non précisées. */
  base?: string;
}

/** Éclairage haut-gauche : dessus clair, face sud-ouest (+v) moyenne, face sud-est (+u) sombre. */
export const TON_HAUT = 1;
export const TON_GAUCHE = 0.84;
export const TON_DROITE = 0.66;

function valeur(face: Face | undefined, base: string | undefined, a: number, b: number): string | null {
  const f = face ?? base;
  if (!f) return null;
  if (typeof f === 'string') return f;
  return f(a, b) ?? null;
}

/** Boîte isométrique : ne dessine que les trois faces visibles (dessus, +v, +u). */
export function boite(t: Toile, dir: Direction, s: SpecBoite): void {
  const c = [versUV(dir, s.f[0], s.l[0]), versUV(dir, s.f[1], s.l[1]), versUV(dir, s.f[0], s.l[1]), versUV(dir, s.f[1], s.l[0])];
  const u0 = Math.min(...c.map((q) => q[0]));
  const u1 = Math.max(...c.map((q) => q[0]));
  const v0 = Math.min(...c.map((q) => q[1]));
  const v1 = Math.max(...c.map((q) => q[1]));
  const [z0, z1] = s.z;
  // rôle (canonique) des faces visibles selon la direction
  const roleGauche = { ne: 'arriere', se: 'droite', so: 'avant', no: 'gauche' }[dir]; // plan v = v1 (face « sud-ouest »)
  const roleDroite = { ne: 'droite', se: 'avant', so: 'gauche', no: 'arriere' }[dir]; // plan u = u1 (face « sud-est »)
  const xs = [(u0 - v1) * 16, (u1 - v0) * 16];
  const ys = [(u0 + v0 - 1) * 8 - z1, (u1 + v1 - 1) * 8 - z0];
  const marge = 0.0001;
  for (let y = Math.floor(ys[0]!); y <= Math.ceil(ys[1]!); y++) {
    for (let x = Math.floor(xs[0]!); x <= Math.ceil(xs[1]!); x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      // dessus
      {
        const somme = (py + z1) / 8 + 1;
        const diff = px / 16;
        const u = (somme + diff) / 2;
        const v = (somme - diff) / 2;
        if (u >= u0 - marge && u <= u1 + marge && v >= v0 - marge && v <= v1 + marge) {
          const [f, l] = depuisUV(dir, u, v);
          const col = valeur(s.haut, s.base, f, l);
          if (col) t.p(x, y, nuance(col, TON_HAUT));
          continue;
        }
      }
      // face +v (sud-ouest)
      {
        const u = px / 16 + v1;
        const z = (u + v1 - 1) * 8 - py;
        if (u >= u0 - marge && u <= u1 + marge && z >= z0 - marge && z <= z1 + marge) {
          const [f, l] = depuisUV(dir, u, v1);
          const face = s[roleGauche as 'avant'];
          const a = roleGauche === 'avant' || roleGauche === 'arriere' ? l : f;
          const col = valeur(face, s.base, a, z);
          if (col) t.p(x, y, nuance(col, TON_GAUCHE));
          continue;
        }
      }
      // face +u (sud-est)
      {
        const v = u1 - px / 16;
        const z = (u1 + v - 1) * 8 - py;
        if (v >= v0 - marge && v <= v1 + marge && z >= z0 - marge && z <= z1 + marge) {
          const [f, l] = depuisUV(dir, u1, v);
          const face = s[roleDroite as 'avant'];
          const a = roleDroite === 'avant' || roleDroite === 'arriere' ? l : f;
          const col = valeur(face, s.base, a, z);
          if (col) t.p(x, y, nuance(col, TON_DROITE));
        }
      }
    }
  }
}

/** Cylindre debout (rayon horizontal rx en pixels, ellipse 2:1) centré en (f, l). */
export function cylindre(t: Toile, dir: Direction, f: number, l: number, rx: number, z0: number, z1: number, haut: string, corps: string, motif?: (x: number, y: number) => string | null): void {
  const [cx, cy0] = ecran(dir, f, l, z0);
  const [, cy1] = ecran(dir, f, l, z1);
  const ry = rx / 2;
  const dans = (x: number, y: number, cy: number) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1;
  for (let y = Math.floor(cy1 - ry) - 1; y <= Math.ceil(cy0 + ry) + 1; y++) {
    for (let x = Math.floor(cx - rx) - 1; x <= Math.ceil(cx + rx) + 1; x++) {
      if (dans(x, y, cy1)) {
        t.p(x, y, haut);
      } else if (dans(x, y, cy0) || (Math.abs(x + 0.5 - cx) <= rx && y + 0.5 >= cy1 && y + 0.5 <= cy0)) {
        const k = (x + 0.5 - cx) / rx; // -1 (gauche, éclairé) … 1 (droite, sombre)
        const ton = k < -0.35 ? 1.05 : k < 0.25 ? 0.88 : 0.68;
        t.p(x, y, motif?.(x, y) ?? nuance(corps, ton));
      }
    }
  }
}

/** Ellipse pleine centrée en (cx, cy) (rayons en pixels), couleur fixe ou fonction. */
export function ellipse(t: Toile, cx: number, cy: number, rx: number, ry: number, c: string | ((x: number, y: number) => string | null)): void {
  for (let y = Math.floor(cy - ry) - 1; y <= Math.ceil(cy + ry) + 1; y++) {
    for (let x = Math.floor(cx - rx) - 1; x <= Math.ceil(cx + rx) + 1; x++) {
      if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) t.p(x, y, typeof c === 'string' ? c : c(x, y));
    }
  }
}

/** Hachage déterministe (pour les textures) : 0..1. */
export function bruit(a: number, b: number, graine = 0): number {
  let h = Math.imul(Math.floor(a * 1000) + 7919 * graine, 374761393) ^ Math.imul(Math.floor(b * 1000) + 104729, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Mélange deux couleurs #rrggbb (t = 0 → a, 1 → b). */
export function melange(a: string, b: string, k: number): string {
  const n = (s: string) => parseInt(s.slice(1, 7), 16);
  const [A, B] = [n(a), n(b)];
  const ch = [16, 8, 0].map((sh) => {
    const x = (A >> sh) & 255;
    const y = (B >> sh) & 255;
    return Math.round(x + (y - x) * k)
      .toString(16)
      .padStart(2, '0');
  });
  return `#${ch.join('')}`;
}

/** Valide une teinte reçue de l'extérieur (#rrggbb ou #rgb) ; sinon `defaut`. */
export function teinteValide(t: string | undefined, defaut: string): string {
  if (!t) return defaut;
  if (/^#[0-9a-fA-F]{6}$/.test(t)) return t.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(t)) return `#${t[1]}${t[1]}${t[2]}${t[2]}${t[3]}${t[3]}`.toLowerCase();
  return defaut;
}
