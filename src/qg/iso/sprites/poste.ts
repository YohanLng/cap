/**
 * Poste de travail (bureau + écran + chaise) en deux couches, pour intercaler le personnage assis :
 *  - arriere : tout ce qui est derrière le personnage (siège, et le bureau si on le voit de dos) ;
 *  - avant   : tout ce qui passe devant lui (le bureau et l'écran vu de face, ou le dossier de la chaise vu de dos).
 * `direction` = côté où se trouve le bureau (là où le personnage regarde).
 */
import type { Direction } from '../contrat';
import { boite, bruit, cerner, ecran, nuance, Toile, versImage } from './outils';
import type { ImagePixels } from '../contrat';

export const SIEGE_F = 0.32;
export const SIEGE_Z = 6.2;
export const MAIN_F = 0.64;
export const MAIN_Z = 10.9;

export const BOIS = { clair: '#d8bc94', moyen: '#b08a5e', sombre: '#6e4d38' };
export const NEUTRE = { blanc: '#ece8e0', gris: '#9097a6', graphite: '#3e3b4b', noir: '#27242f' };
export const OR = '#d6aa2c';

export interface Couches {
  arriere: Toile;
  avant: Toile;
  /** Part de `avant` qui cache aussi les mains (écran, dossier). */
  avantEcran: Toile;
}

export const nouvelleScene = (): Toile => new Toile(88, 80, 44, 54);

/** Face « écran » : cadre sombre, dalle claire avec des lignes de texte. */
function dalle(lg: [number, number], hz: [number, number], lueur: string): (l: number, z: number) => string {
  return (l, z) => {
    const [l0, l1] = lg;
    const [z0, z1] = hz;
    const dedans = l > l0 + 0.035 && l < l1 - 0.035 && z > z0 + 1 && z < z1 - 1;
    if (!dedans) return '#2d2b38';
    const ligne = Math.floor((z - z0 - 1) / 1.6);
    const debut = l0 + 0.06;
    const longueur = 0.1 + bruit(ligne, 3) * 0.28;
    if (l > debut && l < debut + longueur && (z - z0 - 1) % 1.6 < 0.9) return '#4b78c8';
    return lueur;
  };
}

function chaise(t: Toile, dir: Direction, haute: boolean, couleurSiege: string): void {
  const sombre = nuance(couleurSiege, 0.8);
  boite(t, dir, { f: [0.2, 0.44], l: [0.38, 0.62], z: [0, 1.2], base: NEUTRE.noir });
  boite(t, dir, { f: [0.3, 0.34], l: [0.48, 0.52], z: [1.2, SIEGE_Z - 1.6], base: NEUTRE.gris });
  boite(t, dir, { f: [0.15, 0.47], l: [0.29, 0.71], z: [SIEGE_Z - 1.7, SIEGE_Z], haut: nuance(couleurSiege, 1.12), base: sombre });
  void haute;
}
function dossier(t: Toile, dir: Direction, haute: boolean, couleurSiege: string, accent?: string): void {
  const h = haute ? 15.5 : 12.8;
  boite(t, dir, {
    f: [0.1, 0.17],
    l: [0.3, 0.7],
    z: [SIEGE_Z + 0.6, h],
    haut: nuance(couleurSiege, 1.15),
    arriere: (_l, z) => (accent && z > h - 2.2 ? accent : nuance(couleurSiege, 1.02)),
    avant: nuance(couleurSiege, 0.9),
    base: nuance(couleurSiege, 0.85),
  });
}

function bureau(t: Toile, dir: Direction, teinte: string | undefined, directeur: boolean): void {
  const fb = directeur ? 0.4 : 0.44;
  const top = directeur ? '#8a5a3c' : BOIS.clair;
  const cote = directeur ? '#5d3b28' : BOIS.moyen;
  const accent = directeur ? OR : teinte ?? BOIS.sombre;
  // flancs + fond (le dessous reste creux)
  boite(t, dir, { f: [fb + 0.03, 0.9], l: [0.07, 0.13], z: [0, 9], base: cote });
  boite(t, dir, { f: [fb + 0.03, 0.9], l: [0.87, 0.93], z: [0, 9], base: cote });
  boite(t, dir, { f: [0.84, 0.89], l: [0.13, 0.87], z: [1.5, 9], base: nuance(cote, 0.8) });
  // plateau
  boite(t, dir, {
    f: [fb, 0.92],
    l: [0.03, 0.97],
    z: [9, 10.8],
    haut: (f, l) => (directeur && (f < fb + 0.035 || f > 0.885 || l < 0.065 || l > 0.935) ? OR : top),
    avant: (_l, z) => (z > 10 ? accent : cote),
    arriere: (_l, z) => (z > 10 ? accent : cote),
    gauche: (_f, z) => (z > 10 ? accent : cote),
    droite: (_f, z) => (z > 10 ? accent : cote),
  });
}

function peripheriques(t: Toile, dir: Direction, teinte: string | undefined, directeur: boolean): void {
  // clavier
  boite(t, dir, {
    f: [0.57, 0.69],
    l: [0.3, 0.7],
    z: [10.8, 11.5],
    haut: (f, l) => ((Math.floor(l * 18) + Math.floor(f * 18)) % 2 === 0 ? '#c4c0d2' : '#8f8ba3'),
    base: '#4a4859',
  });
  // souris
  boite(t, dir, { f: [0.6, 0.66], l: [0.76, 0.82], z: [10.8, 11.6], base: '#d4d0e0' });
  // tasse
  boite(t, dir, { f: [0.62, 0.7], l: [0.1, 0.18], z: [10.8, 13.4], haut: '#5b3a24', base: teinte ?? '#ece8e0' });
  void directeur;
}

function ecranPoste(t: Toile, dir: Direction, directeur: boolean): void {
  const l: [number, number] = directeur ? [0.2, 0.8] : [0.27, 0.73];
  const z: [number, number] = directeur ? [12.8, 24] : [12.8, 22];
  boite(t, dir, { f: [0.74, 0.77], l: [0.46, 0.54], z: [10.8, 12.8], base: '#575467' });
  boite(t, dir, { f: [0.71, 0.8], l: [0.4, 0.6], z: [10.8, 11.5], base: '#474454' });
  boite(t, dir, {
    f: [0.725, 0.775],
    l,
    z,
    haut: '#3b3947',
    arriere: dalle(l, z, '#a8e0ff'),
    avant: (_l, zz) => (zz > z[1] - 1.5 ? '#6a6678' : '#4d4a5c'),
    base: '#3d3a4a',
  });
}

/** Couches du poste standard ou du bureau du Directeur. */
export function couchesPoste(dir: Direction, teinte?: string, directeur = false): Couches {
  const arriere = nouvelleScene();
  const avant = nouvelleScene();
  const avantEcran = nouvelleScene();
  const dessus = dir === 'se' || dir === 'so'; // vu de face : bureau devant le personnage
  const couleurSiege = directeur ? '#3a2f35' : '#4b4960';
  const piece = directeur ? OR : undefined;
  chaise(arriere, dir, directeur, couleurSiege);
  if (dessus) {
    dossier(arriere, dir, directeur, couleurSiege, piece);
    bureau(avant, dir, teinte, directeur);
    peripheriques(avant, dir, teinte, directeur);
    ecranPoste(avant, dir, directeur);
    ecranPoste(avantEcran, dir, directeur);
    cerner(avant);
    cerner(avantEcran);
  } else {
    bureau(arriere, dir, teinte, directeur);
    peripheriques(arriere, dir, teinte, directeur);
    ecranPoste(arriere, dir, directeur);
    dossier(avant, dir, directeur, couleurSiege, piece);
    dossier(avantEcran, dir, directeur, couleurSiege, piece);
    cerner(avant);
    cerner(avantEcran);
  }
  cerner(arriere);
  return { arriere, avant, avantEcran };
}

/** Image de l'objet « bureau » complet (chaise + bureau), sans personnage. */
export function imagePoste(dir: Direction, teinte?: string, directeur = false): ImagePixels {
  const c = couchesPoste(dir, teinte, directeur);
  const t = nouvelleScene();
  t.poser(c.arriere);
  t.poser(c.avant);
  return versImage(t);
}

export const positionSiege = (dir: Direction): [number, number] => ecran(dir, SIEGE_F, 0.5, SIEGE_Z);
