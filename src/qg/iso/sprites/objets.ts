/**
 * Meubles et objets (une case, hauteur libre). Repère « meuble » : f = vers l'avant (`direction`), l = latéral.
 * Pour tout objet SAUF `bureau` et `bureau-directeur`, `direction` = côté où regarde la FACE AVANT du meuble
 * (un meuble contre le mur nord a `so`, contre le mur ouest `se`). Pour le poste, `direction` = côté du bureau
 * (là où l'agent regarde), comme `Poste.direction`.
 */
import type { Direction, ImagePixels, TypeObjet } from '../contrat';
import { boite, bruit, cerner, cylindre, ecran, ellipse, melange, nuance, teinteValide, Toile, versImage } from './outils';
import { BOIS, imagePoste, NEUTRE, OR } from './poste';

const nouvelle = (): Toile => new Toile(88, 80, 44, 56);
const fin = (t: Toile): ImagePixels => {
  cerner(t);
  return versImage(t);
};

const CORAIL = '#e07a5f';
const BLEU = '#4b86c8';
const VIOLET = '#9a6bc0';
const OCRE = '#e2b455';
const SARCELLE = '#3aa090';
const LIVRES = [CORAIL, BLEU, VIOLET, OCRE, SARCELLE, '#d8d2c4'];

function machineCafe(dir: Direction): ImagePixels {
  const t = nouvelle();
  const corps = '#403d50';
  boite(t, dir, { f: [0.2, 0.8], l: [0.2, 0.8], z: [0, 9], base: corps, avant: (_l, z) => (z < 1.5 ? '#2a2733' : corps) });
  boite(t, dir, {
    f: [0.2, 0.8],
    l: [0.2, 0.8],
    z: [9, 26],
    haut: '#5a566c',
    base: corps,
    avant: (l, z) => {
      if (l < 0.24 || l > 0.76) return '#2f2c3b';
      if (z > 20 && z < 24 && l > 0.32 && l < 0.68) return z > 21.2 && z < 22.8 && l > 0.36 && l < 0.64 ? '#8ff0c8' : '#25232e'; // afficheur
      if (z > 16.2 && z < 17.6) return l < 0.4 ? '#e5484d' : l < 0.6 ? OCRE : '#4cc38a'; // boutons
      if (z > 10 && z < 15 && l > 0.38 && l < 0.62) return '#1d1b25'; // niche de la buse
      return '#c4c8d4';
    },
  });
  boite(t, dir, { f: [0.3, 0.7], l: [0.3, 0.7], z: [26, 29], haut: '#6a4a36', base: '#5a566c' });
  boite(t, dir, { f: [0.78, 0.96], l: [0.3, 0.7], z: [8, 9.2], haut: (_f, l) => ((Math.floor(l * 16) % 2) ? '#35323f' : '#4a4658'), base: '#2f2c3b' });
  boite(t, dir, { f: [0.84, 0.9], l: [0.46, 0.54], z: [9.2, 12], haut: '#6b4228', base: '#f4f1ea' });
  return fin(t);
}

function comptoir(dir: Direction): ImagePixels {
  const t = nouvelle();
  boite(t, dir, {
    f: [0.15, 0.85],
    l: [0, 1],
    z: [0, 11],
    haut: BOIS.moyen,
    avant: (l, z) => (z < 1.2 ? '#4a3a30' : Math.floor(l * 10) % 2 === 0 ? '#9b7650' : '#a98458'),
    base: BOIS.moyen,
  });
  boite(t, dir, { f: [0.1, 0.9], l: [0, 1], z: [11, 12.6], haut: '#f0ece6', base: '#d8d3ca' });
  // tasse et cloche à gâteau
  boite(t, dir, { f: [0.4, 0.5], l: [0.16, 0.26], z: [12.6, 15.4], haut: '#5b3a24', base: CORAIL });
  cylindre(t, dir, 0.52, 0.68, 4.5, 12.6, 14.2, '#fffaf0', '#fffaf0');
  cylindre(t, dir, 0.52, 0.68, 3.6, 14.2, 17.2, '#dff1f7', nuance('#cfe6f2', 1), (x, y) => (((x + y) % 3 === 0) ? '#f4fbff' : '#bcd9e6'));
  return fin(t);
}

function tableHaute(dir: Direction): ImagePixels {
  const t = nouvelle();
  cylindre(t, dir, 0.5, 0.5, 6, 0, 1.4, '#3e3b4b', '#2f2c3b');
  boite(t, dir, { f: [0.46, 0.54], l: [0.46, 0.54], z: [1.4, 15], base: NEUTRE.gris });
  cylindre(t, dir, 0.5, 0.5, 10, 15, 16.6, '#efebe4', '#b4aea2');
  // tasse + carnet
  boite(t, dir, { f: [0.36, 0.44], l: [0.4, 0.48], z: [16.6, 19.2], haut: '#5b3a24', base: CORAIL });
  boite(t, dir, { f: [0.55, 0.68], l: [0.5, 0.62], z: [16.6, 17.1], haut: '#fff', base: '#cfcbd8' });
  return fin(t);
}

function tableReunion(dir: Direction): ImagePixels {
  const t = nouvelle();
  for (const [f, l] of [[0.1, 0.04], [0.1, 0.9], [0.84, 0.04], [0.84, 0.9]] as const) {
    boite(t, dir, { f: [f, f + 0.06], l: [l, l + 0.06], z: [0, 9], base: '#5a4636' });
  }
  boite(t, dir, {
    f: [0.06, 0.94],
    l: [0, 1],
    z: [9, 11],
    haut: (f, l) => (Math.abs(f - 0.5) < 0.43 && Math.abs(l - 0.5) < 0.5 ? (Math.floor(l * 8) % 2 ? '#c8a47a' : '#cfae85') : '#c8a47a'),
    base: '#a98458',
    avant: (_l, z) => (z > 10.2 ? '#d8bc94' : '#93704a'),
    arriere: (_l, z) => (z > 10.2 ? '#d8bc94' : '#93704a'),
  });
  boite(t, dir, { f: [0.3, 0.5], l: [0.28, 0.46], z: [11, 11.4], haut: '#fdfdff', base: '#cfcbd8' });
  boite(t, dir, { f: [0.52, 0.6], l: [0.66, 0.74], z: [11, 13.4], haut: '#5b3a24', base: '#7ec1d8' });
  return fin(t);
}

function chaise(dir: Direction, teinte?: string): ImagePixels {
  const t = nouvelle();
  const c = teinteValide(teinte, '#5d5a73');
  for (const [f, l] of [[0.2, 0.22], [0.2, 0.7], [0.72, 0.22], [0.72, 0.7]] as const) {
    boite(t, dir, { f: [f, f + 0.08], l: [l, l + 0.08], z: [0, 4.6], base: NEUTRE.gris });
  }
  boite(t, dir, { f: [0.16, 0.84], l: [0.2, 0.8], z: [4.6, 6.4], haut: nuance(c, 1.15), base: c });
  boite(t, dir, { f: [0.12, 0.2], l: [0.2, 0.8], z: [6.4, 15], haut: nuance(c, 1.2), arriere: nuance(c, 0.95), avant: nuance(c, 0.9), base: nuance(c, 0.85) });
  return fin(t);
}

function canape(dir: Direction, teinte?: string): ImagePixels {
  const t = nouvelle();
  const c = teinteValide(teinte, '#8a79b5');
  const clair = nuance(c, 1.18);
  boite(t, dir, { f: [0.1, 0.96], l: [0, 1], z: [0, 3.5], base: '#3a3647' });
  // dossier
  boite(t, dir, { f: [0.1, 0.32], l: [0.03, 0.97], z: [3.5, 15], haut: clair, avant: c, arriere: nuance(c, 0.92), base: nuance(c, 0.9) });
  // assise : deux coussins
  boite(t, dir, { f: [0.32, 0.96], l: [0.13, 0.49], z: [3.5, 7.6], haut: clair, base: c });
  boite(t, dir, { f: [0.32, 0.96], l: [0.51, 0.87], z: [3.5, 7.6], haut: clair, base: c });
  // accoudoirs
  boite(t, dir, { f: [0.1, 0.96], l: [0, 0.13], z: [3.5, 11], haut: nuance(c, 1.1), base: nuance(c, 0.92) });
  boite(t, dir, { f: [0.1, 0.96], l: [0.87, 1], z: [3.5, 11], haut: nuance(c, 1.1), base: nuance(c, 0.92) });
  // petit coussin
  boite(t, dir, { f: [0.42, 0.58], l: [0.16, 0.3], z: [7.6, 11.5], haut: melange(c, '#ffffff', 0.5), base: melange(c, '#ffffff', 0.35) });
  return fin(t);
}

function plante(): ImagePixels {
  const t = nouvelle();
  const dir: Direction = 'se';
  cylindre(t, dir, 0.5, 0.5, 7, 0, 8, '#4a392f', '#c9694b');
  cylindre(t, dir, 0.5, 0.5, 7.4, 7.2, 8.8, '#4a392f', '#dc8a68');
  const [cx, cy] = ecran(dir, 0.5, 0.5, 9);
  const vert = (dx: number, dy: number, rx: number, ry: number) => (x: number, y: number): string => {
    const k = ((x + 0.5 - dx) / rx + (y + 0.5 - dy) / ry) / 2; // -1 (haut-gauche) … 1 (bas-droite)
    const b = bruit(x, y, 4);
    if (k < -0.35) return b > 0.7 ? '#8fd39a' : '#6cc283';
    if (k < 0.2) return b > 0.8 ? '#6cc283' : '#4aa56c';
    return b > 0.85 ? '#4aa56c' : '#2f7d55';
  };
  const blobs: [number, number, number, number][] = [
    [cx, cy - 4, 10, 6],
    [cx - 6, cy - 10, 7, 6],
    [cx + 6, cy - 11, 7, 6],
    [cx - 1, cy - 15, 8, 7],
    [cx + 1, cy - 21, 5, 5],
  ];
  for (const [x, y, rx, ry] of blobs) ellipse(t, x, y, rx, ry, vert(x, y, rx, ry));
  return fin(t);
}

function toilettes(dir: Direction): ImagePixels {
  const t = nouvelle();
  const cloison = '#b4bccb';
  boite(t, dir, {
    f: [0.12, 0.88],
    l: [0.14, 0.86],
    z: [0, 27],
    haut: '#d2d8e4',
    base: cloison,
    avant: (l, z) => {
      if (z < 1.4) return '#2a2733';
      if (l < 0.16 || l > 0.84 || z > 25.4 || z < 2.4) return '#8e98ac'; // cadre
      if (z > 21.6 && z < 24.6) return Math.floor(z * 1.6) % 2 === 0 ? '#707b92' : '#a8b2c6'; // lamelles
      if (l > 0.44 && l < 0.62 && z > 15.4 && z < 19) return '#eceaf2'; // plaque
      return '#8896b0'; // porte
    },
    arriere: cloison,
  });
  return fin(t);
}

function lavabo(dir: Direction): ImagePixels {
  const t = nouvelle();
  // miroir au fond
  boite(t, dir, {
    f: [0.04, 0.09],
    l: [0.18, 0.82],
    z: [15, 28],
    base: '#cdd2dc',
    avant: (l, z) => {
      if (l < 0.22 || l > 0.78 || z < 16 || z > 27) return '#8f97a8';
      return (l * 20 + z) % 9 < 2.2 ? '#f2fbff' : '#a9d6ee';
    },
  });
  boite(t, dir, {
    f: [0.12, 0.88],
    l: [0.1, 0.9],
    z: [0, 10],
    haut: (f, l) => {
      const dx = (f - 0.52) / 0.24;
      const dy = (l - 0.5) / 0.3;
      const d = dx * dx + dy * dy;
      if (d < 0.3) return '#9fb4c8';
      if (d < 1) return '#dce4ee';
      return '#f4f2f6';
    },
    avant: (l, z) => (z < 1.2 ? '#4a3a30' : Math.abs(l - 0.5) < 0.02 || z > 9.2 ? '#7a5c3c' : Math.abs(l - 0.42) < 0.03 || Math.abs(l - 0.58) < 0.03 ? (z > 5 && z < 7 ? '#e8e4dc' : '#a98458') : '#a98458'),
    base: '#a98458',
  });
  boite(t, dir, { f: [0.16, 0.22], l: [0.47, 0.53], z: [10, 13.4], base: '#d4d8e2' });
  boite(t, dir, { f: [0.16, 0.34], l: [0.48, 0.52], z: [12.4, 13.4], base: '#d4d8e2' });
  return fin(t);
}

function porte(dir: Direction): ImagePixels {
  const t = nouvelle();
  const cadre = '#4a4658';
  boite(t, dir, { f: [0, 0.13], l: [0, 0.1], z: [0, 27], base: cadre });
  boite(t, dir, { f: [0, 0.13], l: [0.9, 1], z: [0, 27], base: cadre });
  boite(t, dir, { f: [0, 0.13], l: [0, 1], z: [23, 27], haut: '#6a667c', base: cadre });
  // battant ouvert contre le montant gauche
  boite(t, dir, {
    f: [0.13, 0.66],
    l: [0.1, 0.15],
    z: [0, 23],
    haut: '#c9a47a',
    base: '#b08a5e',
    gauche: (f, z) => (f > 0.58 && z > 10 && z < 13 ? '#e8d9b8' : Math.abs(z - 11.5) > 8.5 || f < 0.2 ? '#9a7850' : '#b08a5e'),
    droite: (f, z) => (f > 0.58 && z > 10 && z < 13 ? '#e8d9b8' : Math.abs(z - 11.5) > 8.5 || f < 0.2 ? '#9a7850' : '#b08a5e'),
  });
  return fin(t);
}

function etagere(dir: Direction): ImagePixels {
  const t = nouvelle();
  const bois = '#a98458';
  boite(t, dir, { f: [0.08, 0.13], l: [0.05, 0.95], z: [0, 31], base: nuance(bois, 0.85) });
  boite(t, dir, { f: [0.08, 0.46], l: [0.05, 0.1], z: [0, 31], base: bois });
  boite(t, dir, { f: [0.08, 0.46], l: [0.9, 0.95], z: [0, 31], base: bois });
  const planches = [0.5, 10, 20, 30];
  planches.forEach((z, k) => {
    boite(t, dir, { f: [0.08, 0.46], l: [0.05, 0.95], z: [z, z + 1.3], haut: '#c9a47a', base: bois });
    if (k === 3) return;
    // livres et boîtes sur la planche
    let l = 0.13;
    let i = 0;
    while (l < 0.82) {
      const w = 0.06 + bruit(k, i, 1) * 0.06;
      const h = 4.5 + bruit(k, i, 2) * 3.5;
      const boiteBoite = bruit(k, i, 3) > 0.8;
      boite(t, dir, {
        f: [0.16, boiteBoite ? 0.42 : 0.36],
        l: [l, l + w],
        z: [z + 1.3, z + 1.3 + h],
        haut: nuance(LIVRES[(k * 3 + i) % LIVRES.length]!, 1.15),
        avant: (_l, zz) => (zz > z + 1.3 + h * 0.5 && zz < z + 1.3 + h * 0.62 ? '#f4f1ea' : LIVRES[(k * 3 + i) % LIVRES.length]!),
        base: LIVRES[(k * 3 + i) % LIVRES.length]!,
      });
      l += w + 0.012;
      i++;
    }
  });
  return fin(t);
}

function tableauBlanc(dir: Direction): ImagePixels {
  const t = nouvelle();
  boite(t, dir, { f: [0.4, 0.52], l: [0.1, 0.17], z: [0, 11], base: NEUTRE.gris });
  boite(t, dir, { f: [0.4, 0.52], l: [0.83, 0.9], z: [0, 11], base: NEUTRE.gris });
  boite(t, dir, { f: [0.4, 0.52], l: [0.06, 0.94], z: [10, 11.4], base: '#6f7686' });
  boite(t, dir, {
    f: [0.43, 0.49],
    l: [0.06, 0.94],
    z: [11.4, 29],
    haut: '#9aa0ae',
    avant: (l, z) => {
      if (l < 0.1 || l > 0.9 || z < 12.4 || z > 28) return '#9aa0ae';
      // gribouillis : deux encadrés reliés par une flèche, quelques lignes
      if (z > 22 && z < 26 && l > 0.16 && l < 0.4 && (z < 23 || z > 25 || l < 0.18 || l > 0.38)) return BLEU;
      if (z > 22 && z < 26 && l > 0.6 && l < 0.84 && (z < 23 || z > 25 || l < 0.62 || l > 0.82)) return CORAIL;
      if (z > 23.4 && z < 24.4 && l > 0.4 && l < 0.6) return '#3a3847';
      if (z > 16.6 && z < 17.6 && l > 0.18 && l < 0.7) return '#3a3847';
      if (z > 14.2 && z < 15.2 && l > 0.18 && l < 0.55) return VIOLET;
      return '#f8f8fc';
    },
    arriere: (l, z) => (l < 0.1 || l > 0.9 || z < 12.4 || z > 28 ? '#9aa0ae' : '#f8f8fc'),
    base: '#9aa0ae',
  });
  return fin(t);
}

const ORIENTE_NE: Direction = 'ne';

export function spriteObjetImpl(type: TypeObjet, direction: Direction, teinte?: string): ImagePixels {
  const d = direction === 'ne' || direction === 'no' || direction === 'se' || direction === 'so' ? direction : ORIENTE_NE;
  const tn = teinte ? teinteValide(teinte, '') || undefined : undefined;
  switch (type) {
    case 'bureau': return imagePoste(d, tn);
    case 'bureau-directeur': return imagePoste(d, tn ?? OR, true);
    case 'machine-cafe': return machineCafe(d);
    case 'comptoir': return comptoir(d);
    case 'table-haute': return tableHaute(d);
    case 'table-reunion': return tableReunion(d);
    case 'chaise': return chaise(d, tn);
    case 'canape': return canape(d, tn);
    case 'plante': return plante();
    case 'toilettes': return toilettes(d);
    case 'lavabo': return lavabo(d);
    case 'porte': return porte(d);
    case 'etagere': return etagere(d);
    case 'tableau-blanc': return tableauBlanc(d);
    default: return chaise(d, tn);
  }
}
