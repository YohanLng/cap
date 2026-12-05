import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AGENTS_URL,
  CACHE_KEY,
  ETAT_URL,
  compter,
  dureeDepuis,
  fusionner,
  grouperParPole,
  libelleAgent,
  lireCache,
  normaliserAgents,
  normaliserEtat,
  urlAntiCache,
} from '../src/qg/donnees';
import { heureOuDate, heureParis } from '../src/qg/temps';

const AGENTS = {
  nom: 'Hayon',
  poles: [
    { id: 'dev', nom: 'Développement', couleur: '#3d85c6' },
    { id: 'design', nom: 'Design', couleur: '#b565a7' },
  ],
  agents: [
    { id: 'leo', prenom: 'Léo', pole: 'dev', poste: 'Développeur interface', presentation: 'p', outils: ['Terminal'], skills: ['stack-web'], modele: 'sonnet', absent_par_defaut: false },
    { id: 'jade', prenom: 'Jade', pole: 'design', poste: 'Designer', presentation: '', outils: [], skills: [], modele: 'sonnet', absent_par_defaut: false },
    { id: 'zoe', prenom: 'Zoé', pole: 'dev', poste: 'Invitée', presentation: '', outils: [], skills: [], modele: 'sonnet', absent_par_defaut: true },
    { id: 'x', prenom: 'X', pole: 'inconnu', poste: '', presentation: '', outils: [], skills: [], modele: '', absent_par_defaut: false },
  ],
};
const ETAT = {
  version: 1,
  mission: { titre: 'Bureau V1', debut: '2026-12-05T03:35:49+00:00' },
  agents: { leo: { statut: 'travail', tache: 'Onglet QG', depuis: '2026-12-05T03:37:11+00:00', missions_terminees: 2 } },
  activite: [
    { quand: '2026-12-05T03:00:00+00:00', agent: 'jade', texte: 'ancien' },
    { quand: '2026-12-05T04:00:00+00:00', agent: 'leo', texte: 'récent' },
  ],
  mis_a_jour: '2026-12-05T04:01:00+00:00',
};

describe('QG · normalisation', () => {
  it('tolère n’importe quelle entrée sans lever d’erreur', () => {
    for (const v of [null, undefined, 42, 'x', [], {}, { poles: 3, agents: 'a' }, { agents: [null, 1, {}, { id: 5 }] }]) {
      expect(() => normaliserAgents(v)).not.toThrow();
      expect(() => normaliserEtat(v)).not.toThrow();
    }
    expect(normaliserAgents(null).agents).toEqual([]);
    expect(normaliserEtat(null)).toEqual({ mission: null, agents: {}, activite: [], misAJour: null });
  });
  it('corrige les champs invalides', () => {
    const a = normaliserAgents({ poles: [{ id: 'p', couleur: 'rouge' }], agents: [{ id: 'a', outils: ['ok', 3, ''], absent_par_defaut: 'oui' }, { id: 'a' }] });
    expect(a.poles[0]).toEqual({ id: 'p', nom: 'p', couleur: '#6c757d' });
    expect(a.agents).toHaveLength(1);
    expect(a.agents[0]).toMatchObject({ prenom: 'a', outils: ['ok'], absentParDefaut: false });
    const e = normaliserEtat({ agents: { a: { statut: 'dort', depuis: 'hier', missions_terminees: -3 }, b: 'x' }, activite: [{ quand: 'zzz', agent: 'a', texte: 't' }, { quand: '2026-12-05T04:00:00Z', agent: 'a', texte: ' ' }] });
    expect(e.agents.a).toEqual({ statut: 'pause', tache: null, depuis: null, missionsTerminees: 0 });
    expect(e.agents.b).toBeUndefined();
    expect(e.activite).toEqual([]);
  });
  it('trie l’activité du plus récent au plus ancien', () => {
    expect(normaliserEtat(ETAT).activite.map((x) => x.texte)).toEqual(['récent', 'ancien']);
  });
});

describe('QG · fusion', () => {
  const def = normaliserAgents(AGENTS);
  const vue = fusionner(def, normaliserEtat(ETAT));
  it('applique l’état, sinon pause, sinon absent par défaut', () => {
    const par = Object.fromEntries(vue.map((a) => [a.id, a]));
    expect(par.leo).toMatchObject({ statut: 'travail', tache: 'Onglet QG', missionsTerminees: 2 });
    expect(par.jade.statut).toBe('pause');
    expect(par.zoe.statut).toBe('absent');
  });
  it('regroupe par pôle, avec « Autres » pour un pôle inconnu', () => {
    const g = grouperParPole(def, vue);
    expect(g.map((p) => p.id)).toEqual(['dev', 'design', 'autres']);
    expect(g[0].agents.map((a) => a.id)).toEqual(['leo', 'zoe']);
  });
  it('compte les états (accord et attente ensemble)', () => {
    const etat = normaliserEtat({ agents: { leo: { statut: 'accord' }, jade: { statut: 'attente' }, x: { statut: 'travail' } } });
    expect(compter(fusionner(def, etat))).toEqual({ travail: 1, pause: 0, accord: 2 });
  });
  it('compose le libellé accessible', () => {
    expect(libelleAgent(vue[0])).toBe('Léo, Développeur interface, au travail : Onglet QG');
    expect(libelleAgent(vue[1])).toBe('Jade, Designer, en pause');
    expect(libelleAgent(vue[2])).toBe('Zoé, Invitée, absent');
  });
});

describe('QG · temps et URL', () => {
  it('formate les durées', () => {
    const t = Date.parse('2026-12-05T12:00:00Z');
    expect(dureeDepuis('2026-12-05T11:59:50Z', t)).toBe('à l’instant');
    expect(dureeDepuis('2026-12-05T11:55:00Z', t)).toBe('depuis 5 min');
    expect(dureeDepuis('2026-12-05T09:55:00Z', t)).toBe('depuis 2 h 05');
    expect(dureeDepuis('2026-12-02T12:00:00Z', t)).toBe('depuis 3 j');
    expect(dureeDepuis(null, t)).toBe('');
  });
  it('arrondit le paramètre anti-cache à la minute', () => {
    const t = Date.parse('2026-12-05T12:00:10Z');
    expect(urlAntiCache(AGENTS_URL, t)).toBe(urlAntiCache(AGENTS_URL, t + 40_000));
    expect(urlAntiCache(AGENTS_URL, t)).not.toBe(urlAntiCache(AGENTS_URL, t + 60_000));
    expect(urlAntiCache(ETAT_URL + '?a=1', t)).toContain('?a=1&m=');
  });
  it('affiche l’heure de Paris', () => {
    expect(heureParis('2026-12-05T12:05:00Z')).toBe('13:05');
    expect(heureParis('2026-07-05T12:05:00Z')).toBe('14:05');
    const now = Date.parse('2026-12-05T12:00:00Z');
    expect(heureOuDate('2026-12-05T08:00:00Z', now)).toBe('09:00');
    expect(heureOuDate('2026-12-03T08:00:00Z', now)).toMatch(/^3 déc\.?, 09:00$/);
  });
});

describe('QG · cache local', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  });
  it('relit un cache valide et ignore un cache cassé', () => {
    expect(lireCache()).toBeNull();
    localStorage.setItem(CACHE_KEY, '{pas du json');
    expect(lireCache()).toBeNull();
    localStorage.setItem(CACHE_KEY, JSON.stringify({ agents: AGENTS, etat: ETAT, recu: '2026-12-05T04:02:00.000Z' }));
    const c = lireCache();
    expect(c?.agents.agents).toHaveLength(4);
    expect(c?.agents.agents[2].absentParDefaut).toBe(true);
    expect(c?.etat.mission?.titre).toBe('Bureau V1');
  });
});
