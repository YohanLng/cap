/**
 * Bureau V2 — rendu canvas de la scène isométrique (sans React).
 *  - `bitmap` : convertit une `ImagePixels` en canvas hors écran, une seule fois (cache par image).
 *  - `Scene` : couche statique pré-rendue (sols, tranche de plateforme), entrées triées des murs et meubles,
 *    et dessin de chaque image (personnages triés par profondeur, ombres, bulles, étiquettes).
 * Tout est dessiné sans lissage, à une échelle entière (zoom × devicePixelRatio arrondi).
 */
import { compter, type AgentVue } from '../donnees';
import { NB_FRAMES, spriteBordPlateforme, spriteBulle, spriteMur, spriteObjet, spritePerso, spriteSol } from './sprites';
import { MUR_H } from './sprites';
import { TUILE_H, TUILE_L, versEcran, type Direction, type ImagePixels, type Plan, type Pose } from './contrat';
import { cadreDuPlan, type Cadre } from './camera';
import type { EtatSim } from './simulation';

/* ------------------------------------------------------------------ bitmaps */

export interface Bmp {
  c: HTMLCanvasElement;
  l: number;
  h: number;
  ax: number;
  ay: number;
}

const couleurs = new Map<string, number>();
function rgba(hex: string): number {
  let v = couleurs.get(hex);
  if (v === undefined) {
    const n = parseInt(hex.slice(1, 7), 16);
    const a = hex.length >= 9 ? parseInt(hex.slice(7, 9), 16) : 255;
    v = ((Number.isNaN(n) ? 0 : n) * 256 + a) >>> 0; // 0xRRGGBBAA
    couleurs.set(hex, v);
  }
  return v;
}

function canvasVide(l: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = l;
  c.height = h;
  return c;
}

const bitmaps = new WeakMap<ImagePixels, Bmp>();
/** Canvas hors écran de l'image (créé une seule fois par `ImagePixels`). */
export function bitmap(img: ImagePixels): Bmp {
  const connu = bitmaps.get(img);
  if (connu) return connu;
  const c = canvasVide(img.l, img.h);
  const ctx = c.getContext('2d')!;
  const data = ctx.createImageData(img.l, img.h);
  const d = data.data;
  for (let i = 0; i < img.px.length; i++) {
    const col = img.px[i];
    if (!col) continue;
    const v = rgba(col);
    d[i * 4] = (v >>> 24) & 255;
    d[i * 4 + 1] = (v >>> 16) & 255;
    d[i * 4 + 2] = (v >>> 8) & 255;
    d[i * 4 + 3] = v & 255;
  }
  ctx.putImageData(data, 0, 0);
  const b = { c, l: img.l, h: img.h, ax: img.ancreX, ay: img.ancreY };
  bitmaps.set(img, b);
  return b;
}

/** Petit sprite généré (ombre, anneau, halo) : `f(x, y)` renvoie [r, g, b, a] ou null. */
function genere(l: number, h: number, f: (x: number, y: number) => [number, number, number, number] | null): Bmp {
  const c = canvasVide(l, h);
  const ctx = c.getContext('2d')!;
  const data = ctx.createImageData(l, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < l; x++) {
      const p = f(x, y);
      if (!p) continue;
      const i = (y * l + x) * 4;
      data.data[i] = p[0];
      data.data[i + 1] = p[1];
      data.data[i + 2] = p[2];
      data.data[i + 3] = p[3];
    }
  }
  ctx.putImageData(data, 0, 0);
  return { c, l, h, ax: l >> 1, ay: h >> 1 };
}

const ellipseD = (x: number, y: number, l: number, h: number): number => {
  const dx = (x + 0.5 - l / 2) / (l / 2);
  const dy = (y + 0.5 - h / 2) / (h / 2);
  return dx * dx + dy * dy;
};

let accessoires: { ombre: Bmp; anneau: Bmp; halo: Bmp; fond: HTMLCanvasElement } | null = null;
function lireAccessoires() {
  if (accessoires) return accessoires;
  // Ombre portée (#05050a) : cœur plus dense, bord plus léger.
  const ombre = genere(16, 8, (x, y) => {
    const d = ellipseD(x, y, 16, 8);
    return d > 1 ? null : [5, 5, 10, d < 0.55 ? 120 : 70];
  });
  // Anneau de sélection (accent clair).
  const anneau = genere(28, 14, (x, y) => {
    const d = ellipseD(x, y, 28, 14);
    return d > 1 || d < 0.62 ? null : [183, 157, 255, 255];
  });
  // Halo d'écran (#7b4de6), bas et large, par paliers pour rester « pixel ».
  const halo = genere(56, 28, (x, y) => {
    const d = ellipseD(x, y, 56, 28);
    if (d > 1) return null;
    const a = d < 0.25 ? 46 : d < 0.55 ? 30 : d < 0.8 ? 16 : 7;
    return [123, 77, 230, a];
  });
  // Damier du fond (cases de 8 px, deux tons violacés très sombres).
  const fond = canvasVide(16, 16);
  const f = fond.getContext('2d')!;
  f.fillStyle = '#14141c';
  f.fillRect(0, 0, 16, 16);
  f.fillStyle = '#1a1a24';
  f.fillRect(8, 0, 8, 8);
  f.fillRect(0, 8, 8, 8);
  accessoires = { ombre, anneau, halo, fond };
  return accessoires;
}

/* ------------------------------------------------------------------ scène */

interface Entree {
  d: number; // profondeur (x + y du centre)
  o: number; // 0 mur, 1 meuble
  b: Bmp;
  x: number; // coin haut-gauche dans le monde
  y: number;
}

export interface OptionsImage {
  /** Taille du canvas en pixels de l'appareil. */
  W: number;
  H: number;
  dpr: number;
  zoom: number;
  cx: number;
  cy: number;
  etats: EtatSim[];
  temps: number;
  reduit: boolean;
  survol: string | null;
  choisi: string | null;
  police: string;
}

export const STATUT_COULEUR: Record<string, string> = {
  travail: '#5fd09a',
  pause: '#8c8ca2',
  attente: '#d9b44a',
  accord: '#f0a352',
  absent: '#55556a',
};

const FPS_ANIM = 7;
const POSES: Record<Pose, number> = { debout: 0, marche: 1, assis: 2, tape: 3, tasse: 4, discute: 5 };
const DIRS: Record<Direction, number> = { ne: 0, no: 1, se: 2, so: 3 };
const DEBOUT = new Set<Pose>(['debout', 'marche', 'tasse', 'discute']);

export class Scene {
  readonly cadre: Cadre;
  private readonly monde: HTMLCanvasElement;
  private readonly statiques: Entree[] = [];
  private readonly posteDe = new Map<string, { gx: number; gy: number }>();
  private readonly persos = new Map<string, Map<number, Bmp>>();
  private readonly bulles = new Map<string, Bmp>();
  private motif: CanvasPattern | null = null;
  private motifCtx: CanvasRenderingContext2D | null = null;
  private largeurTexte = new Map<string, number>();
  // Personnages dessinés pendant l'image (réutilisés d'une image à l'autre) : pour trier et pour retrouver au clic.
  private n = 0;
  private ordre: number[] = [];
  private etatI: (EtatSim | null)[] = [];
  private cle: number[] = [];
  private bm: (Bmp | null)[] = [];
  private px: number[] = [];
  private py: number[] = [];
  private vu: boolean[] = [];

  constructor(
    readonly plan: Plan,
    private readonly couleurDe: Map<string, string>,
    private readonly prenomDe: Map<string, string>,
    private readonly directeurs: Set<string>,
  ) {
    this.cadre = cadreDuPlan(plan);
    for (const p of plan.postes) this.posteDe.set(p.agentId, { gx: p.gx, gy: p.gy });
    this.monde = this.preRendreSols();
    this.listerStatiques();
  }

  /* ---------- couche statique ---------- */
  private centre(gx: number, gy: number): { x: number; y: number } {
    const p = versEcran(gx, gy);
    return { x: p.x, y: p.y + TUILE_H / 2 };
  }

  private preRendreSols(): HTMLCanvasElement {
    const { plan, cadre } = this;
    const c = canvasVide(cadre.maxX - cadre.minX, cadre.maxY - cadre.minY);
    const ctx = c.getContext('2d')!;
    const sol = (x: number, y: number) => (x >= 0 && y >= 0 && x < plan.largeur && y < plan.hauteur ? plan.cases[y * plan.largeur + x]?.sol : null);
    const poser = (img: ImagePixels, gx: number, gy: number) => {
      const b = bitmap(img);
      const p = this.centre(gx, gy);
      ctx.drawImage(b.c, p.x - b.ax - cadre.minX, p.y - b.ay - cadre.minY);
    };
    // Tranche de la plateforme d'abord (elle passe sous les sols), puis les sols.
    for (let s = 0; s < plan.largeur + plan.hauteur; s++) {
      for (let y = 0; y < plan.hauteur; y++) {
        const x = s - y;
        if (x < 0 || x >= plan.largeur || !sol(x, y)) continue;
        const sud = !sol(x, y + 1);
        const est = !sol(x + 1, y);
        if (sud || est) poser(spriteBordPlateforme(sud && est ? 'SE' : sud ? 'S' : 'E'), x, y);
      }
    }
    for (let s = 0; s < plan.largeur + plan.hauteur; s++) {
      for (let y = 0; y < plan.hauteur; y++) {
        const x = s - y;
        if (x < 0 || x >= plan.largeur) continue;
        const k = plan.cases[y * plan.largeur + x];
        if (k?.sol) poser(spriteSol(k.sol, k.teinte), x, y);
      }
    }
    return c;
  }

  private listerStatiques(): void {
    const { plan } = this;
    const ajouter = (img: ImagePixels, gx: number, gy: number, o: number) => {
      const b = bitmap(img);
      const p = this.centre(gx, gy);
      this.statiques.push({ d: gx + gy + 0.5, o, b, x: p.x - b.ax, y: p.y - b.ay });
    };
    for (let gy = 0; gy < plan.hauteur; gy++) {
      for (let gx = 0; gx < plan.largeur; gx++) {
        const k = plan.cases[gy * plan.largeur + gx];
        if (!k?.sol) continue;
        if (k.murN) ajouter(spriteMur('N', k.teinte), gx, gy, 0);
        if (k.murO) ajouter(spriteMur('O', k.teinte), gx, gy, 0);
      }
    }
    for (const o of plan.objets) {
      // Le sprite « bureau » contient déjà la chaise et le bureau, et s'ancre sur la case du poste (voir plus bas).
      if (o.type === 'bureau' || o.type === 'bureau-directeur') continue;
      ajouter(spriteObjet(o.type, o.direction, o.teinte), o.gx, o.gy, 1);
    }
    for (const p of plan.postes) {
      const couleur = plan.zones.find((z) => z.id === p.pole)?.couleur;
      ajouter(spriteObjet(this.directeurs.has(p.agentId) ? 'bureau-directeur' : 'bureau', p.direction, couleur), p.gx, p.gy, 1);
    }
    // Tri stable : profondeur, puis murs avant meubles (l'ordre d'insertion départage le reste).
    this.statiques.sort((a, b) => a.d - b.d || a.o - b.o);
  }

  /* ---------- personnages ---------- */
  private spriteDe(id: string, pose: Pose, dir: Direction, f: number, libre: boolean): Bmp {
    let m = this.persos.get(id);
    if (!m) {
      m = new Map();
      this.persos.set(id, m);
    }
    const cle = ((POSES[pose] * 4 + DIRS[dir]) * 4 + f) * 2 + (libre ? 1 : 0);
    let b = m.get(cle);
    if (!b) {
      b = bitmap(spritePerso(id, this.couleurDe.get(id) ?? '#6c757d', pose, dir, f, libre));
      m.set(cle, b);
    }
    return b;
  }

  private bulleDe(type: 'travail' | 'cafe' | 'attente' | 'accord' | 'discute', f: number): Bmp {
    const cle = `${type}${f}`;
    let b = this.bulles.get(cle);
    if (!b) {
      b = bitmap(spriteBulle(type, f));
      this.bulles.set(cle, b);
    }
    return b;
  }

  /** Position (monde, px art) du torse d'un agent à la dernière image, ou null s'il n'est pas dessiné. */
  positionMonde(id: string): { x: number; y: number } | null {
    for (let i = 0; i < this.n; i++) {
      const e = this.etatI[i];
      if (e && e.id === id && this.vu[i]) return { x: this.px[i], y: this.py[i] - 12 };
    }
    return null;
  }

  /** Agent sous le point (wx, wy) du monde, celui du premier plan d'abord. `mini` : taille minimale de la zone (px art). */
  trouver(wx: number, wy: number, mini: number): string | null {
    for (let k = this.n - 1; k >= 0; k--) {
      const i = this.ordre[k];
      const b = this.bm[i];
      const e = this.etatI[i];
      if (!b || !e || !this.vu[i]) continue;
      const x0 = this.px[i] - b.ax;
      const y0 = this.py[i] - b.ay;
      const pl = Math.max(0, (mini - b.l) / 2);
      const ph = Math.max(0, (mini * 1.2 - b.h) / 2);
      if (wx >= x0 - pl && wx < x0 + b.l + pl && wy >= y0 - ph && wy < y0 + b.h + ph) return e.id;
    }
    return null;
  }

  /* ---------- dessin d'une image ---------- */
  dessiner(ctx: CanvasRenderingContext2D, o: OptionsImage): void {
    const { W, H, dpr, zoom, cx, cy } = o;
    const A = lireAccessoires();
    const echelle = zoom * dpr;
    const ox = Math.round(W / 2 - cx * echelle);
    const oy = Math.round(H / 2 - cy * echelle);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;

    // Fond : damier sombre, aligné sur le monde.
    if (!this.motif || this.motifCtx !== ctx) {
      this.motif = ctx.createPattern(A.fond, 'repeat');
      this.motifCtx = ctx;
    }
    const vx0 = -ox / echelle;
    const vy0 = -oy / echelle;
    const vx1 = (W - ox) / echelle;
    const vy1 = (H - oy) / echelle;
    if (this.motif) {
      ctx.setTransform(echelle, 0, 0, echelle, ox, oy);
      ctx.fillStyle = this.motif;
      ctx.fillRect(Math.floor(vx0), Math.floor(vy0), Math.ceil(vx1 - vx0) + 2, Math.ceil(vy1 - vy0) + 2);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    } else {
      ctx.fillStyle = '#14141c';
      ctx.fillRect(0, 0, W, H);
    }

    // Sols et tranche : portion visible du monde pré-rendu, agrandie sans lissage.
    const { cadre } = this;
    const sx0 = Math.max(0, Math.floor(vx0 - cadre.minX));
    const sy0 = Math.max(0, Math.floor(vy0 - cadre.minY));
    const sx1 = Math.min(this.monde.width, Math.ceil(vx1 - cadre.minX));
    const sy1 = Math.min(this.monde.height, Math.ceil(vy1 - cadre.minY));
    if (sx1 > sx0 && sy1 > sy0) {
      ctx.drawImage(this.monde, sx0, sy0, sx1 - sx0, sy1 - sy0, ox + (sx0 + cadre.minX) * echelle, oy + (sy0 + cadre.minY) * echelle, (sx1 - sx0) * echelle, (sy1 - sy0) * echelle);
    }

    // Préparation des personnages visibles.
    const etats = o.etats;
    let n = 0;
    const frameBase = o.reduit ? 0 : Math.floor(o.temps * FPS_ANIM);
    for (let i = 0; i < etats.length; i++) {
      const e = etats[i];
      if (!e.visible) continue;
      const libre = (e.pose === 'assis' || e.pose === 'tape') && e.activite !== 'au-poste';
      const nf = NB_FRAMES[e.pose] ?? 1;
      const f = o.reduit ? 0 : (frameBase + i * 3) % nf;
      const b = this.spriteDe(e.id, e.pose, e.direction, f, libre);
      this.etatI[n] = e;
      this.bm[n] = b;
      this.px[n] = Math.round((e.x - e.y) * (TUILE_L / 2));
      this.py[n] = Math.round((e.x + e.y) * (TUILE_H / 2));
      this.cle[n] = e.x + e.y;
      this.vu[n] = true;
      n++;
    }
    if (n !== this.n || this.ordre.length < n) {
      this.ordre.length = n;
      for (let i = 0; i < n; i++) this.ordre[i] = i;
    }
    this.n = n;
    // Tri par insertion (presque trié d'une image à l'autre), départage stable par numéro.
    const ord = this.ordre;
    for (let a = 1; a < n; a++) {
      const v = ord[a];
      const kv = this.cle[v];
      let b = a - 1;
      while (b >= 0 && (this.cle[ord[b]] > kv || (this.cle[ord[b]] === kv && ord[b] > v))) {
        ord[b + 1] = ord[b];
        b--;
      }
      ord[b + 1] = v;
    }

    // Halo des écrans allumés (agents au travail à leur poste), sous les meubles.
    for (let i = 0; i < n; i++) {
      const e = this.etatI[i]!;
      if (e.statut === 'travail' && e.activite === 'au-poste') {
        this.poser(ctx, A.halo, this.px[i], this.py[i] - 4, ox, oy, echelle, 0.9);
      }
    }

    // Entrées triées : murs, meubles, personnages.
    const st = this.statiques;
    let s = 0;
    const marge = 90;
    const visible = (e: Entree) => e.x + e.b.l >= vx0 && e.x <= vx1 && e.y + e.b.h >= vy0 - 4 && e.y - marge <= vy1;
    const dessineStatique = (e: Entree) => {
      if (visible(e)) ctx.drawImage(e.b.c, ox + e.x * echelle, oy + e.y * echelle, e.b.l * echelle, e.b.h * echelle);
    };
    for (let k = 0; k < n; k++) {
      const i = ord[k];
      const d = this.cle[i];
      while (s < st.length && st[s].d <= d) dessineStatique(st[s++]);
      const e = this.etatI[i]!;
      const b = this.bm[i]!;
      const x = this.px[i];
      const y = this.py[i];
      const debout = DEBOUT.has(e.pose);
      if (debout) this.poser(ctx, A.ombre, x, y, ox, oy, echelle, 1);
      if (e.id === o.choisi) this.poser(ctx, A.anneau, x, y, ox, oy, echelle, o.reduit ? 1 : 0.65 + 0.35 * Math.sin(o.temps * 4));
      else if (e.id === o.survol) this.poser(ctx, A.anneau, x, y, ox, oy, echelle, 0.55);
      ctx.drawImage(b.c, ox + (x - b.ax) * echelle, oy + (y - b.ay) * echelle, b.l * echelle, b.h * echelle);
    }
    while (s < st.length) dessineStatique(st[s++]);

    // Bulles d'état au-dessus des têtes.
    const fb = o.reduit ? 0 : Math.floor(o.temps * 4) % 4;
    for (let k = 0; k < n; k++) {
      const i = ord[k];
      const e = this.etatI[i]!;
      if (!e.bulle) continue;
      const b = this.bm[i]!;
      const bb = this.bulleDe(e.bulle, fb);
      ctx.drawImage(bb.c, ox + (this.px[i] - bb.ax) * echelle, oy + (this.py[i] - b.ay - 1 - bb.ay) * echelle, bb.l * echelle, bb.h * echelle);
    }

    // Légendes, en pixels CSS (police de l'application).
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.legendes(ctx, o, ox / dpr, oy / dpr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private poser(ctx: CanvasRenderingContext2D, b: Bmp, x: number, y: number, ox: number, oy: number, echelle: number, alpha: number): void {
    if (alpha !== 1) ctx.globalAlpha = alpha;
    ctx.drawImage(b.c, ox + (x - b.ax) * echelle, oy + (y - b.ay) * echelle, b.l * echelle, b.h * echelle);
    if (alpha !== 1) ctx.globalAlpha = 1;
  }

  /* ---------- étiquettes ---------- */
  private mesure(ctx: CanvasRenderingContext2D, texte: string, police: string): number {
    const cle = police + texte;
    let w = this.largeurTexte.get(cle);
    if (w === undefined) {
      ctx.font = police;
      w = ctx.measureText(texte).width;
      this.largeurTexte.set(cle, w);
    }
    return w;
  }

  /** Pastille de texte (fond sombre, liseré fin) centrée en (x, y) : y = bas de la pastille. */
  private pastille(ctx: CanvasRenderingContext2D, texte: string, x: number, y: number, police: string, puce: string | null, majuscules = false): void {
    const t = majuscules ? texte.toLocaleUpperCase('fr-FR') : texte;
    const w = this.mesure(ctx, t, police);
    const px = 6;
    const hauteur = 17;
    const largeur = Math.ceil(w) + px * 2 + (puce ? 10 : 0);
    const x0 = Math.round(x - largeur / 2);
    const y0 = Math.round(y - hauteur);
    ctx.fillStyle = 'rgba(10,10,15,0.86)';
    ctx.fillRect(x0, y0, largeur, hauteur);
    ctx.strokeStyle = 'rgba(183,157,255,0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, largeur - 1, hauteur - 1);
    let tx = x0 + px;
    if (puce) {
      ctx.fillStyle = puce;
      ctx.fillRect(tx, y0 + 6, 5, 5);
      tx += 10;
    }
    ctx.font = police;
    ctx.fillStyle = '#ecebf5';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(t, tx, y0 + hauteur / 2 + 0.5);
  }

  private legendes(ctx: CanvasRenderingContext2D, o: OptionsImage, ox: number, oy: number): void {
    const z = o.zoom;
    const gras = `600 11px ${o.police}`;
    const zone = `700 ${o.W / o.dpr < 600 ? 9 : 10}px ${o.police}`;
    // Noms des zones : au-dessus du coin nord de la salle (peu de personnages debout dans les coins).
    const l = o.W / o.dpr;
    const h = o.H / o.dpr;
    for (const zn of this.plan.zones) {
      const p = versEcran(zn.x, zn.y);
      const sx = ox + p.x * z;
      const sy = oy + (p.y - MUR_H) * z - 3;
      if (sx < -80 || sx > l + 80 || sy < -20 || sy > h + 40) continue;
      // De près, les noms de zones s'effacent derrière les prénoms.
      if (z >= 3) ctx.globalAlpha = 0.55;
      this.pastille(ctx, zn.nom, sx, sy, zone, zn.couleur ?? null, true);
      ctx.globalAlpha = 1;
    }
    // Prénoms : survol, sélection, ou en permanence à partir de ×3.
    const tous = z >= 3;
    for (let k = 0; k < this.n; k++) {
      const i = this.ordre[k];
      const e = this.etatI[i]!;
      if (!tous && e.id !== o.survol && e.id !== o.choisi) continue;
      const b = this.bm[i]!;
      const bulle = e.bulle ? 17 : 0;
      const sx = ox + this.px[i] * z;
      const sy = oy + (this.py[i] - b.ay) * z - 2 - bulle * z;
      if (sx < -80 || sx > l + 80 || sy < -10 || sy > h + 40) continue;
      this.pastille(ctx, this.prenomDe.get(e.id) ?? e.id, sx, sy, gras, STATUT_COULEUR[e.statut] ?? null);
    }
  }
}

/** Libellé d'accessibilité résumant le bureau (mêmes comptes que le bandeau). */
export function resumeBureau(agents: AgentVue[]): string {
  const c = compter(agents);
  const absents = agents.filter((x) => x.statut === 'absent').length;
  const morceaux = [`${c.travail} au travail`, `${c.pause} en pause`, `${c.accord} attend${c.accord > 1 ? 'ent' : ''} ton accord`];
  if (absents) morceaux.push(`${absents} absent${absents > 1 ? 's' : ''}`);
  return `Bureau : ${morceaux.join(', ')}.`;
}
