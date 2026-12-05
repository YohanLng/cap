// Tests de useQG sans DOM : on remplace les hooks de React par un mini moteur (état, refs, effets).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Slot = { v?: unknown; deps?: unknown[]; cleanup?: unknown };
const h = vi.hoisted(() => ({ slots: [] as Slot[], i: 0, effects: [] as (() => void)[], dirty: false }));

vi.mock('react', async (orig) => {
  const R = await orig<typeof import('react')>();
  const slot = () => (h.slots[h.i] ??= {});
  const same = (a?: unknown[], b?: unknown[]) => !!a && !!b && a.length === b.length && a.every((x, k) => Object.is(x, b[k]));
  return {
    ...R,
    useState: (init: unknown) => {
      const s = slot();
      const k = h.i++;
      if (!('v' in s)) s.v = typeof init === 'function' ? (init as () => unknown)() : init;
      return [s.v, (n: unknown) => { h.slots[k].v = typeof n === 'function' ? (n as (p: unknown) => unknown)(h.slots[k].v) : n; h.dirty = true; }];
    },
    useRef: (init: unknown) => {
      const s = slot();
      h.i++;
      return (s.v ??= { current: init });
    },
    useCallback: (fn: unknown, deps: unknown[]) => {
      const s = slot();
      h.i++;
      if (!same(s.deps, deps)) { s.v = fn; s.deps = deps; }
      return s.v;
    },
    useEffect: (fn: () => unknown, deps: unknown[]) => {
      const s = slot();
      h.i++;
      if (!same(s.deps, deps)) {
        s.deps = deps;
        h.effects.push(() => { (s.cleanup as (() => void) | undefined)?.(); s.cleanup = fn(); });
      }
    },
  };
});

import { AGENTS_URL, CACHE_KEY, ETAT_URL, useQG, type QG } from '../src/qg/donnees';

let current: QG;
function render() {
  h.i = 0;
  current = useQG();
  const effets = h.effects.splice(0);
  effets.forEach((e) => e());
}
async function flush() {
  for (let n = 0; n < 6; n++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    if (h.dirty) { h.dirty = false; render(); }
  }
}
const unmount = () => h.slots.forEach((s) => (s.cleanup as (() => void) | undefined)?.());

const AGENTS = { poles: [{ id: 'dev', nom: 'Dev', couleur: '#3d85c6' }], agents: [{ id: 'leo', prenom: 'Léo', pole: 'dev' }] };
const ETAT = { mission: { titre: 'M', debut: null }, agents: { leo: { statut: 'travail' } }, activite: [], mis_a_jour: '2026-12-05T04:00:00Z' };
const reponse = (body: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => (body instanceof Error ? Promise.reject(body) : body) });

let store: Map<string, string>;
let fetchMock: ReturnType<typeof vi.fn>;
const serveur = (agents: unknown = reponse(AGENTS), etat: unknown = reponse(ETAT)) => fetchMock.mockImplementation(async (url: string) => {
  const r = String(url).startsWith(AGENTS_URL) ? agents : etat;
  if (r instanceof Error) throw r;
  return r;
});

beforeEach(() => {
  h.slots.length = 0;
  h.effects.length = 0;
  h.dirty = false;
  store = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

describe('useQG · réseau', () => {
  it('succès : état « ajour », données validées, cache écrit, URLs anti-cache', async () => {
    serveur();
    render();
    expect(current.statut).toBe('chargement');
    await flush();
    expect(current.statut).toBe('ajour');
    expect(current.donnees?.agents.agents[0].id).toBe('leo');
    expect(current.donnees?.etat.mission?.titre).toBe('M');
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.startsWith(AGENTS_URL + '?m='))).toBe(true);
    expect(urls.some((u) => u.startsWith(ETAT_URL + '?m='))).toBe(true);
    const c = JSON.parse(store.get(CACHE_KEY)!);
    expect(c.agents).toEqual(AGENTS);
    expect(c.etat).toEqual(ETAT);
    expect(Number.isNaN(Date.parse(c.recu))).toBe(false);
  });

  it('fetch qui rejette, sans cache : erreur et aucune donnée', async () => {
    serveur(new TypeError('Failed to fetch'), new TypeError('Failed to fetch'));
    render();
    await flush();
    expect(current.statut).toBe('erreur');
    expect(current.donnees).toBeNull();
    expect(store.has(CACHE_KEY)).toBe(false);
  });

  for (const status of [404, 500, 403]) {
    it(`statut ${status}, sans cache : erreur, rien d'écrit en cache`, async () => {
      serveur(reponse({}, status), reponse(ETAT));
      render();
      await flush();
      expect(current.statut).toBe('erreur');
      expect(current.donnees).toBeNull();
      expect(store.has(CACHE_KEY)).toBe(false);
    });
  }

  it('un seul des deux fichiers en échec : erreur, rien d’écrit en cache', async () => {
    serveur(reponse(AGENTS), reponse({}, 404));
    render();
    await flush();
    expect(current.statut).toBe('erreur');
    expect(store.has(CACHE_KEY)).toBe(false);
  });

  it('corps non JSON (page HTML 200) : erreur sans plantage', async () => {
    serveur(reponse(new SyntaxError('Unexpected token <')), reponse(ETAT));
    render();
    await flush();
    expect(current.statut).toBe('erreur');
  });

  it('échec avec cache : la dernière version est conservée, statut « erreur »', async () => {
    store.set(CACHE_KEY, JSON.stringify({ agents: AGENTS, etat: ETAT, recu: '2026-12-05T03:00:00.000Z' }));
    serveur(new TypeError('offline'), new TypeError('offline'));
    render();
    expect(current.donnees?.agents.agents[0].id).toBe('leo'); // lu du cache dès le premier rendu
    await flush();
    expect(current.statut).toBe('erreur');
    expect(current.donnees?.recu).toBe('2026-12-05T03:00:00.000Z');
    expect(current.donnees?.etat.mission?.titre).toBe('M');
    expect(JSON.parse(store.get(CACHE_KEY)!).recu).toBe('2026-12-05T03:00:00.000Z'); // cache intact
  });

  it('succès puis échec : les données du succès restent affichées', async () => {
    serveur();
    render();
    await flush();
    const avant = current.donnees;
    serveur(reponse({}, 500), reponse({}, 500));
    current.actualiser();
    await flush();
    expect(current.statut).toBe('erreur');
    expect(current.donnees).toBe(avant);
  });

  it('retour du réseau : « Actualiser » après une erreur repasse à jour', async () => {
    serveur(new TypeError('offline'), new TypeError('offline'));
    render();
    await flush();
    expect(current.statut).toBe('erreur');
    serveur();
    current.actualiser();
    await flush();
    expect(current.statut).toBe('ajour');
    expect(current.donnees).not.toBeNull();
  });

  it('JSON valide mais vide / null : pas de plantage, données vides', async () => {
    serveur(reponse(null), reponse(null));
    render();
    await flush();
    expect(current.statut).toBe('ajour');
    expect(current.donnees?.agents.agents).toEqual([]);
    expect(current.donnees?.etat.mission).toBeNull();
  });

  it('cache localStorage plein : l’écriture échoue sans casser le chargement', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } });
    serveur();
    render();
    await flush();
    expect(current.statut).toBe('ajour');
  });

  it('réponse ancienne ignorée quand une plus récente est lancée', async () => {
    let finLente!: (v: unknown) => void;
    fetchMock.mockImplementationOnce(() => new Promise((r) => (finLente = r))); // 1er appel agents : bloqué
    fetchMock.mockImplementationOnce(async () => reponse(ETAT)); // 1er appel état
    render();
    await flush();
    serveur(reponse({ ...AGENTS, nom: 'NOUVEAU' }), reponse(ETAT));
    current.actualiser();
    await flush();
    expect(current.donnees?.agents.nom).toBe('NOUVEAU');
    finLente(reponse({ ...AGENTS, nom: 'PERIME' }));
    await flush();
    expect(current.donnees?.agents.nom).toBe('NOUVEAU');
  });

  it('démontage : une réponse tardive ne met plus rien à jour', async () => {
    let fin!: (v: unknown) => void;
    fetchMock.mockImplementation(() => new Promise((r) => (fin = r)));
    render();
    await flush();
    unmount();
    fin(reponse(AGENTS));
    await flush();
    expect(current.statut).toBe('chargement');
    expect(store.has(CACHE_KEY)).toBe(false);
  });

  it('écouteurs visibilité / online posés puis retirés au démontage', async () => {
    serveur();
    render();
    await flush();
    expect(document.addEventListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    expect(window.addEventListener).toHaveBeenCalledWith('online', expect.any(Function));
    unmount();
    expect(document.removeEventListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    expect(window.removeEventListener).toHaveBeenCalledWith('online', expect.any(Function));
  });
});
