/**
 * Données des 26 personnages : tout est décrit par des grilles de caractères.
 * Lettres : voir PAL (pixels.tsx) ; s = peau, h = cheveux, c/C/L = couleur du pôle (normal/foncé/clair).
 * Une grille = [x, y, lignes]. « . » = transparent.
 */
export type Grille = readonly [number, number, readonly string[]];

/** Coiffures (lettre h). */
export const COIFFURES: Record<string, Grille> = {
  aucune: [4, 0, []],
  court: [4, 2, ['.hhhhhh.', 'hhhhhhhh', 'hhhhhhhh', 'h......h']],
  raie: [4, 2, ['..hhhhh.', '.hhhhhhh', 'hhh..hhh', 'h......h']],
  hirsute: [4, 1, ['.h.hh.h.', '.hhhhhh.', 'hhhhhhhh', 'hh.hh.hh', 'h......h']],
  toupet: [4, 0, ['...hhh..', '..hhhhhh', '.hhhhhhh', 'hhhhhhhh', 'hhh...hh', 'h......h']],
  long: [4, 2, ['.hhhhhh.', 'hhhhhhhh', 'hhhhhhhh', 'hh....hh', 'h......h', 'h......h', 'h......h', 'h......h', 'h......h', 'h......h']],
  bob: [4, 2, ['.hhhhhh.', 'hhhhhhhh', 'hhhhhhhh', 'hh....hh', 'hh....hh', 'h......h', 'h......h']],
  chignon: [4, 0, ['...hh...', '..hhhh..', '.hhhhhh.', 'hhhhhhhh', 'hhh..hhh', 'h......h']],
  frise: [4, 1, ['..hhhh..', '.hhhhhh.', 'hhhhhhhh', 'hhhhhhhh', 'hh....hh', 'h......h', 'h......h']],
  afro: [3, 0, ['...hhhh...', '..hhhhhh..', '.hhhhhhhh.', 'hhhhhhhhhh', 'hhhhhhhhhh', 'hhh....hhh', 'hh......hh', 'hh......hh']],
  queue: [4, 2, ['.hhhhhh.', 'hhhhhhhh', 'hhhhhhhhh', 'h......hh', '........h', '........h', '........h']],
  ras: [4, 2, ['.hhhhhh.', 'hhhhhhhh', 'h......h']],
  chauve: [4, 5, ['h......h', 'h......h']],
  couettes: [3, 2, ['..hhhhhh..', '.hhhhhhhh.', '.hhhhhhhh.', 'hhh....hhh', 'hh......hh', 'hh......hh', '.h......h.', '.h......h.']],
};

/** Accessoires de tête (chapeaux, lunettes, barbe…), posés après la coiffure. */
export const ACCESSOIRES: Record<string, Grille> = {
  toque: [4, 0, ['.wwwwww.', 'wwmwwmww', 'wwwwwwww', '.wwwwww.']],
  capuche: [4, 1, ['..CCCC..', '.CCCCCC.', 'CCCCCCCC', 'CC....CC', 'CC....CC', 'CC....CC', 'CC....CC', 'CC....CC', 'CCC..CCC']],
  casque: [4, 1, ['..yyyy..', '.yyyyyy.', 'yyyyyyyy', 'yyyyyyyy']],
  beret: [4, 1, ['...kkkk.', '.kkkkkkk', 'kkkkkkkk']],
  bonnet: [4, 0, ['...yy...', '..CCCC..', '.CCCCCC.', 'CCCCCCCC', 'LLLLLLLL']],
  deerstalker: [4, 1, ['..bbbb..', '.bbbbbb.', 'bbbbbbbb', 'b.bbbb.b', 'b......b']],
  casquette: [4, 1, ['..CCCC..', '.CCCCCC.', 'CCCCCCCC', 'GGGGGGGG']],
  audio: [4, 2, ['.GGGGGG.', 'G......G', 'G......G', 'kk....kk', 'kk....kk']],
  lunettes: [4, 4, ['.GGGGGG.', '.G.GG.G.', '.GGGGGG.']],
  monocle: [4, 4, ['....yyy.', '....y.y.', '....yyy.', '.......g', '.......g']],
  barbe: [4, 7, ['hh....hh', '.hhhhhh.', '..hhhh..']],
  barbiche: [4, 6, ['..hhhh..', '........', '...hh...', '...hh...']],
  bandeau: [4, 3, ['oooooooo', '......oo']],
  pince: [4, 3, ['.....yy.']],
};

/** Hauts de tenue : posés sur le torse (y = 9…). */
export const HAUTS: Record<string, Grille> = {
  costume: [4, 10, ['ccwwwwcC', 'cccGGccC', 'cccGGccC', 'cccGGccC', 'ccccGccC']],
  tablier: [4, 12, ['cwwwwwwc', 'cwwwwwwc', 'cwwwwwwc', 'cwwwwwwc', 'cwwwwwwc', 'cwwwwwwc']],
  echarpe: [4, 9, ['..oooo..', 'oooooooo', '....oo..', '....oo..']],
};

/** Objets tenus à la main gauche (3 colonnes, posés le long du buste, bas de l'objet à la ligne 13). */
export const OBJETS: Record<string, readonly string[]> = {
  tasse: ['.g.', 'bbb', 'www', 'ww.'],
  planche: ['bkb', 'www', 'wGw', 'www', 'wGw'],
  question: ['yyy', '..y', '.y.', '...', '.y.'],
  curseur: ['l..', 'll.', 'lll', '.l.'],
  base: ['lll', 'ggg', 'ggg', 'GGG'],
  bug: ['n.n', 'nrn', 'n.n'],
  cle: ['g.g', 'ggg', '.g.', '.g.', '.g.'],
  palette: ['rby', 'nbl', 'bb.'],
  mobile: ['GGG', 'GlG', 'GlG', 'GlG', 'GGG'],
  pixels: ['cwc', 'wcw', 'cwc'],
  cahier: ['rrr', 'rmr', 'rmr', 'rrr'],
  cadenas: ['.g.', 'g.g', 'yyy', 'yky', 'yyy'],
  journal: ['www', 'GGG', 'www', 'GGG', 'www'],
  loupe: ['ggg', 'glg', 'ggg', '..b', '..b'],
  crayon: ['.r.', '.y.', '.y.', '.y.', '.m.', '.k.'],
  note: ['.rr', '.r.', '.r.', 'rr.'],
  livres: ['yyy', 'rrr', 'lll', 'nnn'],
  cube: ['lll', 'ggG', 'ggG'],
  marteau: ['ggg', 'ggg', '.b.', '.b.', '.b.'],
  liste: ['www', 'nGG', 'www', 'nGG', 'www'],
  etoile: ['.y.', 'yyy', '.y.'],
  clap: ['kwk', 'wkw', 'kkk', 'kwk', 'kkk'],
  ciseaux: ['g.g', '.g.', 'r.r'],
  play: ['rrr', 'rwr', 'rrr'],
  cuillere: ['bbb', 'bbb', '.b.', '.b.', '.b.'],
};

export interface Perso {
  /** Teint 0 (clair) à 3 (foncé). */
  peau: number;
  cheveux: string;
  coiffure: string;
  /** Accessoires de tête, séparés par des espaces. */
  tete?: string;
  objet?: string;
  haut?: string;
  /** Lettre de couleur du pantalon (p, G, b). */
  bas: string;
}

const P = (peau: number, cheveux: string, coiffure: string, tete = '', objet = '', haut = '', bas = 'p'): Perso => ({ peau, cheveux, coiffure, tete, objet, haut, bas });

/** Un personnage par agent de equipe.json ; PERSO_GENERIQUE pour un id inconnu. */
export const PERSOS: Record<string, Perso> = {
  yohan: P(1, 'brun', 'raie', '', '', 'costume', 'G'),
  margaux: P(0, 'roux', 'chignon', '', 'planche'),
  ines: P(2, 'noir', 'long', '', 'question'),
  hugo: P(3, 'noir', 'afro', 'lunettes', 'curseur', '', 'G'),
  leo: P(1, 'brun', 'hirsute', '', 'tasse'),
  sacha: P(0, 'noir', 'raie', 'lunettes', 'base', '', 'G'),
  nora: P(1, 'roux', 'queue', '', 'bug'),
  max: P(2, 'brun', 'court', 'casque', 'cle', '', 'b'),
  oscar: P(3, 'noir', 'court', 'beret barbiche', 'palette', '', 'G'),
  jade: P(2, 'bleu', 'bob', '', 'mobile'),
  lou: P(0, 'blond', 'hirsute', '', 'pixels'),
  basile: P(0, 'gris', 'court', 'deerstalker lunettes', 'cahier', '', 'b'),
  ada: P(2, 'noir', 'aucune', 'capuche', 'cadenas', '', 'G'),
  elliot: P(1, 'blond', 'toupet', 'audio', 'journal'),
  zoe: P(3, 'noir', 'frise', 'lunettes', 'loupe', '', 'b'),
  camille: P(0, 'blond', 'long', '', 'crayon'),
  theo: P(2, 'teal', 'toupet', '', 'note', '', 'G'),
  archie: P(0, 'gris', 'chauve', 'lunettes barbe', 'livres', '', 'b'),
  atlas: P(3, 'noir', 'ras', 'barbe', 'cube', '', 'G'),
  forge: P(2, 'roux', 'ras', 'bandeau', 'marteau', '', 'b'),
  iris: P(1, 'noir', 'bob', 'monocle', 'liste'),
  lumi: P(0, 'rose', 'couettes', 'pince', 'etoile'),
  kael: P(1, 'brun', 'court', 'bonnet', 'clap', 'echarpe', 'G'),
  mila: P(2, 'noir', 'chignon', 'audio', 'ciseaux'),
  scout: P(3, 'noir', 'court', 'casquette', 'play', '', 'G'),
  paulette: P(1, 'gris', 'bob', 'toque', 'cuillere', 'tablier'),
};
export const PERSO_GENERIQUE: Perso = P(1, 'brun', 'court');
