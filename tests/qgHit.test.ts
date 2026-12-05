import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AgentDef, AgentsData, AgentVue } from '../src/qg/donnees';
import { grouperParPole } from '../src/qg/donnees';
import { ordonnerProfondeur, trouverSous, type Boite } from '../src/qg/iso/hit';
import { genererPlan } from '../src/qg/iso/plan';
import { persoDe } from '../src/qg/iso/sprites/figure';
import { spritePerso } from '../src/qg/iso/sprites';
import { SpriteAgent } from '../src/qg/sprites';

/* ---------- tri en profondeur ---------- */
describe('ordonnerProfondeur', () => {
  it('trie par profondeur croissante, départage stable par numéro', () => {
    const cle = [5, 1, 3, 1, 9];
    const ordre = [0, 1, 2, 3, 4];
    ordonnerProfondeur(ordre, cle, 5);
    expect(ordre).toEqual([1, 3, 2, 0, 4]);
  });
  it('ne touche que les n premiers éléments et reste stable sur un tableau déjà trié', () => {
    const ordre = [0, 1, 2, 99];
    ordonnerProfondeur(ordre, [1, 2, 3], 3);
    expect(ordre).toEqual([0, 1, 2, 99]);
  });
  it('rétablit l’ordre après un léger désordre (cas d’une image à l’autre)', () => {
    const ordre = [0, 1, 2, 3];
    ordonnerProfondeur(ordre, [1, 2, 3, 4], 4);
    ordonnerProfondeur(ordre, [1, 5, 3, 4], 4); // l'agent 1 passe devant
    expect(ordre).toEqual([0, 2, 3, 1]);
  });
});

/* ---------- hit-test ---------- */
const boites: (Boite | null)[] = [
  { id: 'fond', x0: 0, y0: 0, l: 20, h: 30 },
  { id: 'devant', x0: 10, y0: 10, l: 20, h: 30 }, // chevauche « fond »
  null, // non dessiné
  { id: 'petit', x0: 100, y0: 100, l: 10, h: 10 },
];
const ordre = [0, 1, 2, 3];
const trouver = (x: number, y: number, mini = 0) => trouverSous(ordre, 4, (i) => boites[i] ?? null, x, y, mini);

describe('trouverSous (clic sur un agent)', () => {
  it('renvoie l’agent sous le point, le premier plan d’abord', () => {
    expect(trouver(5, 5)).toBe('fond');
    expect(trouver(15, 15)).toBe('devant'); // zone commune : le dernier de l'ordre l'emporte
    expect(trouver(25, 35)).toBe('devant');
  });
  it('respecte l’ordre de profondeur : inverser l’ordre inverse le gagnant', () => {
    expect(trouverSous([1, 0, 2, 3], 4, (i) => boites[i] ?? null, 15, 15, 0)).toBe('fond');
  });
  it('bords : le coin haut-gauche est dedans, le bord droit/bas est dehors', () => {
    expect(trouver(0, 0)).toBe('fond');
    expect(trouver(20, 5)).toBeNull(); // x0 + l exclu (et hors de « devant » en y)
    expect(trouver(-0.1, 5)).toBeNull();
  });
  it('ignore les personnages non dessinés et renvoie null dans le vide', () => {
    expect(trouver(500, 500)).toBeNull();
    expect(trouverSous([], 0, () => null, 0, 0, 30)).toBeNull();
  });
  it('agrandit la zone sensible jusqu’à la taille minimale (plus haute que large)', () => {
    expect(trouver(97, 105)).toBeNull();
    expect(trouver(97, 105, 30)).toBe('petit'); // mini 30 : 10 px de marge de chaque côté
    expect(trouver(105, 95, 30)).toBe('petit'); // hauteur minimale 36 : 13 px de marge
    expect(trouver(105, 86, 30)).toBeNull();
    expect(trouver(125, 105, 30)).toBeNull();
  });
  it('une zone déjà plus grande que le minimum n’est pas rétrécie', () => {
    expect(trouver(5, 5, 4)).toBe('fond');
    expect(trouver(21, 5, 4)).toBeNull();
  });
});

/* ---------- pôle « autres » ---------- */
const def = (poles: [string, string][], agents: [string, string][]): AgentsData => ({
  nom: 'Test',
  poles: poles.map(([id, nom]) => ({ id, nom, couleur: '#3d85c6' })),
  agents: agents.map(([id, pole]) => ({ id, prenom: id, pole, poste: 'Agent', presentation: '', outils: [], skills: [], modele: '', absentParDefaut: false }) as AgentDef),
});
const vue = (d: AgentsData): AgentVue[] => d.agents.map((a) => ({ ...a, statut: 'pause', tache: null, depuis: null, missionsTerminees: 0 }));

describe('pôle « autres » déclaré par l’équipe', () => {
  const d = def(
    [['dev', 'Dev'], ['autres', 'Divers']],
    [['a', 'dev'], ['b', 'autres'], ['c', 'autres'], ['d', 'inconnu'], ['e', 'inconnu']],
  );
  it('plan : une seule salle « autres », avec tous les agents (déclarés et orphelins)', () => {
    const plan = genererPlan(d);
    expect(plan.zones.filter((z) => z.id === 'autres')).toHaveLength(1);
    expect(plan.postes.filter((p) => p.pole === 'autres')).toHaveLength(4);
    expect(new Set(plan.postes.map((p) => p.agentId)).size).toBe(5);
  });
  it('plan : sans pôle « autres » déclaré, les orphelins ont toujours leur salle de repli', () => {
    const plan = genererPlan(def([['dev', 'Dev']], [['a', 'dev'], ['d', 'inconnu'], ['e', 'inconnu']]));
    expect(plan.zones.filter((z) => z.id === 'autres')).toHaveLength(1);
    expect(plan.postes).toHaveLength(3);
  });
  it('liste (V1) : un seul groupe « autres » regroupant déclarés et orphelins', () => {
    const groupes = grouperParPole(d, vue(d));
    expect(groupes.filter((g) => g.id === 'autres')).toHaveLength(1);
    expect(groupes.find((g) => g.id === 'autres')?.agents.map((a) => a.id).sort()).toEqual(['b', 'c', 'd', 'e']);
    expect(groupes.reduce((n, g) => n + g.agents.length, 0)).toBe(5);
  });
  it('liste (V1) : sans pôle « autres » déclaré, le groupe de repli est créé', () => {
    const d2 = def([['dev', 'Dev']], [['a', 'dev'], ['d', 'inconnu']]);
    expect(grouperParPole(d2, vue(d2)).map((g) => g.id)).toEqual(['dev', 'autres']);
  });
});

/* ---------- ids piégés ---------- */
describe('ids piégés (« __proto__ », « constructor ») dans les sprites', () => {
  it('persoDe renvoie le personnage générique, jamais le prototype', () => {
    for (const id of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      expect(persoDe(id)).toBe(persoDe('inconnu-total'));
      expect(typeof persoDe(id).peau).toBe('number');
    }
  });
  it('spritePerso (iso) ne plante pas et dessine comme un inconnu', () => {
    const a = spritePerso('__proto__', '#3d85c6', 'debout', 'so', 0);
    const b = spritePerso('inconnu-total', '#3d85c6', 'debout', 'so', 0);
    expect(a.l).toBe(b.l);
    expect(a.px).toEqual(b.px);
  });
  it('SpriteAgent (V1) ne plante pas avec un id piégé', () => {
    for (const id of ['__proto__', 'constructor']) {
      expect(() => renderToStaticMarkup(createElement(SpriteAgent, { id, statut: 'travail', couleur: '#3d85c6', echelle: 3, frame: 0 }))).not.toThrow();
    }
  });
});
