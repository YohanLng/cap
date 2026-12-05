/**
 * Bureau V2 — tri en profondeur et détection du clic (logique pure, testée sans canvas).
 * `Scene` y délègue : elle garde les tableaux, ces fonctions décident de l'ordre et de la cible.
 */

/** Tri par insertion de `ordre[0..n)` selon `cle` (profondeur croissante, départage stable par numéro). Presque trié d'une image à l'autre. */
export function ordonnerProfondeur(ordre: number[], cle: readonly number[], n: number): void {
  for (let a = 1; a < n; a++) {
    const v = ordre[a];
    const kv = cle[v];
    let b = a - 1;
    while (b >= 0 && (cle[ordre[b]] > kv || (cle[ordre[b]] === kv && ordre[b] > v))) {
      ordre[b + 1] = ordre[b];
      b--;
    }
    ordre[b + 1] = v;
  }
}

/** Rectangle écran (px art du monde) d'un personnage dessiné, avec son identifiant. */
export interface Boite {
  id: string;
  x0: number;
  y0: number;
  l: number;
  h: number;
}

/**
 * Personnage sous le point (wx, wy) du monde : le premier plan d'abord (fin de `ordre`). `mini` : taille minimale de la zone
 * sensible en px art (largeur ; la hauteur minimale est 1,2 fois plus grande). `boite(i)` renvoie null pour un personnage non dessiné.
 */
export function trouverSous(ordre: readonly number[], n: number, boite: (i: number) => Boite | null, wx: number, wy: number, mini: number): string | null {
  for (let k = n - 1; k >= 0; k--) {
    const b = boite(ordre[k]);
    if (!b) continue;
    const pl = Math.max(0, (mini - b.l) / 2);
    const ph = Math.max(0, (mini * 1.2 - b.h) / 2);
    if (wx >= b.x0 - pl && wx < b.x0 + b.l + pl && wy >= b.y0 - ph && wy < b.y0 + b.h + ph) return b.id;
  }
  return null;
}
