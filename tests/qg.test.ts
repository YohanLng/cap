import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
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
import { nbFrames, SpriteAgent, SpriteBulle, SpritePoste, type StatutAgent } from '../src/qg/sprites';
import { PERSOS } from '../src/qg/sprites/donnees';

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

const STATUTS_TOUS: StatutAgent[] = ['travail', 'pause', 'attente', 'accord', 'absent'];
const ago = (id: string, statut: unknown, extra: object = {}) => ({ [id]: { statut, ...extra } });

describe('QG · JSON invalides ou partiels', () => {
  const GARBAGE: unknown[] = [null, undefined, true, 0, NaN, '', 'texte', [], [1, 'a', null], {}, { agents: null }, { agents: { a: 1 } }, { poles: [null, 3, 'x', [], { id: null }, { id: '' }] }, { mission: 'm', agents: [], activite: {} }, { mission: [], agents: 'x', activite: 'y' }];
  it('ne plante jamais, quelle que soit la forme (normalisation, fusion, groupes, compteurs)', () => {
    for (const v of GARBAGE) {
      const d = normaliserAgents(v);
      const e = normaliserEtat(v);
      expect(Array.isArray(d.agents) && Array.isArray(d.poles)).toBe(true);
      expect(e.activite).toBeInstanceOf(Array);
      expect(() => compter(fusionner(d, e))).not.toThrow();
      expect(() => grouperParPole(d, fusionner(d, e))).not.toThrow();
    }
    expect(normaliserAgents(undefined)).toEqual({ nom: 'Hayon Corporate', poles: [], agents: [] });
  });
  it('mauvais types sur chaque champ d’agent', () => {
    const a = normaliserAgents({ nom: 5, agents: [{ id: 'a', prenom: 3, pole: null, poste: [], presentation: {}, outils: 'x', skills: [1, null, 'ok'], modele: 9, absent_par_defaut: 1 }] });
    expect(a.nom).toBe('Hayon Corporate');
    expect(a.agents[0]).toEqual({ id: 'a', prenom: 'a', pole: 'autres', poste: '', presentation: '', outils: [], skills: ['ok'], modele: '', absentParDefaut: false });
  });
  it('couleurs de pôle : seules #rgb et #rrggbb sont acceptées', () => {
    const c = (couleur: unknown) => normaliserAgents({ poles: [{ id: 'p', couleur }] }).poles[0].couleur;
    expect(c('#abc')).toBe('#abc');
    expect(c('#AABBCC')).toBe('#AABBCC');
    for (const bad of ['#abcd', '#12345', 'red', 'url(x)', '#ggg', 12, null]) expect(c(bad)).toBe('#6c757d');
  });
  it('doublons d’id ignorés (pôles et agents), le premier gagne', () => {
    const d = normaliserAgents({ poles: [{ id: 'p', nom: 'A' }, { id: 'p', nom: 'B' }], agents: [{ id: 'a', prenom: 'Un' }, { id: 'a', prenom: 'Deux' }] });
    expect(d.poles.map((p) => p.nom)).toEqual(['A']);
    expect(d.agents.map((x) => x.prenom)).toEqual(['Un']);
  });
  it('statut inconnu, absent ou de mauvais type : « pause »', () => {
    const e = normaliserEtat({ agents: { ...ago('a', 'dort'), ...ago('b', 3), ...ago('c', null), d: {}, e: null, f: [] , ...ago('g', 'TRAVAIL') } });
    expect(Object.keys(e.agents).sort()).toEqual(['a', 'b', 'c', 'd', 'g']);
    for (const k of ['a', 'b', 'c', 'd', 'g']) expect(e.agents[k].statut).toBe('pause');
  });
  it('accepte les 5 statuts valides', () => {
    for (const s of STATUTS_TOUS) expect(normaliserEtat({ agents: ago('a', s) }).agents.a.statut).toBe(s);
  });
  it('missions_terminees : entier ≥ 0, sinon 0', () => {
    const n = (v: unknown) => normaliserEtat({ agents: ago('a', 'pause', { missions_terminees: v }) }).agents.a.missionsTerminees;
    expect(n(3.9)).toBe(3);
    expect(n(-1)).toBe(0);
    expect(n('4')).toBe(0);
    expect(n(NaN)).toBe(0);
    expect(n(Infinity)).toBe(0);
    expect(n(undefined)).toBe(0);
  });
  it('tache vide ou blanche, depuis invalide : null', () => {
    const e = normaliserEtat({ agents: ago('a', 'travail', { tache: '   ', depuis: 'pas une date' }), }).agents.a;
    expect(e.tache).toBeNull();
    expect(e.depuis).toBeNull();
  });
  it('mission : titre requis et non blanc, debut optionnel', () => {
    expect(normaliserEtat({ mission: { titre: 'T' } }).mission).toEqual({ titre: 'T', debut: null });
    expect(normaliserEtat({ mission: { titre: 'T', debut: 'zzz' } }).mission).toEqual({ titre: 'T', debut: null });
    for (const m of [{ titre: '' }, { titre: '  ' }, { titre: 3 }, {}, null, 'x', []]) expect(normaliserEtat({ mission: m }).mission).toBeNull();
  });
  it('activité : entrées incomplètes écartées (sans agent, sans texte, date invalide)', () => {
    const ok = { quand: '2026-12-05T04:00:00Z', agent: 'a', texte: 't' };
    const e = normaliserEtat({ activite: [ok, { ...ok, agent: 3 }, { ...ok, agent: undefined }, { ...ok, texte: null }, { ...ok, quand: 12 }, null, 'x'] });
    expect(e.activite).toHaveLength(1);
  });
  it('mis_a_jour invalide : null', () => {
    expect(normaliserEtat({ mis_a_jour: 'hier' }).misAJour).toBeNull();
    expect(normaliserEtat({ mis_a_jour: 5 }).misAJour).toBeNull();
    expect(normaliserEtat(ETAT).misAJour).toBe('2026-12-05T04:01:00+00:00');
  });
  it('un id « __proto__ » dans l’état ne pollue rien', () => {
    const e = normaliserEtat(JSON.parse('{"agents":{"__proto__":{"statut":"travail"},"constructor":{"statut":"travail"}}}'));
    expect(({} as Record<string, unknown>).statut).toBeUndefined();
    expect(() => fusionner(normaliserAgents({ agents: [{ id: 'constructor' }, { id: 'toString' }, { id: 'a' }] }), e)).not.toThrow();
    const vue = fusionner(normaliserAgents({ agents: [{ id: 'toString' }, { id: 'hasOwnProperty' }] }), e);
    expect(vue.map((a) => a.statut)).toEqual(['pause', 'pause']);
  });
});

describe('QG · agent dans l’état mais absent de l’équipe', () => {
  const def = normaliserAgents(AGENTS);
  it('est ignoré (ni affiché ni compté), sans erreur', () => {
    const etat = normaliserEtat({ agents: { fantome: { statut: 'travail', tache: 'x' }, leo: { statut: 'travail' } } });
    const vue = fusionner(def, etat);
    expect(vue.map((a) => a.id)).toEqual(['leo', 'jade', 'zoe', 'x']);
    expect(compter(vue).travail).toBe(1);
    expect(grouperParPole(def, vue).flatMap((p) => p.agents).some((a) => a.id === 'fantome')).toBe(false);
  });
  it('une activité d’un agent inconnu reste lisible dans l’état', () => {
    expect(normaliserEtat({ activite: [{ quand: '2026-12-05T04:00:00Z', agent: 'fantome', texte: 't' }] }).activite[0].agent).toBe('fantome');
  });
});

describe('QG · absent_par_defaut et fusion', () => {
  it('absent par défaut sans état ; l’état explicite l’emporte', () => {
    const def = normaliserAgents(AGENTS);
    expect(fusionner(def, normaliserEtat({})).find((a) => a.id === 'zoe')!.statut).toBe('absent');
    expect(fusionner(def, normaliserEtat({ agents: ago('zoe', 'travail', { tache: 'T' }) })).find((a) => a.id === 'zoe')).toMatchObject({ statut: 'travail', tache: 'T' });
  });
  it('un état au statut invalide sur un absent par défaut le réveille en pause (état présent)', () => {
    const def = normaliserAgents(AGENTS);
    expect(fusionner(def, normaliserEtat({ agents: ago('zoe', 'bizarre') })).find((a) => a.id === 'zoe')!.statut).toBe('pause');
  });
  it('un agent absent n’est compté nulle part', () => {
    const def = normaliserAgents({ agents: [{ id: 'a', absent_par_defaut: true }, { id: 'b' }] });
    expect(compter(fusionner(def, normaliserEtat({})))).toEqual({ travail: 0, pause: 1, accord: 0 });
  });
  it('la fusion ne modifie pas ses entrées', () => {
    const def = normaliserAgents(AGENTS);
    const etat = normaliserEtat(ETAT);
    const a = JSON.stringify([def, etat]);
    fusionner(def, etat);
    expect(JSON.stringify([def, etat])).toBe(a);
  });
  it('libellé : un agent absent n’affiche pas sa tâche ; poste vide = « agent »', () => {
    const def = normaliserAgents({ agents: [{ id: 'a', prenom: 'A' }] });
    const [a] = fusionner(def, normaliserEtat({ agents: ago('a', 'absent', { tache: 'secret' }) }));
    expect(libelleAgent(a)).toBe('A, agent, absent');
  });
});

describe('QG · compteurs', () => {
  const def = normaliserAgents({ agents: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => ({ id })) });
  it('travail / pause / (accord + attente), absents exclus', () => {
    const etat = normaliserEtat({ agents: { ...ago('a', 'travail'), ...ago('b', 'travail'), ...ago('c', 'pause'), ...ago('d', 'accord'), ...ago('e', 'attente'), ...ago('f', 'absent') } });
    // g : absent de l'état, non absent par défaut : pause
    expect(compter(fusionner(def, etat))).toEqual({ travail: 2, pause: 2, accord: 2 });
  });
  it('liste vide : tout à zéro', () => {
    expect(compter([])).toEqual({ travail: 0, pause: 0, accord: 0 });
  });
  it('somme + absents = total', () => {
    const etat = normaliserEtat({ agents: { ...ago('a', 'absent'), ...ago('b', 'absent'), ...ago('c', 'accord') } });
    const vue = fusionner(def, etat);
    const c = compter(vue);
    expect(c.travail + c.pause + c.accord + vue.filter((x) => x.statut === 'absent').length).toBe(vue.length);
  });
});

describe('QG · durées et URL (limites)', () => {
  const t = Date.parse('2026-12-05T12:00:00Z');
  it('frontières de dureeDepuis', () => {
    expect(dureeDepuis('2026-12-05T11:59:00Z', t)).toBe('depuis 1 min');
    expect(dureeDepuis('2026-12-05T11:00:00Z', t)).toBe('depuis 1 h');
    expect(dureeDepuis('2026-12-04T12:00:00Z', t)).toBe('depuis 1 j');
    expect(dureeDepuis('2026-12-05T11:01:00Z', t)).toBe('depuis 59 min');
  });
  it('date future : « à l’instant » ; date invalide : pas de NaN', () => {
    expect(dureeDepuis('2026-12-06T12:00:00Z', t)).toBe('à l’instant');
    expect(dureeDepuis('n’importe quoi', t)).toBe('');
  });
  it('anti-cache : ?m=<minute> exact, préserve l’URL d’origine, & si déjà un ?', () => {
    const now = Date.parse('2026-12-05T12:00:10Z');
    const m = Math.floor(now / 60_000);
    expect(urlAntiCache(AGENTS_URL, now)).toBe(`${AGENTS_URL}?m=${m}`);
    expect(urlAntiCache('https://x/y.json?a=1', now)).toBe(`https://x/y.json?a=1&m=${m}`);
  });
  it('URLs publiques attendues (branche etat de YohanLng/cap)', () => {
    expect(AGENTS_URL).toBe('https://raw.githubusercontent.com/YohanLng/cap/etat/agents.json');
    expect(ETAT_URL).toBe('https://raw.githubusercontent.com/YohanLng/cap/etat/etat.json');
  });
});

describe('QG · cache local (suite)', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  });
  it('contenus corrompus ou de forme inattendue : null, sans erreur', () => {
    for (const raw of ['', 'null', '[]', '42', '"x"', '{}', '{"recu":"pas une date"}', '{"recu":12}', '{pas du json', '{"agents":1,"etat":2}']) {
      store.set(CACHE_KEY, raw);
      expect(() => lireCache()).not.toThrow();
      expect(lireCache()).toBeNull();
    }
  });
  it('cache avec date valide mais données bancales : renvoie des données vides', () => {
    store.set(CACHE_KEY, JSON.stringify({ agents: 'x', etat: [], recu: '2026-12-05T04:02:00.000Z' }));
    const c = lireCache();
    expect(c?.agents.agents).toEqual([]);
    expect(c?.etat.mission).toBeNull();
    expect(c?.recu).toBe('2026-12-05T04:02:00.000Z');
  });
  it('relecture revalidée : un cache contenant un statut inconnu est corrigé', () => {
    store.set(CACHE_KEY, JSON.stringify({ agents: AGENTS, etat: { agents: ago('leo', 'zzz') }, recu: '2026-12-05T04:02:00.000Z' }));
    expect(lireCache()!.etat.agents.leo.statut).toBe('pause');
  });
  it('localStorage qui lève (accès interdit) : null', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('QuotaExceeded'); } });
    expect(lireCache()).toBeNull();
  });
  it('clé de cache versionnée', () => {
    expect(CACHE_KEY).toBe('cap.qg.cache.v1');
  });
});

describe('QG · sprites (nbFrames et rendu)', () => {
  const IDS = ['yohan', 'margaux', 'ines', 'hugo', 'leo', 'sacha', 'nora', 'max', 'oscar', 'jade', 'lou', 'basile', 'ada', 'elliot', 'zoe', 'camille', 'theo', 'archie', 'atlas', 'forge', 'iris', 'lumi', 'kael', 'mila', 'scout', 'paulette'];
  const rendre = (id: string, statut: StatutAgent, frame = 0, couleur = '#3d85c6') => renderToStaticMarkup(createElement(SpriteAgent, { id, couleur, statut, frame }));
  it('nbFrames : entier ≥ 1 pour chaque statut (4/4/4/2/1)', () => {
    expect(STATUTS_TOUS.map(nbFrames)).toEqual([4, 4, 4, 2, 1]);
    expect(nbFrames('inconnu' as StatutAgent)).toBe(1);
  });
  it('les 26 ids sont tous définis dans PERSOS', () => {
    expect(IDS).toHaveLength(26);
    for (const id of IDS) expect(PERSOS[id], id).toBeDefined();
  });
  it('rendu SVG sans erreur pour les 26 ids × 5 statuts × toutes les images', () => {
    for (const id of IDS)
      for (const s of STATUTS_TOUS)
        for (let f = 0; f < nbFrames(s); f++) {
          const h = rendre(id, s, f);
          expect(h, `${id}/${s}/${f}`).toContain('<svg');
          expect(h).toContain('<rect');
        }
  });
  it('id inconnu ou vide : sprite générique, sans erreur', () => {
    for (const id of ['inconnu', '', '__proto__', 'constructor']) for (const s of STATUTS_TOUS) expect(rendre(id, s)).toContain('<svg');
  });
  it('frame hors bornes, négatif, décimal, NaN : sans erreur', () => {
    for (const f of [-1, -7, 1.9, 999, 1e9, NaN, Infinity]) expect(() => rendre('leo', 'travail', f)).not.toThrow();
    expect(rendre('leo', 'travail', 4)).toBe(rendre('leo', 'travail', 0));
  });
  it('couleur de pôle invalide : sans erreur', () => {
    for (const c of ['', 'rouge', '#zzz', 'rgb(0,0,0)']) expect(() => rendre('leo', 'pause', 0, c)).not.toThrow();
  });
  it('les images d’animation diffèrent (travail/pause/attente/accord) ; absent ≠ attente', () => {
    for (const s of ['travail', 'pause', 'accord'] as StatutAgent[]) expect(rendre('leo', s, 0), s).not.toBe(rendre('leo', s, 1));
    expect(rendre('leo', 'attente', 0)).not.toBe(rendre('leo', 'attente', 3)); // clignement à l'image 3
    expect(rendre('leo', 'absent')).not.toBe(rendre('leo', 'attente'));
  });
  it('rendu déterministe', () => {
    expect(rendre('nora', 'accord', 1)).toBe(rendre('nora', 'accord', 1));
  });
  it('poste et bulle : rendu pour chaque statut et chaque image', () => {
    expect(renderToStaticMarkup(createElement(SpritePoste, { allume: true, echelle: 3 }))).toContain('<svg');
    expect(renderToStaticMarkup(createElement(SpritePoste, { allume: false, echelle: 3 }))).toContain('<svg');
    for (const s of STATUTS_TOUS) for (let f = 0; f < 4; f++) expect(() => renderToStaticMarkup(createElement(SpriteBulle, { statut: s, echelle: 3, frame: f }))).not.toThrow();
  });
});

describe('ids piégés dans etat.json', () => {
  it('« __proto__ » reste une clé ordinaire', () => {
    const e = normaliserEtat(JSON.parse('{"agents":{"__proto__":{"statut":"travail"}}}'));
    expect(Object.getPrototypeOf(e.agents)).toBeNull();
    expect(Object.hasOwn(e.agents, '__proto__')).toBe(true);
    expect(e.agents['__proto__']?.statut).toBe('travail');
  });
});
