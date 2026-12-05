/**
 * Bureau V2 — recherche de chemins sur la grille du plan (A*, 4 directions).
 * Respecte `marchable` et les murs N/O entre deux cases (voir `peutPasser`). Les chemins sont mis en cache par plan.
 */
import type { Plan } from './contrat';
import { dansPlan, indexCase, peutPasser } from './plan';

export interface Pt {
  gx: number;
  gy: number;
}

const PAS: readonly [number, number][] = [
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1],
];

const caches = new WeakMap<Plan, Map<number, readonly Pt[] | null>>();

/**
 * Chemin le plus court (en cases) de `de` à `vers`, bornes comprises ; `[de]` si les deux cases sont les mêmes ; null si inatteignable.
 * La case de départ n'a pas besoin d'être marchable (une cabine, par exemple), la case d'arrivée oui.
 * Le tableau renvoyé est partagé (cache) : ne pas le modifier.
 */
export function trouverChemin(plan: Plan, de: Pt, vers: Pt): readonly Pt[] | null {
  if (!dansPlan(plan, de.gx, de.gy) || !dansPlan(plan, vers.gx, vers.gy)) return null;
  const n = plan.largeur * plan.hauteur;
  const depart = indexCase(plan, de.gx, de.gy);
  const but = indexCase(plan, vers.gx, vers.gy);
  let cache = caches.get(plan);
  if (!cache) caches.set(plan, (cache = new Map()));
  const cle = depart * n + but;
  if (cache.has(cle)) return cache.get(cle)!;
  const res = astar(plan, depart, but);
  cache.set(cle, res);
  return res;
}

function astar(plan: Plan, depart: number, but: number): readonly Pt[] | null {
  const L = plan.largeur;
  const n = L * plan.hauteur;
  if (depart === but) return [{ gx: depart % L, gy: Math.floor(depart / L) }];
  if (!plan.cases[but].marchable) return null;
  const bx = but % L;
  const by = Math.floor(but / L);
  const g = new Float64Array(n).fill(Infinity);
  const parent = new Int32Array(n).fill(-1);
  const clos = new Uint8Array(n);
  // Tas binaire (priorité = f = g + h ; à égalité, l'ordre du tas décide, sans départage particulier).
  const tas: number[] = [];
  const prio = new Float64Array(n);
  const monter = (i: number) => {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (prio[tas[p]] <= prio[tas[i]]) break;
      [tas[p], tas[i]] = [tas[i], tas[p]];
      i = p;
    }
  };
  const descendre = (i: number) => {
    for (;;) {
      const a = 2 * i + 1;
      const b = a + 1;
      let m = i;
      if (a < tas.length && prio[tas[a]] < prio[tas[m]]) m = a;
      if (b < tas.length && prio[tas[b]] < prio[tas[m]]) m = b;
      if (m === i) return;
      [tas[m], tas[i]] = [tas[i], tas[m]];
      i = m;
    }
  };
  g[depart] = 0;
  prio[depart] = Math.abs((depart % L) - bx) + Math.abs(Math.floor(depart / L) - by);
  tas.push(depart);
  while (tas.length) {
    const cur = tas[0];
    const dernier = tas.pop()!;
    if (tas.length) {
      tas[0] = dernier;
      descendre(0);
    }
    if (clos[cur]) continue;
    clos[cur] = 1;
    if (cur === but) break;
    const cx = cur % L;
    const cy = Math.floor(cur / L);
    for (const [dx, dy] of PAS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!peutPasser(plan, cx, cy, nx, ny)) continue;
      const k = ny * L + nx;
      if (clos[k]) continue;
      const ng = g[cur] + 1;
      if (ng < g[k]) {
        g[k] = ng;
        parent[k] = cur;
        prio[k] = ng + Math.abs(nx - bx) + Math.abs(ny - by);
        tas.push(k);
        monter(tas.length - 1);
      }
    }
  }
  if (parent[but] === -1) return null;
  const chemin: Pt[] = [];
  for (let k = but; k !== -1; k = parent[k]) chemin.push({ gx: k % L, gy: Math.floor(k / L) });
  return chemin.reverse();
}

/** Cases atteignables depuis `de` (marche à pied, murs respectés), sous forme d'un tableau indexé comme `plan.cases`. */
export function casesAtteignables(plan: Plan, de: Pt): boolean[] {
  const vu: boolean[] = new Array(plan.cases.length).fill(false);
  if (!dansPlan(plan, de.gx, de.gy)) return vu;
  const file: number[] = [indexCase(plan, de.gx, de.gy)];
  vu[file[0]] = true;
  for (let i = 0; i < file.length; i++) {
    const cx = file[i] % plan.largeur;
    const cy = Math.floor(file[i] / plan.largeur);
    for (const [dx, dy] of PAS) {
      if (!peutPasser(plan, cx, cy, cx + dx, cy + dy)) continue;
      const k = indexCase(plan, cx + dx, cy + dy);
      if (!vu[k]) {
        vu[k] = true;
        file.push(k);
      }
    }
  }
  return vu;
}
