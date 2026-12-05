/**
 * Bureau V2 — caméra de la vue isométrique (logique pure, testée).
 * Le « monde » est en pixels art (repère de `versEcran` : la case (0, 0) a son coin haut en (0, 0)).
 * La vue est définie par un zoom entier et le point du monde (cx, cy) affiché au centre du canvas.
 */
import { TUILE_H, TUILE_L } from './contrat';

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 6;

export interface Cadre {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Vue {
  zoom: number;
  cx: number;
  cy: number;
}

/** Marge au-dessus de la case la plus au nord : murs (14 px), tête d'un personnage debout et bulle. */
const MARGE_HAUT = 56;
const MARGE_BAS = 18; // tranche de la plateforme
const MARGE_COTE = 14;

/** Rectangle du monde qui contient toute la plateforme (sols, murs, personnages, tranche). */
export function cadreDuPlan(plan: { largeur: number; hauteur: number }): Cadre {
  return {
    minX: -plan.hauteur * (TUILE_L / 2) - MARGE_COTE,
    maxX: plan.largeur * (TUILE_L / 2) + MARGE_COTE,
    minY: -MARGE_HAUT,
    maxY: (plan.largeur + plan.hauteur) * (TUILE_H / 2) + MARGE_BAS,
  };
}

export const limiterZoom = (z: number): number => (Number.isFinite(z) ? Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z))) : ZOOM_MIN);

/**
 * Zoom de départ : le plus grand zoom entier qui montre toute la plateforme (largeur et hauteur), plafonné à ×4 sur PC
 * et ×2 sur téléphone. Si même ×1 ne la montre pas entière (téléphone), on reste à ×1 et la plateforme se déplace au doigt.
 */
export function zoomInitial(l: number, h: number, cadre: Cadre, mobile: boolean): number {
  const lc = cadre.maxX - cadre.minX;
  const hc = cadre.maxY - cadre.minY;
  const z = Math.floor(Math.min(l / lc, h / hc));
  return limiterZoom(Math.min(z, mobile ? 2 : 4));
}

/** Vue centrée sur la plateforme entière. */
export function vueCentree(cadre: Cadre, zoom: number): Vue {
  return { zoom, cx: (cadre.minX + cadre.maxX) / 2, cy: (cadre.minY + cadre.maxY) / 2 };
}

/** Garde le centre dans le cadre : on ne peut pas perdre la plateforme de vue. */
export function limiterVue(v: Vue, cadre: Cadre): Vue {
  return { zoom: v.zoom, cx: Math.min(cadre.maxX, Math.max(cadre.minX, v.cx)), cy: Math.min(cadre.maxY, Math.max(cadre.minY, v.cy)) };
}

/** Point du monde sous le pixel (px, py) du canvas (en pixels CSS, origine en haut à gauche), de taille l × h. */
export function versMonde(v: Vue, px: number, py: number, l: number, h: number): { x: number; y: number } {
  return { x: v.cx + (px - l / 2) / v.zoom, y: v.cy + (py - h / 2) / v.zoom };
}

/** Pixel CSS du canvas où s'affiche le point (wx, wy) du monde. */
export function versPixel(v: Vue, wx: number, wy: number, l: number, h: number): { x: number; y: number } {
  return { x: (wx - v.cx) * v.zoom + l / 2, y: (wy - v.cy) * v.zoom + h / 2 };
}

/** Change de zoom en gardant fixe le point du monde situé sous (px, py). */
export function zoomerSur(v: Vue, zoom: number, px: number, py: number, l: number, h: number, cadre: Cadre): Vue {
  const z = limiterZoom(zoom);
  const p = versMonde(v, px, py, l, h);
  return limiterVue({ zoom: z, cx: p.x - (px - l / 2) / z, cy: p.y - (py - h / 2) / z }, cadre);
}

/** Glisser de (dx, dy) pixels CSS. */
export function deplacer(v: Vue, dx: number, dy: number, cadre: Cadre): Vue {
  return limiterVue({ zoom: v.zoom, cx: v.cx - dx / v.zoom, cy: v.cy - dy / v.zoom }, cadre);
}
