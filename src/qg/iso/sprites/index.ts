/**
 * Sprites isométriques du bureau QG (Bureau V2), par Lou : données de pixels pures (`ImagePixels`),
 * que le rendu canvas dessine sans lissage. Éclairage en haut à gauche, palette neutre (thème noir et violet).
 * Ancres : pieds du personnage / centre du losange de la case pour les sols, murs et meubles.
 */
import type { Direction, ImagePixels, Pose, TypeObjet, TypeSol } from '../contrat';
import { spriteBulleImpl } from './bulles';
import { spriteObjetImpl } from './objets';
import { NB_FRAMES_PERSO, spritePersoImpl } from './persos';
import { spriteBordImpl, spriteMurImpl, spriteSolImpl } from './sols';

export { PERSO_ANCRE_X, PERSO_ANCRE_Y, PERSO_H, PERSO_L } from './figure';
export { MUR_H } from './sols';

/** Nombre d'images de chaque pose (`frame` accepte n'importe quel entier : modulo appliqué). */
export const NB_FRAMES: Record<Pose, number> = NB_FRAMES_PERSO;

const memo = <T extends (...a: never[]) => ImagePixels>(fn: T): T => {
  const cache = new Map<string, ImagePixels>();
  return ((...args: unknown[]) => {
    const cle = JSON.stringify(args);
    let r = cache.get(cle);
    if (!r) {
      r = (fn as unknown as (...a: unknown[]) => ImagePixels)(...args);
      cache.set(cle, r);
    }
    return r;
  }) as unknown as T;
};

/**
 * Personnage ~16×28 (+ contour), ancre aux pieds. Id inconnu = personnage générique.
 * `assis` et `tape` : ancrés au centre de la case du poste (décalage vers la chaise inclus) ; à dessiner APRÈS
 * l'objet `bureau` (les pixels cachés par le bureau ou le dossier sont déjà retirés).
 * `libre` (facultatif) : assis ailleurs qu'à un poste (canapé, chaise), sans bureau.
 */
export function spritePerso(id: string, couleur: string, pose: Pose, direction: Direction, frame: number, libre = false): ImagePixels {
  return spritePersoImpl(id, couleur, pose, direction, frame, libre);
}

/** Losange 32×16 (ancre au centre). `teinte` : couleur du pôle (moquette, léger reflet du carrelage). */
export const spriteSol: (type: TypeSol, teinte?: string) => ImagePixels = memo((type: TypeSol, teinte?: string) => spriteSolImpl(type, teinte));

/** Mur bas (14 px) sur le bord nord (haut droite du losange) ou ouest (haut gauche). */
export const spriteMur: (cote: 'N' | 'O', teinte?: string) => ImagePixels = memo((cote: 'N' | 'O', teinte?: string) => spriteMurImpl(cote, teinte));

/** Meuble ou objet : voir l'en-tête de objets.ts pour le sens de `direction`. */
export const spriteObjet: (type: TypeObjet, direction: Direction, teinte?: string) => ImagePixels = memo((type: TypeObjet, direction: Direction, teinte?: string) => spriteObjetImpl(type, direction, teinte));

/** Bulle d'état (4 images au plus, `frame` en modulo). Ancre : sous la pointe. */
const bulleMemo = memo((type: 'travail' | 'cafe' | 'attente' | 'accord' | 'discute', frame: number) => spriteBulleImpl(type, frame));
export const spriteBulle = (type: 'travail' | 'cafe' | 'attente' | 'accord' | 'discute', frame: number): ImagePixels =>
  bulleMemo(type, ((Math.trunc(Number.isFinite(frame) ? frame : 0) % 4) + 4) % 4);

/** Tranche de la plateforme sous une case de bord (faces sud et est ; `cote` pour n'en dessiner qu'une). */
export const spriteBordPlateforme: (cote?: 'S' | 'E' | 'SE') => ImagePixels = memo((cote?: 'S' | 'E' | 'SE') => spriteBordImpl(cote));

export type { Direction, ImagePixels, Pose, TypeObjet, TypeSol };
