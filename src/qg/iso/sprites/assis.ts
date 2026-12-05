/**
 * Personnage assis au poste (pose « assis » et « tape »). L'image est ancrée au centre de la case du poste :
 * le décalage vers la chaise est déjà dedans. Les pixels cachés par le bureau (vu de face) ou par le dossier
 * (vu de dos) sont déjà retirés : on peut donc dessiner le personnage APRÈS l'objet « bureau », toujours.
 */
import type { Direction, ImagePixels, Pose } from '../contrat';
import { cerner, ecran, nuance, versImage } from './outils';
import { estDos, figure, paletteDe, persoDe } from './figure';
import { couchesPoste, MAIN_F, MAIN_Z, nouvelleScene, positionSiege } from './poste';

const couches = new Map<string, ReturnType<typeof couchesPoste>>();
function couchesCache(dir: Direction, directeur: boolean): ReturnType<typeof couchesPoste> {
  const cle = `${dir}|${directeur ? 1 : 0}`;
  let c = couches.get(cle);
  if (!c) {
    c = couchesPoste(dir, undefined, directeur);
    couches.set(cle, c);
  }
  return c;
}

export function spriteAssis(id: string, couleur: string, pose: Pose, dir: Direction, frame: number, libre: boolean): ImagePixels {
  const dos = estDos(dir);
  const directeur = id === 'yohan';
  const a = persoDe(id);
  const pal = paletteDe(a, couleur);
  const fig = figure(id, couleur, dir, { dos, pose, frame, assis: true, sansObjet: true });
  const [sx, sy] = libre ? ecran(dir, 0.5, 0.5, 6.8) : positionSiege(dir);
  const corps = nouvelleScene();
  corps.poser(fig, Math.round(sx) - 8, Math.round(sy) - 20);
  const mains = nouvelleScene();

  if (libre) {
    // sur un canapé ou une chaise libre : bras posés sur les cuisses, genoux vers l'avant
    const ox = Math.round(sx) - 8;
    const oy = Math.round(sy) - 20;
    const sensX = dir === 'se' || dir === 'ne' ? 1 : -1;
    const p = pal.p!;
    if (!dos) {
      for (let i = 0; i < 2; i++) {
        mains.rect(ox + 5 + sensX * (3 + i), oy + 21 + i, 6, 2, i ? nuance(p, 0.9) : p);
      }
      mains.rect(ox + 6 + sensX * 5, oy + 24, 2, 3, nuance(p, 0.85));
      mains.rect(ox + 9 + sensX * 5, oy + 24, 2, 3, nuance(p, 0.75));
      mains.rect(ox + 5 + sensX * 5, oy + 27, 3, 1, pal.k);
      mains.rect(ox + 9 + sensX * 5, oy + 27, 3, 1, pal.k);
    }
    corps.rect(ox + 3, oy + 12, 1, 4, pal.c);
    corps.rect(ox + 12, oy + 12, 1, 4, pal.C);
    corps.rect(ox + 3, oy + 16, 1, 2, pal.s);
    corps.rect(ox + 12, oy + 16, 1, 2, pal.s);
    const t = nouvelleScene();
    t.poser(corps);
    t.poser(mains);
    cerner(t);
    return versImage(t);
  }

  const c = couchesCache(dir, directeur);
  // mains sur le clavier (tape : elles alternent, assis : elles bougent à peine)
  const typing = pose === 'tape';
  const hz = (k: number): number => MAIN_Z + (typing ? [0, 1.1, 0.4, 1.3][(frame + k) % 4]! : k === 0 && frame % 2 ? 0.6 : 0);
  const cibleA = ecran(dir, MAIN_F, 0.37, hz(0));
  const cibleB = ecran(dir, MAIN_F, 0.63, hz(2));
  const [cibleG, cibleD] = cibleA[0] <= cibleB[0] ? [cibleA, cibleB] : [cibleB, cibleA];
  const epaules: [number, number, string, [number, number]][] = [
    [Math.round(sx) - 8 + 3, Math.round(sy) - 20 + 12, pal.c!, cibleG],
    [Math.round(sx) - 8 + 12, Math.round(sy) - 20 + 12, pal.C!, cibleD],
  ];
  for (const [ex, ey, manche, cible] of epaules) {
    const cx = Math.round(cible[0]);
    const cy = Math.round(cible[1]);
    mains.ligne(ex, ey, cx, cy, manche);
    mains.ligne(ex, ey + 1, cx, cy + 1, manche);
    mains.p(cx, cy, pal.s);
    mains.p(cx + (cx >= ex ? 1 : -1), cy, pal.s);
  }

  corps.masquer(c.avant);
  mains.masquer(c.avantEcran);

  const t = nouvelleScene();
  if (dos) {
    t.poser(mains);
    t.poser(corps);
  } else {
    t.poser(corps);
    t.poser(mains);
  }
  cerner(t, c.avant);
  return versImage(t);
}
