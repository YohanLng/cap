/**
 * Bureau V2 — génération du plan (logique pure, déterministe, sans rendu).
 *
 * Principes :
 *  - La plateforme est un rectangle de cases (30×22 pour l'équipe actuelle) sur un sol « parquet » qui sert d'allées.
 *  - Chaque salle (pôle, réunion, cafétéria, toilettes, détente) est un rectangle murés sur ses quatre côtés, avec une porte au sud.
 *    Un mur est une arête entre deux cases : il est porté par `murN` / `murO` de la case située au sud / à l'est de l'arête.
 *  - Les salles sont rangées en rangées (« étagères ») séparées d'allées : 1 case entre deux salles voisines, 2 entre deux rangées.
 *  - Directions : 'ne' = case gy-1, 'no' = case gx-1, 'se' = case gx+1, 'so' = case gy+1.
 *  - Une `porte` est posée sur la case qui porte l'arête-ouverture (donc dans l'allée, au sud de la salle) ; sa direction est 'ne'.
 */
import type { AgentDef, AgentsData } from '../donnees';
import type { Case, Direction, Lieu, Objet, Plan, Poste, TypeLieu, TypeObjet, TypeSol, Zone } from './contrat';

/* ------------------------------------------------------------------ géométrie partagée */

export const VECTEUR: Record<Direction, { dx: number; dy: number }> = {
  ne: { dx: 0, dy: -1 },
  no: { dx: -1, dy: 0 },
  se: { dx: 1, dy: 0 },
  so: { dx: 0, dy: 1 },
};

/** Direction dominante d'un vecteur (déplacement ou regard). */
export function directionDepuis(dx: number, dy: number): Direction {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'se' : 'no';
  return dy >= 0 ? 'so' : 'ne';
}

export const indexCase = (plan: Pick<Plan, 'largeur'>, gx: number, gy: number): number => gy * plan.largeur + gx;

export function dansPlan(plan: Pick<Plan, 'largeur' | 'hauteur'>, gx: number, gy: number): boolean {
  return Number.isInteger(gx) && Number.isInteger(gy) && gx >= 0 && gy >= 0 && gx < plan.largeur && gy < plan.hauteur;
}

/** Pas d'une case à sa voisine (4 directions) : la cible doit être marchable et aucun mur ne doit couper l'arête. */
export function peutPasser(plan: Plan, gx: number, gy: number, nx: number, ny: number): boolean {
  if (!dansPlan(plan, gx, gy) || !dansPlan(plan, nx, ny)) return false;
  const dx = nx - gx;
  const dy = ny - gy;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return false;
  const cible = plan.cases[indexCase(plan, nx, ny)];
  if (!cible.marchable) return false;
  if (dy === -1) return !plan.cases[indexCase(plan, gx, gy)].murN;
  if (dy === 1) return !cible.murN;
  if (dx === -1) return !plan.cases[indexCase(plan, gx, gy)].murO;
  return !cible.murO;
}

/* ------------------------------------------------------------------ constantes de mise en page */

const LARGEUR_CIBLE = 30;
const MARGE = 1; // allée périphérique (haut et gauche)
const ECART_H = 1; // allée entre deux salles d'une même rangée
const ECART_V = 2; // allée entre deux rangées (et en bas)
const COULEUR_NEUTRE = '#6c757d';
const BLOQUANTS = new Set<TypeObjet>(['machine-cafe', 'comptoir', 'table-haute', 'table-reunion', 'toilettes', 'lavabo', 'plante', 'etagere', 'tableau-blanc']);

export const estDirecteur = (a: Pick<AgentDef, 'id' | 'poste'>): boolean => a.id === 'yohan' || a.poste.trim().toLowerCase() === 'directeur';

/* ------------------------------------------------------------------ constructeur */

class Batisseur {
  readonly cases: Case[];
  readonly objets: Objet[] = [];
  readonly postes: Poste[] = [];
  readonly lieux: Lieu[] = [];
  readonly zones: Zone[] = [];
  constructor(
    readonly largeur: number,
    readonly hauteur: number,
  ) {
    this.cases = Array.from({ length: largeur * hauteur }, () => ({ sol: 'parquet' as TypeSol, marchable: true }));
  }
  case(x: number, y: number): Case {
    return this.cases[y * this.largeur + x];
  }
  objet(type: TypeObjet, x: number, y: number, direction: Direction, teinte?: string): void {
    this.objets.push(teinte ? { type, gx: x, gy: y, direction, teinte } : { type, gx: x, gy: y, direction });
    if (BLOQUANTS.has(type)) this.case(x, y).marchable = false;
  }
  lieu(type: TypeLieu, x: number, y: number, direction: Direction): void {
    this.lieux.push({ type, gx: x, gy: y, direction });
  }
  /**
   * Un poste porte son meuble : le sprite `bureau` (chaise + bureau + écran) s'ancre sur la case d'assise et se tourne vers `direction`.
   * Aucun objet n'est posé ; la case devant l'assise (le plateau du bureau) devient simplement non marchable.
   */
  poste(agentId: string, pole: string, x: number, y: number, direction: Direction, directeur = false): void {
    this.postes.push(directeur ? { agentId, pole, gx: x, gy: y, direction, directeur } : { agentId, pole, gx: x, gy: y, direction });
    const v = VECTEUR[direction];
    this.case(x + v.dx, y + v.dy).marchable = false;
  }
  /** Mur sur l'arête nord (haut-droite) de la case. */
  murN(x: number, y: number): void {
    this.case(x, y).murN = true;
  }
  murO(x: number, y: number): void {
    this.case(x, y).murO = true;
  }
}

/* ------------------------------------------------------------------ salles */

interface Salle {
  id: string;
  nom: string;
  couleur?: string;
  w: number;
  h: number;
  sol: TypeSol;
  teinte?: string;
  /** Colonne (relative) de la porte, sur la rangée du bas. */
  porteX: number;
  remplir: (b: Batisseur, ox: number, oy: number) => void;
}

/** Un seul agent : bureau individuel fermé (3×3), porte au sud. */
function salleBureauIndividuel(id: string, nom: string, couleur: string, agent: AgentDef): Salle {
  return {
    id,
    nom,
    couleur,
    w: 3,
    h: 3,
    sol: 'moquette',
    teinte: couleur,
    porteX: 1,
    remplir(b, ox, oy) {
      b.poste(agent.id, id, ox + 1, oy + 1, 'ne', estDirecteur(agent));
      b.objet('plante', ox, oy, 'so');
      b.objet('etagere', ox + 2, oy, 'so');
    },
  };
}

/** 2 agents ou plus : îlots face à face. Une colonne de bureaux par paire, colonnes libres entre elles. */
function salleIlot(id: string, nom: string, couleur: string, agents: AgentDef[]): Salle {
  const colonnes = Math.ceil(agents.length / 2);
  const w = 2 * colonnes + 1;
  return {
    id,
    nom,
    couleur,
    w,
    h: 4,
    sol: 'moquette',
    teinte: couleur,
    porteX: 0,
    remplir(b, ox, oy) {
      agents.forEach((a, i) => {
        const x = ox + 1 + 2 * Math.floor(i / 2);
        const bas = i % 2 === 1;
        // Haut : siège (y=1) regardant au sud ; bas : siège regardant au nord. Les plateaux se partagent la case centrale (y=2).
        b.poste(a.id, id, x, oy + (bas ? 3 : 1), bas ? 'ne' : 'so', estDirecteur(a));
      });
      b.objet('plante', ox, oy, 'so');
      b.objet('etagere', ox + w - 1, oy, 'so');
    },
  };
}

function salleReunion(): Salle {
  return {
    id: 'reunion',
    nom: 'Salle de réunion',
    w: 5,
    h: 3,
    sol: 'moquette',
    teinte: '#8d8573',
    porteX: 0,
    remplir(b, ox, oy) {
      for (let x = 1; x <= 3; x++) {
        b.objet('table-reunion', ox + x, oy + 1, 'so');
        b.objet('chaise', ox + x, oy, 'so');
        b.lieu('reunion', ox + x, oy, 'so');
        b.objet('chaise', ox + x, oy + 2, 'ne');
        b.lieu('reunion', ox + x, oy + 2, 'ne');
      }
      b.objet('chaise', ox, oy + 1, 'se');
      b.lieu('reunion', ox, oy + 1, 'se');
      b.objet('chaise', ox + 4, oy + 1, 'no');
      b.lieu('reunion', ox + 4, oy + 1, 'no');
      b.objet('tableau-blanc', ox + 4, oy, 'so');
    },
  };
}

function salleCafeteria(): Salle {
  return {
    id: 'cafeteria',
    nom: 'Cafétéria',
    w: 7,
    h: 5,
    sol: 'carrelage',
    porteX: 3,
    remplir(b, ox, oy) {
      b.objet('machine-cafe', ox, oy, 'so');
      b.objet('comptoir', ox + 1, oy, 'so');
      b.objet('comptoir', ox + 2, oy, 'so');
      b.objet('plante', ox + 6, oy, 'so');
      for (let x = 0; x <= 2; x++) b.lieu('cafe', ox + x, oy + 1, 'ne');
      b.objet('table-haute', ox + 4, oy + 2, 'so');
      const chaises: [number, number, Direction][] = [
        [3, 2, 'se'],
        [5, 2, 'no'],
        [4, 1, 'so'],
        [4, 3, 'ne'],
      ];
      for (const [x, y, d] of chaises) {
        b.objet('chaise', ox + x, oy + y, d);
        b.lieu('cafe', ox + x, oy + y, d);
      }
    },
  };
}

function salleToilettes(): Salle {
  return {
    id: 'toilettes',
    nom: 'Toilettes',
    w: 5,
    h: 3,
    sol: 'carrelage',
    porteX: 2,
    remplir(b, ox, oy) {
      // Deux cabines (cloisons en murO), deux lavabos ; les lieux sont les cases devant chaque meuble.
      b.objet('toilettes', ox, oy, 'so');
      b.objet('toilettes', ox + 2, oy, 'so');
      b.murO(ox + 1, oy);
      b.murO(ox + 2, oy);
      b.murO(ox + 3, oy);
      b.objet('lavabo', ox + 3, oy, 'so');
      b.objet('lavabo', ox + 4, oy, 'so');
      for (const x of [0, 2, 3, 4]) b.lieu('toilettes', ox + x, oy + 1, 'ne');
    },
  };
}

function salleDetente(): Salle {
  return {
    id: 'detente',
    nom: 'Coin détente',
    w: 5,
    h: 3,
    sol: 'moquette',
    teinte: '#6f8fa8',
    porteX: 3,
    remplir(b, ox, oy) {
      for (let x = 0; x <= 2; x++) {
        b.objet('canape', ox + x, oy, 'so', '#6f8fa8');
        b.lieu('canape', ox + x, oy, 'so');
        b.objet('canape', ox + x, oy + 2, 'ne', '#6f8fa8');
        b.lieu('canape', ox + x, oy + 2, 'ne');
      }
      b.objet('table-haute', ox + 1, oy + 1, 'so');
      b.objet('plante', ox + 4, oy, 'so');
    },
  };
}

/* ------------------------------------------------------------------ génération */

export function genererPlan(def: AgentsData): Plan {
  const idsPoles = new Set(def.poles.map((p) => p.id));
  const groupes = new Map<string, AgentDef[]>();
  for (const a of def.agents) {
    const id = idsPoles.has(a.pole) ? a.pole : 'autres';
    const liste = groupes.get(id) ?? [];
    liste.push(a);
    groupes.set(id, liste);
  }
  // Pôle de repli « autres » pour les agents sans pôle connu, sauf si l'équipe en déclare déjà un (sinon il serait traité deux fois).
  const infos = def.poles.map((p) => ({ id: p.id, nom: p.nom, couleur: p.couleur }));
  if (!idsPoles.has('autres')) infos.push({ id: 'autres', nom: 'Autres', couleur: COULEUR_NEUTRE });

  const sallePole = (info: { id: string; nom: string; couleur: string }): Salle | null => {
    const agents = [...(groupes.get(info.id) ?? [])].sort((a, b) => Number(estDirecteur(b)) - Number(estDirecteur(a)));
    if (agents.length === 0) return null;
    return agents.length === 1 ? salleBureauIndividuel(info.id, info.nom, info.couleur, agents[0]) : salleIlot(info.id, info.nom, info.couleur, agents);
  };
  const salles: Salle[] = [];
  const ajouter = (s: Salle | null) => s && salles.push(s);
  const direction = infos.find((i) => i.id === 'direction');
  if (direction) ajouter(sallePole(direction));
  ajouter(salleReunion());
  for (const info of infos) if (info.id !== 'direction') ajouter(sallePole(info));
  ajouter(salleCafeteria());
  ajouter(salleToilettes());
  ajouter(salleDetente());

  // Rangement en rangées : première rangée complétée de gauche à droite, puis la suivante.
  interface Place {
    salle: Salle;
    x: number;
    y: number;
  }
  const places: Place[] = [];
  let x = MARGE;
  let y = MARGE;
  let hRangee = 0;
  let xMax = 0;
  for (const s of salles) {
    if (x > MARGE && x + s.w + ECART_H > LARGEUR_CIBLE) {
      xMax = Math.max(xMax, x);
      y += hRangee + ECART_V;
      x = MARGE;
      hRangee = 0;
    }
    places.push({ salle: s, x, y });
    x += s.w + ECART_H;
    hRangee = Math.max(hRangee, s.h);
  }
  xMax = Math.max(xMax, x);
  const largeur = Math.max(LARGEUR_CIBLE, xMax);
  const hauteur = y + hRangee + ECART_V;

  const b = new Batisseur(largeur, hauteur);
  for (const { salle: s, x: ox, y: oy } of places) {
    for (let j = 0; j < s.h; j++) {
      for (let i = 0; i < s.w; i++) {
        const c = b.case(ox + i, oy + j);
        c.sol = s.sol;
        if (s.teinte) c.teinte = s.teinte;
      }
    }
    // Murs : nord et ouest portés par la salle, sud et est portés par les cases d'allée voisines.
    for (let i = 0; i < s.w; i++) {
      b.murN(ox + i, oy);
      if (i !== s.porteX) b.murN(ox + i, oy + s.h);
    }
    for (let j = 0; j < s.h; j++) {
      b.murO(ox, oy + j);
      b.murO(ox + s.w, oy + j);
    }
    b.objet('porte', ox + s.porteX, oy + s.h, 'ne');
    s.remplir(b, ox, oy);
    b.zones.push({ id: s.id, nom: s.nom, ...(s.couleur ? { couleur: s.couleur } : {}), x: ox, y: oy, l: s.w, h: s.h });
  }
  return { largeur, hauteur, cases: b.cases, objets: b.objets, postes: b.postes, lieux: b.lieux, zones: b.zones };
}

/* ------------------------------------------------------------------ sortie de contrôle */

const SYMBOLE_OBJET: Record<TypeObjet, string> = {
  bureau: 'BUR',
  'bureau-directeur': 'DIR',
  'machine-cafe': 'MAC',
  comptoir: 'CPT',
  'table-haute': 'TBH',
  'table-reunion': 'TBR',
  chaise: 'chs',
  canape: 'CAN',
  plante: 'plt',
  toilettes: 'WC ',
  lavabo: 'LAV',
  porte: ' / ',
  etagere: 'ETG',
  'tableau-blanc': 'TAB',
};

/**
 * Dessin ASCII du plan (3 caractères par case). Murs : `---` (nord) et `|` (ouest) ; sols : moquette « . », carrelage « : », parquet vide.
 * Siège d'un poste : `<x>` (initiale de l'agent). Place de lieu sans meuble : ` * `.
 */
export function planEnTexte(plan: Plan): string {
  const postes = new Map(plan.postes.map((p) => [indexCase(plan, p.gx, p.gy), p]));
  const lieux = new Set(plan.lieux.map((l) => indexCase(plan, l.gx, l.gy)));
  // Plateau de chaque bureau : la case située devant l'assise du poste.
  const plateaux = new Map<number, string>();
  for (const p of plan.postes) {
    const k = indexCase(plan, p.gx + VECTEUR[p.direction].dx, p.gy + VECTEUR[p.direction].dy);
    if (p.directeur || !plateaux.has(k)) plateaux.set(k, p.directeur ? 'DIR' : 'BUR');
  }
  const objets = new Map<number, Objet>();
  for (const o of plan.objets) objets.set(indexCase(plan, o.gx, o.gy), o);
  const lignes: string[] = [];
  for (let y = 0; y < plan.hauteur; y++) {
    let nord = '';
    let corps = '';
    for (let x = 0; x < plan.largeur; x++) {
      const k = indexCase(plan, x, y);
      const c = plan.cases[k];
      const o = objets.get(k);
      const p = postes.get(k);
      let contenu: string;
      if (p) contenu = `<${p.agentId[0] ?? '?'}>`;
      else if (plateaux.has(k)) contenu = plateaux.get(k)!;
      else if (o) contenu = SYMBOLE_OBJET[o.type];
      else if (lieux.has(k)) contenu = ' * ';
      else contenu = c.sol === 'moquette' ? ' . ' : c.sol === 'carrelage' ? ' : ' : '   ';
      nord += `+${c.murN ? '---' : '   '}`;
      corps += `${c.murO ? '|' : ' '}${contenu}`;
    }
    lignes.push(`${nord}+`.trimEnd(), corps.trimEnd());
  }
  lignes.push(`${'+   '.repeat(plan.largeur)}+`.trimEnd());
  return lignes.join('\n');
}
