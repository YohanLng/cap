/** Sprites des personnages : debout, marche, tasse, discute (et assis, voir assis.ts). */
import type { Direction, ImagePixels, Pose } from '../contrat';
import { cerner, versImage } from './outils';
import { figure, PERSO_ANCRE_X, PERSO_ANCRE_Y } from './figure';
import { spriteAssis } from './assis';

export const NB_FRAMES_PERSO: Record<Pose, number> = { debout: 2, marche: 4, assis: 2, tape: 4, tasse: 2, discute: 2 };

const cache = new Map<string, ImagePixels>();

export function spritePersoImpl(id: string, couleur: string, pose: Pose, direction: Direction, frame: number, libre = false): ImagePixels {
  const dir: Direction = direction === 'ne' || direction === 'no' || direction === 'se' || direction === 'so' ? direction : 'se';
  const n = NB_FRAMES_PERSO[pose] ?? 1;
  const f = ((Math.trunc(Number.isFinite(frame) ? frame : 0) % n) + n) % n;
  const cle = `${id}|${couleur}|${pose}|${dir}|${f}|${libre ? 1 : 0}`;
  const connu = cache.get(cle);
  if (connu) return connu;
  let img: ImagePixels;
  if (pose === 'assis' || pose === 'tape') {
    img = spriteAssis(id, couleur, pose, dir, f, libre);
  } else {
    const t = figure(id, couleur, dir, { dos: dir === 'ne' || dir === 'no', pose, frame: f });
    cerner(t);
    img = { ...versImage(t, false), ancreX: PERSO_ANCRE_X, ancreY: PERSO_ANCRE_Y };
  }
  cache.set(cle, img);
  return img;
}
