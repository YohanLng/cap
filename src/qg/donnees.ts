/**
 * Données du QG : validation, fusion et chargement des deux JSON publics
 * (branche `etat` du dépôt public YohanLng/cap). Aucune fonction ne lève d'erreur sur des données bancales.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { StatutAgent } from './sprites';

export const AGENTS_URL = 'https://raw.githubusercontent.com/YohanLng/cap/etat/agents.json';
export const ETAT_URL = 'https://raw.githubusercontent.com/YohanLng/cap/etat/etat.json';
export const CACHE_KEY = 'cap.qg.cache.v1';
export const REFRESH_MS = 60_000;

export interface Pole {
  id: string;
  nom: string;
  couleur: string;
}
export interface AgentDef {
  id: string;
  prenom: string;
  pole: string;
  poste: string;
  presentation: string;
  outils: string[];
  skills: string[];
  modele: string;
  absentParDefaut: boolean;
}
export interface AgentsData {
  nom: string;
  poles: Pole[];
  agents: AgentDef[];
}
export interface EtatAgent {
  statut: StatutAgent;
  tache: string | null;
  depuis: string | null;
  missionsTerminees: number;
}
export interface Activite {
  quand: string;
  agent: string;
  texte: string;
}
export interface EtatData {
  mission: { titre: string; debut: string | null } | null;
  agents: Record<string, EtatAgent>;
  activite: Activite[];
  misAJour: string | null;
}
/** Agent prêt à afficher (définition + état effectif). */
export interface AgentVue extends AgentDef {
  statut: StatutAgent;
  tache: string | null;
  depuis: string | null;
  missionsTerminees: number;
}
export interface PoleVue extends Pole {
  agents: AgentVue[];
}
export interface Compteurs {
  travail: number;
  pause: number;
  accord: number;
}

export const STATUTS: StatutAgent[] = ['travail', 'pause', 'attente', 'accord', 'absent'];
export const LIBELLE_STATUT: Record<StatutAgent, string> = {
  travail: 'au travail',
  pause: 'en pause',
  attente: 'en attente',
  accord: 'attend ton accord',
  absent: 'absent',
};

const POLE_INCONNU: Pole = { id: 'autres', nom: 'Autres', couleur: '#6c757d' };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, def = ''): string => (typeof v === 'string' ? v : def);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '') : []);
const isoOrNull = (v: unknown): string | null => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
const COULEUR = /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/;

export function normaliserAgents(raw: unknown): AgentsData {
  const o = isObj(raw) ? raw : {};
  const poles: Pole[] = [];
  for (const p of Array.isArray(o.poles) ? o.poles : []) {
    if (!isObj(p) || typeof p.id !== 'string' || !p.id) continue;
    if (poles.some((x) => x.id === p.id)) continue;
    poles.push({ id: p.id, nom: str(p.nom, p.id), couleur: typeof p.couleur === 'string' && COULEUR.test(p.couleur) ? p.couleur : POLE_INCONNU.couleur });
  }
  const agents: AgentDef[] = [];
  for (const a of Array.isArray(o.agents) ? o.agents : []) {
    if (!isObj(a) || typeof a.id !== 'string' || !a.id) continue;
    if (agents.some((x) => x.id === a.id)) continue;
    agents.push({
      id: a.id,
      prenom: str(a.prenom, a.id),
      pole: str(a.pole, POLE_INCONNU.id),
      poste: str(a.poste),
      presentation: str(a.presentation),
      outils: strList(a.outils),
      skills: strList(a.skills),
      modele: str(a.modele),
      absentParDefaut: a.absent_par_defaut === true,
    });
  }
  return { nom: str(o.nom, 'Hayon Corporate'), poles, agents };
}

export function normaliserEtat(raw: unknown): EtatData {
  const o = isObj(raw) ? raw : {};
  const m = isObj(o.mission) ? o.mission : null;
  const titre = m ? strOrNull(m.titre) : null;
  // Objet sans prototype : un id « __proto__ » ou « constructor » reste une simple clé.
  const agents: Record<string, EtatAgent> = Object.create(null);
  if (isObj(o.agents)) {
    for (const [id, v] of Object.entries(o.agents)) {
      if (!isObj(v)) continue;
      const statut = STATUTS.includes(v.statut as StatutAgent) ? (v.statut as StatutAgent) : 'pause';
      const n = typeof v.missions_terminees === 'number' && Number.isFinite(v.missions_terminees) ? Math.max(0, Math.floor(v.missions_terminees)) : 0;
      agents[id] = { statut, tache: strOrNull(v.tache), depuis: isoOrNull(v.depuis), missionsTerminees: n };
    }
  }
  const activite: Activite[] = [];
  for (const e of Array.isArray(o.activite) ? o.activite : []) {
    if (!isObj(e)) continue;
    const quand = isoOrNull(e.quand);
    const texte = strOrNull(e.texte);
    if (!quand || !texte || typeof e.agent !== 'string') continue;
    activite.push({ quand, agent: e.agent, texte });
  }
  activite.sort((a, b) => Date.parse(b.quand) - Date.parse(a.quand));
  return { mission: titre ? { titre, debut: isoOrNull(m!.debut) } : null, agents, activite, misAJour: isoOrNull(o.mis_a_jour) };
}

/** Un agent absent de l'état est « en pause », ou « absent » s'il l'est par défaut. */
export function fusionner(def: AgentsData, etat: EtatData): AgentVue[] {
  return def.agents.map((a) => {
    // hasOwn : un id comme « toString » ne doit pas retrouver une propriété héritée d'Object.
    const e = Object.hasOwn(etat.agents, a.id) ? etat.agents[a.id] : undefined;
    return {
      ...a,
      statut: e ? e.statut : a.absentParDefaut ? 'absent' : 'pause',
      tache: e?.tache ?? null,
      depuis: e?.depuis ?? null,
      missionsTerminees: e?.missionsTerminees ?? 0,
    };
  });
}

/** Regroupe par pôle, dans l'ordre d'`agents.json` ; les agents d'un pôle inconnu vont dans « Autres ». */
export function grouperParPole(def: AgentsData, agents: AgentVue[]): PoleVue[] {
  const ids = new Set(def.poles.map((p) => p.id));
  const res: PoleVue[] = def.poles.map((p) => ({ ...p, agents: agents.filter((a) => a.pole === p.id) }));
  const autres = agents.filter((a) => !ids.has(a.pole));
  if (autres.length) {
    // Un vrai pôle « autres » existe déjà : on y range les orphelins au lieu d'ajouter un second groupe de même id.
    const existant = res.find((p) => p.id === POLE_INCONNU.id);
    if (existant) existant.agents = [...existant.agents, ...autres];
    else res.push({ ...POLE_INCONNU, agents: autres });
  }
  return res.filter((p) => p.agents.length > 0);
}

export function compter(agents: AgentVue[]): Compteurs {
  const c: Compteurs = { travail: 0, pause: 0, accord: 0 };
  for (const a of agents) {
    if (a.statut === 'travail') c.travail++;
    else if (a.statut === 'pause') c.pause++;
    else if (a.statut === 'accord' || a.statut === 'attente') c.accord++;
  }
  return c;
}

export function libelleAgent(a: AgentVue): string {
  const base = `${a.prenom}, ${a.poste || 'agent'}, ${LIBELLE_STATUT[a.statut]}`;
  return a.tache && a.statut !== 'absent' ? `${base} : ${a.tache}` : base;
}

/** « depuis 3 min », « depuis 2 h 05 », « depuis 4 j ». */
export function dureeDepuis(depuis: string | null, now: number = Date.now()): string {
  if (!depuis || Number.isNaN(Date.parse(depuis))) return '';
  const min = Math.max(0, Math.floor((now - Date.parse(depuis)) / 60_000));
  if (min < 1) return 'à l’instant';
  if (min < 60) return `depuis ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `depuis ${h} h${min % 60 ? ` ${String(min % 60).padStart(2, '0')}` : ''}`;
  return `depuis ${Math.floor(h / 24)} j`;
}

/** Ajoute `?m=<minute>` : contourne le cache du CDN sans le solliciter à chaque seconde. */
export function urlAntiCache(url: string, now: number = Date.now()): string {
  return `${url}${url.includes('?') ? '&' : '?'}m=${Math.floor(now / 60_000)}`;
}

/* ------------------------------------------------------------------ cache local */

export interface Instantane {
  agents: AgentsData;
  etat: EtatData;
  /** Date de réception (ISO). */
  recu: string;
}

export function lireCache(): Instantane | null {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    if (!isObj(raw) || !isoOrNull(raw.recu)) return null;
    return { agents: normaliserAgents(raw.agents), etat: normaliserEtat(raw.etat), recu: raw.recu as string };
  } catch {
    return null;
  }
}

/** On stocke les JSON bruts : la relecture repasse par la validation. */
function ecrireCache(brutAgents: unknown, brutEtat: unknown, recu: string): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ agents: brutAgents, etat: brutEtat, recu }));
  } catch {
    /* stockage plein ou interdit : sans conséquence */
  }
}

/* ------------------------------------------------------------------ hook */

export type Chargement = 'chargement' | 'ajour' | 'erreur';

async function chargerJson(url: string): Promise<unknown> {
  const r = await fetch(urlAntiCache(url), { cache: 'no-cache' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export interface QG {
  statut: Chargement;
  /** Dernières données connues (cache ou réseau), null tant qu'il n'y en a aucune. */
  donnees: Instantane | null;
  actualiser: () => void;
}

export function useQG(): QG {
  const [donnees, setDonnees] = useState<Instantane | null>(() => lireCache());
  const [statut, setStatut] = useState<Chargement>('chargement');
  const enCours = useRef(0);

  const actualiser = useCallback(() => {
    const n = ++enCours.current;
    setStatut('chargement'); // retour visible (icône qui tourne) à chaque actualisation
    Promise.all([chargerJson(AGENTS_URL), chargerJson(ETAT_URL)])
      .then(([a, e]) => {
        if (n !== enCours.current) return;
        const recu = new Date().toISOString();
        ecrireCache(a, e, recu);
        setDonnees({ agents: normaliserAgents(a), etat: normaliserEtat(e), recu });
        setStatut('ajour');
      })
      .catch(() => {
        if (n === enCours.current) setStatut('erreur');
      });
  }, []);

  useEffect(() => {
    actualiser();
    const visible = () => document.visibilityState === 'visible';
    const id = setInterval(() => visible() && actualiser(), REFRESH_MS);
    const onVis = () => visible() && actualiser();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', onVis);
    return () => {
      enCours.current++;
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('online', onVis);
    };
  }, [actualiser]);

  return { statut, donnees, actualiser };
}
