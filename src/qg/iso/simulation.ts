/**
 * Bureau V2 — simulation de la vie du bureau (logique pure, déterministe pour une graine donnée).
 *
 * `creerSimulation(plan, agents, graine?)` renvoie `{ maj, avancer, etats, temps }` :
 *  - `maj(agents)` : à appeler quand les données réelles changent (toutes les minutes environ) ;
 *  - `avancer(dt)` : à appeler à chaque image (dt en secondes ; découpé en pas de 0,25 s ; `avancer(0)` place tout le monde sans animation) ;
 *  - `etats()` : un `EtatSim` par agent, dans l'ordre de la liste fournie (les absents ont `activite: 'absent'` et `visible: false`).
 *
 * Chaque agent suit une file d'étapes (aller, poste, rester, visite, réunion). Quand la file est vide, le « planificateur »
 * en choisit une nouvelle selon le statut réel. Les cases d'arrêt (sièges, places, cases devant un collègue) sont réservées.
 */
import type { AgentVue } from '../donnees';
import type { Activite, Direction, EtatVisuel, Lieu, Plan, Pose, TypeLieu, TypeObjet } from './contrat';
import { trouverChemin, type Pt } from './chemins';
import { VECTEUR, directionDepuis, estDirecteur, indexCase, peutPasser } from './plan';

/** `EtatVisuel` + `visible` : faux pour un absent ou un agent entré dans une cabine (ne pas le dessiner). */
export interface EtatSim extends EtatVisuel {
  visible: boolean;
}

export interface Simulation {
  maj(agents: AgentVue[]): void;
  avancer(dtSecondes: number): void;
  etats(): EtatSim[];
  /** Temps simulé écoulé, en secondes. */
  readonly temps: number;
}

type Bulle = EtatVisuel['bulle'];
type Statut = AgentVue['statut'];

const VITESSE = 1.5; // cases par seconde
const PAS_MAX = 0.25;
const DT_MAX = 600; // un seul appel d'avancer ne simule jamais plus de 10 min

type Etape =
  | { k: 'aller'; cible: Pt }
  | { k: 'poste'; duree: number }
  | { k: 'rester'; duree: number; pose: Pose; activite: Activite; bulle: Bulle; dir: Direction; cabine?: { dans: Pt; retour: Pt } }
  | { k: 'visite'; avec: string; duree: number }
  | { k: 'reunion'; fin: number; dir: Direction };

interface Ag {
  id: string;
  vue: AgentVue;
  statut: Statut; // statut appliqué (peut retarder de quelques secondes sur vue.statut)
  poste: Poste | null;
  posteIdx: number;
  directeur: boolean;
  visible: boolean;
  x: number;
  y: number;
  dir: Direction;
  chemin: Pt[]; // cases restantes (la case de départ n'y est pas)
  file: Etape[];
  etape: Etape | null;
  reste: number;
  reserves: Set<number>;
  reaction: number | null; // délai avant de prendre en compte un nouveau statut
  prochainEvt: number; // prochaine sortie du poste (visite, café) pour un agent qui travaille
  claim: string | null; // collègue vers qui on se rend
  visiteurs: Set<string>; // collègues en route vers moi
  interaction: { avec: string; dir: Direction } | null; // je suis en train de discuter (côté « visité »)
  parle: boolean;
  parleT: number;
}
type Poste = Plan['postes'][number];

/** Générateur pseudo-aléatoire à graine (mulberry32). */
function mulberry32(graine: number): () => number {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function creerSimulation(plan: Plan, agentsInit: AgentVue[], graine = 0x2f6e2b1): Simulation {
  const alea = mulberry32(graine);
  const entre = (a: number, b: number) => a + (b - a) * alea();
  const idx = (gx: number, gy: number) => indexCase(plan, gx, gy);

  let t = 0;
  let prochaineReunion = entre(60, 150);
  const ags = new Map<string, Ag>();
  let ordre: string[] = [];
  const occ = new Map<number, string>(); // case d'arrêt réservée → agent

  /* ---------- index du plan ---------- */
  const postes = new Map(plan.postes.map((p) => [p.agentId, p]));
  const objetEn = new Map<number, TypeObjet>();
  for (const o of plan.objets) objetEn.set(idx(o.gx, o.gy), o.type);
  const lieuxIdx = new Set(plan.lieux.map((l) => idx(l.gx, l.gy)));
  const postesIdx = new Set(plan.postes.map((p) => idx(p.gx, p.gy)));
  const lieuxDe = (type: TypeLieu): Lieu[] => plan.lieux.filter((l) => l.type === type);
  const devant = (l: Lieu): TypeObjet | undefined => {
    const v = VECTEUR[l.direction];
    return objetEn.get(idx(l.gx + v.dx, l.gy + v.dy));
  };
  const cabines = plan.lieux.filter((l) => l.type === 'toilettes' && devant(l) === 'toilettes');
  const lavabos = plan.lieux.filter((l) => l.type === 'toilettes' && devant(l) === 'lavabo');
  // Le plateau du bureau du Directeur est la case située devant son assise.
  const posteDir = plan.postes.find((p) => p.directeur);
  const bureauDirecteur = posteDir ? { gx: posteDir.gx + VECTEUR[posteDir.direction].dx, gy: posteDir.gy + VECTEUR[posteDir.direction].dy } : null;

  /* ---------- outils ---------- */
  const cellule = (a: Ag): Pt => ({ gx: Math.floor(a.x), gy: Math.floor(a.y) });
  const dirVers = (de: Pt, vers: Pt): Direction => directionDepuis(vers.gx - de.gx, vers.gy - de.gy);
  const aller = (cible: Pt): Etape => ({ k: 'aller', cible });
  const posteCell = (a: Ag): Pt => ({ gx: a.poste!.gx, gy: a.poste!.gy });
  const surPoste = (a: Ag) => a.poste !== null && a.chemin.length === 0 && Math.floor(a.x) === a.poste.gx && Math.floor(a.y) === a.poste.gy;
  const gele = (a: Ag) => a.visiteurs.size > 0 || a.interaction !== null;
  const atteignable = (a: Ag, c: Pt) => trouverChemin(plan, cellule(a), c) !== null;

  function tenter(a: Ag, c: Pt): boolean {
    const k = idx(c.gx, c.gy);
    const o = occ.get(k);
    if (o !== undefined && o !== a.id) return false;
    occ.set(k, a.id);
    a.reserves.add(k);
    return true;
  }
  function libererTout(a: Ag): void {
    for (const k of a.reserves) if (k !== a.posteIdx && occ.get(k) === a.id) occ.delete(k);
    a.reserves.clear();
    if (a.posteIdx >= 0) a.reserves.add(a.posteIdx);
  }
  function melanger<T>(l: T[]): T[] {
    const r = [...l];
    for (let i = r.length - 1; i > 0; i--) {
      const j = Math.floor(alea() * (i + 1));
      [r[i], r[j]] = [r[j], r[i]];
    }
    return r;
  }
  /** Réserve et renvoie une place libre et atteignable parmi `lieux`, ou null. */
  function prendreLieu(a: Ag, lieux: Lieu[]): Lieu | null {
    for (const l of melanger(lieux)) {
      const o = occ.get(idx(l.gx, l.gy));
      if (o !== undefined && o !== a.id) continue;
      if (!atteignable(a, l)) continue;
      tenter(a, l);
      return l;
    }
    return null;
  }

  /* ---------- planificateurs ---------- */
  function standDebout(a: Ag, p: Ag): Pt | null {
    // Case libre (ni meuble, ni siège, ni lieu) à côté de `p`, accessible à pied depuis sa case.
    const c = cellule(p);
    const candidats: Pt[] = [];
    for (const v of Object.values(VECTEUR)) {
      const n = { gx: c.gx + v.dx, gy: c.gy + v.dy };
      if (!peutPasser(plan, c.gx, c.gy, n.gx, n.gy)) continue;
      const k = idx(n.gx, n.gy);
      if (objetEn.has(k) || lieuxIdx.has(k) || postesIdx.has(k)) continue;
      const o = occ.get(k);
      if (o !== undefined && o !== a.id) continue;
      if (!atteignable(a, n)) continue;
      candidats.push(n);
    }
    return candidats.length ? candidats[Math.floor(alea() * candidats.length)] : null;
  }

  function cibleDisponible(a: Ag, p: Ag, statut: Statut): boolean {
    if (p.id === a.id || p.statut !== statut || !p.visible || !p.poste) return false;
    if (p.chemin.length > 0 || p.interaction || p.visiteurs.size > 0 || p.reaction !== null || p.claim) return false;
    const e = p.etape;
    if (!e) return false;
    if (statut === 'travail') return e.k === 'poste';
    return e.k === 'poste' || (e.k === 'rester' && !e.cabine && (e.activite === 'cafe' || e.activite === 'canape'));
  }

  /** Va discuter avec un collègue : [aller, visite, (retour au poste)]. */
  function planVisite(a: Ag, f: Etape[], statutCible: Statut, duree: number, retourPoste: boolean): boolean {
    const cands = [...ags.values()].filter((p) => cibleDisponible(a, p, statutCible));
    if (!cands.length) return false;
    const poids = cands.map((p) => 1 + (a.vue.tache && p.vue.tache === a.vue.tache ? 4 : 0) + (p.vue.pole === a.vue.pole ? 2 : 0));
    let r = alea() * poids.reduce((s, x) => s + x, 0);
    let i = 0;
    while (i < cands.length - 1 && r >= poids[i]) r -= poids[i++];
    const p = cands[i];
    const c = standDebout(a, p);
    if (!c) return false;
    tenter(a, c);
    p.visiteurs.add(a.id);
    a.claim = p.id;
    f.push(aller(c), { k: 'visite', avec: p.id, duree });
    if (retourPoste && a.poste) f.push(aller(posteCell(a)));
    return true;
  }

  function piecesCafe(l: Lieu, total: number): Etape[] {
    const out: Etape[] = [];
    let reste = total;
    while (reste > 0.5) {
      const d = Math.min(reste, entre(5, 15));
      out.push({ k: 'rester', duree: d, pose: 'tasse', activite: 'cafe', bulle: alea() < 0.5 ? 'cafe' : null, dir: l.direction });
      reste -= d;
    }
    out.push({ k: 'rester', duree: entre(1, 4), pose: 'debout', activite: 'cafe', bulle: null, dir: l.direction });
    return out;
  }
  function planCafe(a: Ag, f: Etape[], duree: number): boolean {
    const l = prendreLieu(a, lieuxDe('cafe'));
    if (!l) return false;
    f.push(aller(l), ...piecesCafe(l, duree));
    return true;
  }
  function planToilettes(a: Ag, f: Etape[]): boolean {
    const c = prendreLieu(a, cabines);
    if (!c) return false;
    const lav = prendreLieu(a, lavabos);
    f.push(aller(c));
    const v = VECTEUR[c.direction];
    if (alea() < 0.6) {
      f.push({ k: 'rester', duree: entre(4, 10), pose: 'debout', activite: 'toilettes', bulle: null, dir: c.direction, cabine: { dans: { gx: c.gx + v.dx, gy: c.gy + v.dy }, retour: { gx: c.gx, gy: c.gy } } });
    } else {
      f.push({ k: 'rester', duree: entre(3, 8), pose: 'debout', activite: 'toilettes', bulle: null, dir: c.direction });
    }
    if (lav) f.push(aller(lav), { k: 'rester', duree: entre(4, 9), pose: 'debout', activite: 'toilettes', bulle: null, dir: lav.direction });
    return true;
  }
  function planCanape(a: Ag, f: Etape[]): boolean {
    const l = prendreLieu(a, lieuxDe('canape'));
    if (!l) return false;
    f.push(aller(l), { k: 'rester', duree: entre(30, 120), pose: 'assis', activite: 'canape', bulle: null, dir: l.direction });
    return true;
  }

  function planTravail(a: Ag, initial: boolean): Etape[] {
    const f: Etape[] = [];
    if (!surPoste(a) && !initial) return [aller(posteCell(a)), { k: 'poste', duree: 2 }];
    if (initial || t < a.prochainEvt) return [{ k: 'poste', duree: Math.max(3, a.prochainEvt - t) }];
    a.prochainEvt = t + (a.directeur ? entre(30, 75) : entre(60, 180));
    const tirage = alea();
    const ok = tirage < (a.directeur ? 0.9 : 0.7) ? planVisite(a, f, 'travail', entre(10, 20), true) : tirage < (a.directeur ? 0.95 : 0.85) ? planCafe(a, f, entre(10, 25)) && (f.push(aller(posteCell(a))), true) : false;
    if (!ok) return [{ k: 'poste', duree: Math.max(3, a.prochainEvt - t) }];
    return f;
  }

  function planPause(a: Ag, initial: boolean): Etape[] {
    const options: [string, number][] = [
      ['cafe', 25],
      ['toilettes', initial ? 0 : 15],
      ['canape', 20],
      ['discuter', initial ? 0 : 20],
      ['poste', 20],
    ];
    const restant = options.filter(([, w]) => w > 0);
    while (restant.length) {
      let r = alea() * restant.reduce((s, [, w]) => s + w, 0);
      let i = 0;
      while (i < restant.length - 1 && r >= restant[i][1]) r -= restant[i++][1];
      const [nom] = restant.splice(i, 1)[0];
      const f: Etape[] = [];
      libererTout(a);
      let ok = false;
      if (nom === 'cafe') ok = planCafe(a, f, entre(20, 60));
      else if (nom === 'toilettes') ok = planToilettes(a, f);
      else if (nom === 'canape') ok = planCanape(a, f);
      else if (nom === 'discuter') ok = planVisite(a, f, 'pause', entre(10, 25), false);
      else {
        f.push(aller(posteCell(a)), { k: 'poste', duree: entre(20, 80) });
        ok = true;
      }
      if (ok) {
        // Attente naturelle entre deux activités : quelques secondes debout là où on est.
        if (nom === 'discuter' || nom === 'toilettes') f.push({ k: 'rester', duree: entre(1, 4), pose: 'debout', activite: 'marche', bulle: null, dir: a.dir });
        return f;
      }
    }
    return [aller(posteCell(a)), { k: 'poste', duree: entre(10, 30) }];
  }

  function choisir(a: Ag, initial: boolean): void {
    if (!a.poste || a.statut === 'absent') return;
    libererTout(a);
    let f: Etape[];
    if (a.statut === 'travail') f = planTravail(a, initial);
    else if (a.statut === 'pause') f = planPause(a, initial);
    else f = [aller(posteCell(a)), { k: 'poste', duree: entre(20, 60) }];
    if (f.length === 0) f = [{ k: 'poste', duree: 5 }];
    a.file = f;
  }

  /* ---------- réunions ---------- */
  function lancerReunion(): boolean {
    const dispo = [...ags.values()].filter((p) => p.statut === 'travail' && p.visible && p.poste && p.reaction === null && p.chemin.length === 0 && p.etape?.k === 'poste' && !gele(p) && !p.claim);
    const chaises = lieuxDe('reunion').filter((l) => !occ.has(idx(l.gx, l.gy)));
    if (dispo.length < 3 || chaises.length < 3) return false;
    const n = Math.min(dispo.length, chaises.length, 3 + Math.floor(alea() * 4));
    // Priorité : le plus gros groupe qui travaille sur la même tâche, puis le Directeur, puis le hasard.
    const parTache = new Map<string, Ag[]>();
    for (const p of dispo) if (p.vue.tache) parTache.set(p.vue.tache, [...(parTache.get(p.vue.tache) ?? []), p]);
    const gros = [...parTache.values()].sort((x, y) => y.length - x.length)[0] ?? [];
    const ordreChoix = [...(gros.length >= 2 ? gros : []), ...dispo.filter((p) => p.directeur), ...melanger(dispo)];
    const choisis: Ag[] = [];
    for (const p of ordreChoix) if (!choisis.includes(p) && choisis.length < n) choisis.push(p);
    const fin = t + entre(50, 85);
    const libres = melanger(chaises);
    choisis.forEach((p, i) => {
      const l = libres[i];
      annuler(p);
      tenter(p, l);
      p.prochainEvt = fin + entre(40, 120);
      p.parle = alea() < 0.4;
      p.parleT = entre(2, 6);
      p.file = [aller(l), { k: 'reunion', fin, dir: l.direction }, aller(posteCell(p))];
    });
    return true;
  }

  /* ---------- cycle de vie d'un agent ---------- */
  function annuler(a: Ag): void {
    if (a.claim) {
      ags.get(a.claim)?.visiteurs.delete(a.id);
      a.claim = null;
    }
    const e = a.etape;
    if (e?.k === 'visite') {
      const p = ags.get(e.avec);
      if (p?.interaction?.avec === a.id) p.interaction = null;
    }
    if (e?.k === 'rester' && e.cabine) {
      a.x = e.cabine.retour.gx + 0.5;
      a.y = e.cabine.retour.gy + 0.5;
      a.visible = a.statut !== 'absent';
    }
    a.visiteurs.clear();
    a.interaction = null;
    a.file = [];
    if (a.chemin.length > 1) a.chemin.length = 1; // on termine la case en cours, puis on replanifie
    a.etape = a.chemin.length ? { k: 'aller', cible: a.chemin[0] } : null;
    libererTout(a);
  }

  function teleporter(a: Ag, c: Pt): void {
    a.x = c.gx + 0.5;
    a.y = c.gy + 0.5;
  }

  /** Place l'agent sans animation, au milieu d'une activité cohérente avec son statut. */
  function placer(a: Ag): void {
    annuler(a);
    a.chemin = [];
    a.etape = null;
    if (!a.poste || a.statut === 'absent') {
      a.visible = false;
      return;
    }
    a.visible = true;
    teleporter(a, posteCell(a));
    a.dir = a.poste.direction;
    a.prochainEvt = t + entre(20, 150);
    choisir(a, true);
    while (a.file.length && a.file[0].k === 'aller') teleporter(a, (a.file.shift() as { cible: Pt }).cible);
    const e = a.file.shift();
    if (e) {
      demarrer(a, e);
      const en = a.etape as Etape | null;
      if (en && en.k !== 'aller') a.reste *= 0.1 + 0.9 * alea();
    }
  }

  function demarrer(a: Ag, e: Etape): void {
    switch (e.k) {
      case 'aller': {
        const chemin = trouverChemin(plan, cellule(a), e.cible);
        if (chemin && chemin.length > 1) {
          a.chemin = chemin.slice(1);
          a.etape = e;
        } else if (!chemin) {
          teleporter(a, e.cible); // ne devrait jamais arriver : les cibles sont vérifiées atteignables
        }
        return;
      }
      case 'poste':
        a.etape = e;
        a.reste = e.duree;
        a.dir = a.poste!.direction;
        return;
      case 'rester':
        a.etape = e;
        a.reste = e.duree;
        a.dir = e.dir;
        if (e.cabine) {
          teleporter(a, e.cabine.dans);
          a.visible = false;
        }
        return;
      case 'reunion':
        a.etape = e;
        a.reste = Math.max(0, e.fin - t);
        a.dir = e.dir;
        return;
      case 'visite': {
        const p = ags.get(e.avec);
        if (a.claim === e.avec) a.claim = null;
        if (!p || !p.visiteurs.has(a.id) || p.chemin.length > 0 || p.interaction) {
          p?.visiteurs.delete(a.id);
          return; // le collègue est parti ou occupé : on renonce
        }
        p.visiteurs.delete(a.id);
        p.interaction = { avec: a.id, dir: dirVers(cellule(p), cellule(a)) };
        a.dir = dirVers(cellule(a), cellule(p));
        a.etape = e;
        a.reste = e.duree;
        return;
      }
    }
  }

  function terminer(a: Ag): void {
    const e = a.etape;
    if (e?.k === 'rester' && e.cabine) {
      teleporter(a, e.cabine.retour);
      a.visible = true;
    }
    if (e?.k === 'visite') {
      const p = ags.get(e.avec);
      if (p?.interaction?.avec === a.id) p.interaction = null;
    }
    a.etape = null;
  }

  function marcher(a: Ag, dt: number): void {
    let d = VITESSE * dt;
    while (d > 1e-9 && a.chemin.length) {
      const c = a.chemin[0];
      const dx = c.gx + 0.5 - a.x;
      const dy = c.gy + 0.5 - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1e-9) a.dir = directionDepuis(dx, dy);
      if (dist <= d) {
        a.x = c.gx + 0.5;
        a.y = c.gy + 0.5;
        d -= dist;
        a.chemin.shift();
      } else {
        a.x += (dx / dist) * d;
        a.y += (dy / dist) * d;
        d = 0;
      }
    }
  }

  function appliquerReaction(a: Ag, instantane: boolean): void {
    a.reaction = null;
    a.statut = a.vue.statut;
    if (instantane) placer(a);
    else {
      annuler(a);
      a.prochainEvt = t + entre(8, 30);
    }
  }

  function tick(a: Ag, dt: number): void {
    if (a.statut === 'absent' || !a.poste) return;
    if (a.reaction !== null) {
      a.reaction -= dt;
      if (a.reaction <= 0) appliquerReaction(a, false);
    }
    if (a.chemin.length > 0) {
      marcher(a, dt);
      if (a.chemin.length > 0) return;
      a.etape = null;
    }
    if (a.etape) {
      const e = a.etape;
      if (e.k === 'visite') {
        a.reste -= dt;
        if (a.reste <= 0 || ags.get(e.avec)?.interaction?.avec !== a.id) terminer(a);
      } else if (e.k === 'reunion') {
        a.parleT -= dt;
        if (a.parleT <= 0) {
          a.parle = alea() < 0.4;
          a.parleT = entre(2, 6);
        }
        a.reste = e.fin - t;
        if (a.reste <= 0) terminer(a);
      } else if (e.k !== 'aller') {
        if (!gele(a)) a.reste -= dt;
        if (a.reste <= 0 && !gele(a)) terminer(a);
      } else a.etape = null;
      if (a.etape) return;
    }
    for (let i = 0; i < 12; i++) {
      if (gele(a)) return;
      if (a.file.length === 0) choisir(a, false);
      const e = a.file.shift();
      if (!e) return;
      demarrer(a, e);
      if (a.chemin.length > 0 || a.etape) return;
    }
  }

  function pas(dt: number): void {
    t += dt;
    if (t >= prochaineReunion) prochaineReunion = lancerReunion() ? t + entre(180, 420) : t + 20;
    for (const a of ags.values()) tick(a, dt);
  }

  /* ---------- agents ---------- */
  function creer(v: AgentVue): void {
    const poste = postes.get(v.id) ?? null;
    const a: Ag = {
      id: v.id,
      vue: v,
      statut: v.statut,
      poste,
      posteIdx: poste ? idx(poste.gx, poste.gy) : -1,
      directeur: estDirecteur(v),
      visible: false,
      x: poste ? poste.gx + 0.5 : 0,
      y: poste ? poste.gy + 0.5 : 0,
      dir: poste?.direction ?? 'so',
      chemin: [],
      file: [],
      etape: null,
      reste: 0,
      reserves: new Set(),
      reaction: null,
      prochainEvt: 0,
      claim: null,
      visiteurs: new Set(),
      interaction: null,
      parle: false,
      parleT: 0,
    };
    if (a.posteIdx >= 0) {
      occ.set(a.posteIdx, a.id);
      a.reserves.add(a.posteIdx);
    }
    ags.set(a.id, a);
    placer(a);
  }

  function retirer(a: Ag): void {
    annuler(a);
    if (a.posteIdx >= 0 && occ.get(a.posteIdx) === a.id) occ.delete(a.posteIdx);
    a.reserves.clear();
    ags.delete(a.id);
  }

  function majAgents(nouveaux: AgentVue[]): void {
    ordre = nouveaux.map((v) => v.id);
    const presents = new Set(ordre);
    for (const v of nouveaux) {
      const a = ags.get(v.id);
      if (!a) {
        creer(v);
        continue;
      }
      a.vue = v;
      if (v.statut === a.statut) a.reaction = null;
      else if (v.statut === 'absent') {
        annuler(a);
        a.statut = 'absent';
        a.visible = false;
        a.chemin = [];
        a.etape = null;
        a.reaction = null;
      } else if (a.statut === 'absent') {
        a.statut = v.statut;
        a.reaction = null;
        placer(a);
      } else if (a.reaction === null) a.reaction = entre(0.5, 3);
    }
    for (const a of [...ags.values()]) if (!presents.has(a.id)) retirer(a);
  }

  /* ---------- sortie ---------- */
  const dirAccord = (a: Ag): Direction => (a.directeur || !bureauDirecteur || !a.poste ? a.poste!.direction : directionDepuis(bureauDirecteur.gx - a.poste.gx, bureauDirecteur.gy - a.poste.gy));

  function etat(a: Ag): EtatSim {
    const base = { id: a.id, x: a.x, y: a.y, statut: a.statut };
    if (a.statut === 'absent' || !a.poste) return { ...base, direction: a.dir, pose: 'debout', activite: 'absent', bulle: null, visible: false };
    let pose: Pose = 'debout';
    let activite: Activite = 'marche';
    let bulle: Bulle = null;
    let direction = a.dir;
    const e = a.etape;
    if (a.chemin.length > 0) {
      pose = 'marche';
    } else if (a.interaction) {
      pose = 'discute';
      activite = 'discute';
      bulle = 'discute';
      direction = a.interaction.dir;
    } else if (e?.k === 'poste') {
      activite = 'au-poste';
      pose = a.statut === 'travail' ? 'tape' : 'assis';
      bulle = a.statut === 'travail' ? 'travail' : null;
      direction = a.statut === 'accord' ? dirAccord(a) : a.poste.direction;
    } else if (e?.k === 'rester') {
      pose = e.pose;
      activite = e.activite;
      bulle = e.bulle;
    } else if (e?.k === 'visite') {
      pose = 'discute';
      activite = 'discute';
      bulle = 'discute';
    } else if (e?.k === 'reunion') {
      activite = 'reunion';
      pose = a.parle ? 'discute' : 'assis';
      bulle = a.parle ? 'discute' : null;
    }
    if (a.statut === 'attente' || a.statut === 'accord') bulle = a.statut;
    return { ...base, direction, pose, activite, bulle, visible: a.visible };
  }

  majAgents(agentsInit);

  return {
    maj: majAgents,
    avancer(dtSecondes: number) {
      if (!(dtSecondes > 0)) {
        // Mouvement réduit : on applique tout de suite les changements de statut en attente, sans marche.
        for (const a of [...ags.values()]) if (a.reaction !== null) appliquerReaction(a, true);
        return;
      }
      let dt = Math.min(dtSecondes, DT_MAX);
      while (dt > 1e-9) {
        const p = Math.min(dt, PAS_MAX);
        pas(p);
        dt -= p;
      }
    },
    etats() {
      const res: EtatSim[] = [];
      for (const id of ordre) {
        const a = ags.get(id);
        if (a) res.push(etat(a));
      }
      return res;
    },
    get temps() {
      return t;
    },
  };
}
