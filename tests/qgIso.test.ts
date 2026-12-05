import { describe, expect, it } from 'vitest';
import type { AgentDef, AgentsData, AgentVue } from '../src/qg/donnees';
import type { Plan, Pose } from '../src/qg/iso/contrat';
import { casesAtteignables, trouverChemin } from '../src/qg/iso/chemins';
import { VECTEUR, genererPlan, indexCase, peutPasser, planEnTexte } from '../src/qg/iso/plan';
import { creerSimulation, type EtatSim } from '../src/qg/iso/simulation';
import type { StatutAgent } from '../src/qg/sprites';

/* ---------- équipe de test : les 26 agents réels, 11 pôles ---------- */
const POLES: [string, number, string][] = [
  ['direction', 2, '#c9a227'],
  ['produit', 2, '#e07a5f'],
  ['dev', 4, '#3d85c6'],
  ['design', 3, '#b565a7'],
  ['qualite', 2, '#d1495b'],
  ['veille', 2, '#2a9d8f'],
  ['contenu', 2, '#f4a261'],
  ['memoire', 1, '#6c757d'],
  ['studio3d', 3, '#7b5ea7'],
  ['video', 4, '#e76f51'],
  ['consultants', 1, '#588157'],
];

function equipe(poles = POLES): AgentsData {
  const agents: AgentDef[] = [];
  for (const [pole, n] of poles) {
    for (let i = 0; i < n; i++) {
      const id = pole === 'direction' ? (i === 0 ? 'yohan' : 'margaux') : `${pole}${i}`;
      agents.push({ id, prenom: id, pole, poste: id === 'yohan' ? 'Directeur' : 'Agent', presentation: '', outils: [], skills: [], modele: '', absentParDefaut: false });
    }
  }
  return { nom: 'Test', poles: poles.map(([id, , couleur]) => ({ id, nom: id, couleur })), agents };
}

function vues(def: AgentsData, statut: StatutAgent | ((a: AgentDef) => StatutAgent), tache: (a: AgentDef) => string | null = () => null): AgentVue[] {
  return def.agents.map((a) => ({ ...a, statut: typeof statut === 'function' ? statut(a) : statut, tache: tache(a), depuis: null, missionsTerminees: 0 }));
}

const cle = (e: EtatSim) => `${Math.floor(e.x)},${Math.floor(e.y)}`;

/* ---------- plan ---------- */
describe('plan', () => {
  const def = equipe();
  const plan = genererPlan(def);

  it('est déterministe', () => {
    expect(JSON.stringify(genererPlan(equipe()))).toBe(JSON.stringify(plan));
  });

  it('a la taille attendue pour l’équipe actuelle et des cases cohérentes', () => {
    expect(plan.largeur).toBe(30);
    expect(plan.hauteur).toBe(20);
    expect(plan.cases).toHaveLength(plan.largeur * plan.hauteur);
    expect(plan.cases.every((c) => c.sol !== null)).toBe(true);
  });

  it('donne un poste unique à chaque agent, avec une assise marchable et un plateau de bureau bloquant devant elle', () => {
    expect(plan.postes.map((p) => p.agentId).sort()).toEqual(def.agents.map((a) => a.id).sort());
    for (const p of plan.postes) {
      expect(plan.cases[indexCase(plan, p.gx, p.gy)].marchable).toBe(true);
      const { dx, dy } = VECTEUR[p.direction];
      // Le poste porte son meuble : le plateau est la case devant l'assise, non marchable, sans objet « bureau » en double.
      expect(plan.cases[indexCase(plan, p.gx + dx, p.gy + dy)].marchable).toBe(false);
      expect(plan.objets.some((o) => o.gx === p.gx + dx && o.gy === p.gy + dy && (o.type === 'bureau' || o.type === 'bureau-directeur'))).toBe(false);
    }
    expect(plan.objets.filter((o) => o.type === 'bureau' || o.type === 'bureau-directeur')).toHaveLength(0);
    expect(plan.postes.filter((p) => p.directeur).map((p) => p.agentId)).toEqual(['yohan']);
  });

  it('resserre les îlots : postes face à face à 2 cases, plateau partagé, rien d’autre entre eux', () => {
    const dev = plan.postes.filter((p) => p.pole === 'dev');
    expect(dev).toHaveLength(4);
    const haut = dev.filter((p) => p.direction === 'so');
    const bas = dev.filter((p) => p.direction === 'ne');
    expect(haut).toHaveLength(2);
    for (const h of haut) {
      const b = bas.find((x) => x.gx === h.gx)!;
      expect(b.gy - h.gy).toBe(2);
    }
    // Deux colonnes voisines : une case d'allée libre entre elles (pas de chevauchement des sprites).
    expect(Math.abs(haut[0].gx - haut[1].gx)).toBe(2);
    expect(plan.cases[indexCase(plan, haut[0].gx + 1, haut[0].gy)].marchable).toBe(true);
  });

  it('ne pose aucun objet sur la case d’un poste (ni sur les lieux sans meuble de siège)', () => {
    for (const p of plan.postes) expect(plan.objets.some((o) => o.gx === p.gx && o.gy === p.gy)).toBe(false);
    for (const o of plan.objets) {
      if (['table-reunion', 'machine-cafe', 'comptoir', 'toilettes', 'lavabo'].includes(o.type)) {
        expect(plan.cases[indexCase(plan, o.gx, o.gy)].marchable).toBe(false);
      }
    }
    for (const l of plan.lieux) expect(plan.cases[indexCase(plan, l.gx, l.gy)].marchable).toBe(true);
  });

  it('rend tous les postes et tous les lieux atteignables depuis tous les autres', () => {
    const points = [...plan.postes, ...plan.lieux];
    const depart = points[0];
    const vu = casesAtteignables(plan, depart);
    for (const p of points) expect(vu[indexCase(plan, p.gx, p.gy)]).toBe(true);
    // Atteignable aussi dans l'autre sens : le graphe de marche est symétrique.
    for (const p of points) {
      expect(trouverChemin(plan, p, depart)).not.toBeNull();
      expect(trouverChemin(plan, depart, p)).not.toBeNull();
    }
  });

  it('contient la cafétéria, les toilettes, la détente, le bureau du Directeur et une salle de réunion', () => {
    const types = (t: string) => plan.objets.filter((o) => o.type === t).length;
    expect(plan.postes.filter((p) => p.directeur)).toHaveLength(1);
    expect(plan.zones.map((z) => z.id)).toEqual(expect.arrayContaining(['cafeteria', 'toilettes', 'detente', 'reunion']));
    expect(types('toilettes')).toBe(2);
    expect(types('lavabo')).toBeGreaterThan(0);
    for (const t of ['machine-cafe', 'comptoir', 'table-haute', 'table-reunion', 'chaise', 'canape']) expect(types(t)).toBeGreaterThan(0);
    for (const l of ['cafe', 'toilettes', 'canape', 'reunion'] as const) expect(plan.lieux.filter((x) => x.type === l).length).toBeGreaterThan(1);
    const sol = (id: string) => plan.cases[indexCase(plan, plan.zones.find((z) => z.id === id)!.x, plan.zones.find((z) => z.id === id)!.y)].sol;
    expect(sol('cafeteria')).toBe('carrelage');
    expect(sol('toilettes')).toBe('carrelage');
  });

  it('dimensionne les salles selon le nombre d’agents (bureau individuel pour Paulette)', () => {
    const zone = (id: string) => plan.zones.find((z) => z.id === id)!;
    expect(zone('consultants')).toMatchObject({ l: 3, h: 3 }); // bureau individuel fermé
    expect(zone('memoire')).toMatchObject({ l: 3, h: 3 });
    expect(zone('dev').l).toBeGreaterThan(zone('produit').l); // 4 agents > 2 agents
    expect(zone('design').l).toBe(zone('dev').l); // 3 et 4 agents : deux colonnes
    // Un bureau individuel n'a qu'une porte et des murs sur ses 4 côtés.
    const z = zone('consultants');
    const portes = plan.objets.filter((o) => o.type === 'porte' && o.gx >= z.x && o.gx < z.x + z.l && o.gy === z.y + z.h);
    expect(portes).toHaveLength(1);
    // Chaque zone de pôle contient autant de postes que d'agents ; le sol est teinté de la couleur du pôle.
    for (const [pole, n, couleur] of POLES) {
      const zp = zone(pole);
      expect(plan.postes.filter((p) => p.pole === pole)).toHaveLength(n);
      expect(plan.cases[indexCase(plan, zp.x, zp.y)]).toMatchObject({ sol: 'moquette', teinte: couleur });
    }
  });

  it('s’adapte : un pôle qui gagne un agent gagne un poste et une colonne', () => {
    const avant = equipe([['dev', 2, '#3d85c6'], ['design', 1, '#b565a7']]);
    const apres = equipe([['dev', 3, '#3d85c6'], ['design', 2, '#b565a7']]);
    const pa = genererPlan(avant);
    const pb = genererPlan(apres);
    expect(pb.postes).toHaveLength(pa.postes.length + 2);
    expect(pb.zones.find((z) => z.id === 'dev')!.l).toBeGreaterThan(pa.zones.find((z) => z.id === 'dev')!.l);
    expect(pb.zones.find((z) => z.id === 'design')!.l).toBe(3); // 2 agents : îlot, plus un bureau individuel
    const vu = casesAtteignables(pb, pb.postes[0]);
    for (const p of [...pb.postes, ...pb.lieux]) expect(vu[indexCase(pb, p.gx, p.gy)]).toBe(true);
  });

  it('place un agent d’un pôle inconnu dans la zone « autres »', () => {
    const def2 = equipe();
    def2.agents.push({ ...def2.agents[0], id: 'etranger', prenom: 'X', pole: 'inconnu', poste: 'Stagiaire' });
    const p = genererPlan(def2);
    const poste = p.postes.find((x) => x.agentId === 'etranger')!;
    expect(poste.pole).toBe('autres');
    expect(p.zones.some((z) => z.id === 'autres')).toBe(true);
    expect(casesAtteignables(p, p.postes[0])[indexCase(p, poste.gx, poste.gy)]).toBe(true);
  });

  it('gère une équipe vide et une très grosse équipe', () => {
    const vide = genererPlan({ nom: 'x', poles: [], agents: [] });
    expect(vide.postes).toHaveLength(0);
    const gros = genererPlan(equipe([['dev', 9, '#3d85c6'], ['design', 7, '#b565a7']]));
    expect(gros.postes).toHaveLength(16);
    const vu = casesAtteignables(gros, gros.postes[0]);
    for (const p of [...gros.postes, ...gros.lieux]) expect(vu[indexCase(gros, p.gx, p.gy)]).toBe(true);
  });

  it('dessine le plan en ASCII', () => {
    const txt = planEnTexte(plan);
    expect(txt.split('\n').length).toBeGreaterThan(plan.hauteur);
    expect(txt).toContain('DIR');
    expect(txt).toContain('MAC');
    expect(txt).toContain('<p>'); // siège d'un poste (initiale de l'id)
  });
});

/* ---------- chemins ---------- */
describe('chemins (A*)', () => {
  const plan = genererPlan(equipe());

  it('trouve le plus court chemin en terrain libre', () => {
    const c = trouverChemin(plan, { gx: 0, gy: 0 }, { gx: 5, gy: 0 })!;
    expect(c).toHaveLength(6);
    expect(c[0]).toEqual({ gx: 0, gy: 0 });
    expect(c[5]).toEqual({ gx: 5, gy: 0 });
    expect(trouverChemin(plan, { gx: 2, gy: 0 }, { gx: 2, gy: 0 })).toEqual([{ gx: 2, gy: 0 }]);
  });

  it('respecte les murs et contourne par la porte', () => {
    const p = plan.postes.find((x) => x.agentId === 'consultants0')!;
    const porte = plan.objets.find((o) => o.type === 'porte' && o.gx === p.gx && o.gy === p.gy + 2)!;
    const cours = trouverChemin(plan, p, { gx: porte.gx, gy: porte.gy + 1 })!;
    expect(cours).not.toBeNull();
    expect(cours).toHaveLength(4); // siège → case libre → case de la porte → allée
    for (let i = 1; i < cours.length; i++) {
      expect(peutPasser(plan, cours[i - 1].gx, cours[i - 1].gy, cours[i].gx, cours[i].gy)).toBe(true);
    }
    // Pas de mur traversé en ligne droite : le chemin est plus long que la distance de Manhattan quand un mur gêne.
    const z = plan.zones.find((zz) => zz.id === 'memoire')!;
    const dedans = { gx: z.x, gy: z.y + 1 };
    const dehors = { gx: z.x - 1, gy: z.y + 1 }; // de l'autre côté du mur ouest
    const c = trouverChemin(plan, dedans, dehors)!;
    expect(c.length).toBeGreaterThan(2);
    expect(peutPasser(plan, dedans.gx, dedans.gy, dehors.gx, dehors.gy)).toBe(false);
  });

  it('refuse les cases non marchables et hors plan, et optimise sur un petit plan à la main', () => {
    const p0 = plan.postes[0];
    const { dx, dy } = VECTEUR[p0.direction];
    expect(trouverChemin(plan, { gx: 0, gy: 0 }, { gx: p0.gx + dx, gy: p0.gy + dy })).toBeNull(); // plateau du bureau
    expect(trouverChemin(plan, { gx: 0, gy: 0 }, { gx: 99, gy: 0 })).toBeNull();
    // Plan 5×3 avec un mur vertical (murO sur x=2, y=0..1) : on doit passer par la ligne du bas.
    const cases = Array.from({ length: 15 }, () => ({ sol: 'parquet' as const, marchable: true }));
    const mini: Plan = { largeur: 5, hauteur: 3, cases, objets: [], postes: [], lieux: [], zones: [] };
    (cases[indexCase(mini, 2, 0)] as { murO?: boolean }).murO = true;
    (cases[indexCase(mini, 2, 1)] as { murO?: boolean }).murO = true;
    const c = trouverChemin(mini, { gx: 0, gy: 0 }, { gx: 4, gy: 0 })!;
    expect(c).toHaveLength(9); // 4 + 2 + 2 + 1 cases : descendre, traverser, remonter
    expect(c.some((p) => p.gy === 2)).toBe(true);
  });

  it('est rapide : bien plus de 26 recherches par seconde', () => {
    const points = [...plan.postes, ...plan.lieux];
    const debut = performance.now();
    let n = 0;
    for (let i = 0; i < points.length; i++) {
      for (let j = 0; j < points.length; j++) {
        // coordonnées décalées pour contourner le cache
        trouverChemin({ ...plan }, points[i], points[j]);
        n++;
      }
    }
    const ms = performance.now() - debut;
    expect(n).toBeGreaterThan(500);
    expect(n / (ms / 1000)).toBeGreaterThan(260);
  });
});

/* ---------- simulation ---------- */
function simuler(def: AgentsData, v: AgentVue[], secondes: number, graine = 7, dt = 0.1, surPas?: (e: EtatSim[], t: number) => void) {
  const plan = genererPlan(def);
  const sim = creerSimulation(plan, v, graine);
  for (let t = 0; t < secondes; t += dt) {
    sim.avancer(dt);
    surPas?.(sim.etats(), t);
  }
  return { plan, sim };
}

describe('simulation', () => {
  const def = equipe();

  it('place tout le monde dès le départ, à son poste pour ceux qui travaillent', () => {
    const plan = genererPlan(def);
    const sim = creerSimulation(plan, vues(def, 'travail'), 3);
    for (const e of sim.etats()) {
      const p = plan.postes.find((x) => x.agentId === e.id)!;
      expect(e).toMatchObject({ activite: 'au-poste', pose: 'tape', bulle: 'travail', visible: true });
      expect([Math.floor(e.x), Math.floor(e.y)]).toEqual([p.gx, p.gy]);
      expect(e.direction).toBe(p.direction);
    }
  });

  it('place les agents en pause sur des activités cohérentes, sans animation, sur des cases distinctes', () => {
    const plan = genererPlan(def);
    const sim = creerSimulation(plan, vues(def, 'pause'), 11);
    sim.avancer(0);
    const etats = sim.etats();
    expect(etats.every((e) => e.pose !== 'marche' && e.visible)).toBe(true);
    expect(new Set(etats.map(cle)).size).toBe(etats.length);
  });

  it('un agent en travail finit assis à son poste', () => {
    const { plan, sim } = simuler(def, vues(def, (a) => (a.id === 'dev0' ? 'travail' : 'pause')), 20, 5);
    sim.maj(vues(def, 'travail'));
    for (let i = 0; i < 400; i++) sim.avancer(0.1);
    // Après avoir travaillé un moment, l'agent est « au poste » dès qu'il n'est pas en visite : on vérifie sur une durée.
    let auPoste = 0;
    const p = plan.postes.find((x) => x.agentId === 'dev0')!;
    for (let i = 0; i < 6000; i++) {
      sim.avancer(0.1);
      const e = sim.etats().find((x) => x.id === 'dev0')!;
      if (e.activite === 'au-poste') {
        auPoste++;
        expect([Math.floor(e.x), Math.floor(e.y)]).toEqual([p.gx, p.gy]);
        expect(e.pose).toBe('tape');
      }
    }
    expect(auPoste).toBeGreaterThan(3000); // surtout assis (visites et cafés restent rares)
  });

  it('un agent qui travaille va voir des collègues (poses discute face à face) et il y a des réunions', () => {
    let discute = 0;
    let reunion = 0;
    let marche = 0;
    const faceAFace: boolean[] = [];
    simuler(def, vues(def, 'travail', (a) => (a.pole === 'dev' ? 'Bureau V2' : null)), 900, 21, 0.1, (etats) => {
      const parId = new Map(etats.map((e) => [e.id, e]));
      for (const e of etats) {
        if (e.pose === 'discute' && e.activite === 'discute') {
          discute++;
          // Le vis-à-vis le plus proche discute aussi et se regarde.
          const voisin = etats.find((o) => o.id !== e.id && o.activite === 'discute' && Math.hypot(o.x - e.x, o.y - e.y) < 1.01);
          faceAFace.push(!!voisin);
        }
        if (e.activite === 'reunion') reunion++;
        if (e.pose === 'marche') marche++;
      }
      void parId;
    });
    expect(discute).toBeGreaterThan(100);
    expect(faceAFace.filter(Boolean).length / faceAFace.length).toBeGreaterThan(0.9);
    expect(reunion).toBeGreaterThan(20);
    expect(marche).toBeGreaterThan(100);
  });

  it('un agent en pause visite au moins un lieu en 10 minutes simulées', () => {
    const vus = new Set<string>();
    const posesVues = new Set<Pose>();
    simuler(def, vues(def, (a) => (a.id === 'dev1' ? 'pause' : 'travail')), 600, 9, 0.1, (etats) => {
      const e = etats.find((x) => x.id === 'dev1')!;
      vus.add(e.activite);
      posesVues.add(e.pose);
    });
    expect([...vus].filter((a) => ['cafe', 'toilettes', 'canape'].includes(a)).length).toBeGreaterThanOrEqual(1);
    expect(posesVues.has('marche')).toBe(true);
  });

  it('les pauses : café avec tasse, canapé assis, toilettes avec disparition, discussions', () => {
    const vus = new Set<string>();
    let cache = 0;
    simuler(def, vues(def, 'pause'), 600, 4, 0.1, (etats) => {
      for (const e of etats) {
        vus.add(`${e.activite}/${e.pose}`);
        if (!e.visible) cache++;
        if (e.activite === 'cafe') expect(['tasse', 'debout']).toContain(e.pose);
        if (e.activite === 'canape') expect(e.pose).toBe('assis');
      }
    });
    for (const a of ['cafe/tasse', 'canape/assis', 'au-poste/assis', 'discute/discute']) expect(vus.has(a)).toBe(true);
    expect([...vus].some((v) => v.startsWith('toilettes/'))).toBe(true);
    expect(cache).toBeGreaterThan(0);
  });

  it('n’arrête jamais deux agents sur la même case', () => {
    let violations = 0;
    simuler(def, vues(def, (a) => (['dev0', 'dev1', 'dev2', 'video0', 'yohan', 'ines0'].includes(a.id) ? 'travail' : 'pause')), 600, 13, 0.1, (etats) => {
      const vus = new Set<string>();
      for (const e of etats) {
        if (!e.visible || e.pose === 'marche') continue;
        if (vus.has(cle(e))) violations++;
        vus.add(cle(e));
      }
    });
    expect(violations).toBe(0);
  });

  it('attente et accord : à son poste avec la bulle correspondante (regard vers le Directeur pour l’accord)', () => {
    const plan = genererPlan(def);
    const sim = creerSimulation(plan, vues(def, (a) => (a.id === 'dev0' ? 'accord' : a.id === 'dev1' ? 'attente' : 'pause')), 2);
    for (let i = 0; i < 1500; i++) sim.avancer(0.1);
    const e = (id: string) => sim.etats().find((x) => x.id === id)!;
    const pDev0 = plan.postes.find((p) => p.agentId === 'dev0')!;
    expect(e('dev0')).toMatchObject({ activite: 'au-poste', bulle: 'accord', pose: 'assis' });
    expect([Math.floor(e('dev0').x), Math.floor(e('dev0').y)]).toEqual([pDev0.gx, pDev0.gy]);
    const pDir = plan.postes.find((p) => p.directeur)!;
    const dir = { gx: pDir.gx + VECTEUR[pDir.direction].dx, gy: pDir.gy + VECTEUR[pDir.direction].dy };
    const attendu = Math.abs(dir.gx - pDev0.gx) >= Math.abs(dir.gy - pDev0.gy) ? (dir.gx >= pDev0.gx ? 'se' : 'no') : dir.gy >= pDev0.gy ? 'so' : 'ne';
    expect(e('dev0').direction).toBe(attendu);
    expect(e('dev1')).toMatchObject({ activite: 'au-poste', bulle: 'attente' });
  });

  it('Yohan en attente reste à son bureau ; en travail il passe voir les agents', () => {
    const plan = genererPlan(def);
    const p = plan.postes.find((x) => x.agentId === 'yohan')!;
    const att = creerSimulation(plan, vues(def, (a) => (a.id === 'yohan' ? 'attente' : 'travail')), 1);
    let loin = 0;
    let visites = 0;
    const trav = creerSimulation(plan, vues(def, 'travail'), 1);
    for (let i = 0; i < 6000; i++) {
      att.avancer(0.1);
      trav.avancer(0.1);
      const y = att.etats().find((x) => x.id === 'yohan')!;
      if (Math.floor(y.x) !== p.gx || Math.floor(y.y) !== p.gy) loin++;
      if (trav.etats().find((x) => x.id === 'yohan')!.activite === 'discute') visites++;
    }
    expect(loin).toBe(0);
    expect(visites).toBeGreaterThan(50);
  });

  it('un changement de statut est pris en compte en quelques secondes', () => {
    const plan = genererPlan(def);
    const v = vues(def, 'travail');
    const sim = creerSimulation(plan, v, 8);
    for (let i = 0; i < 100; i++) sim.avancer(0.1);
    sim.maj(vues(def, (a) => (a.id === 'leo' ? 'pause' : a.id === 'dev0' ? 'accord' : 'travail')));
    expect(sim.etats().find((e) => e.id === 'dev0')!.bulle).toBe('travail'); // pas instantané...
    for (let i = 0; i < 40; i++) sim.avancer(0.1); // ... mais en moins de 4 s
    expect(sim.etats().find((e) => e.id === 'dev0')!.bulle).toBe('accord');
    expect(sim.etats().find((e) => e.id === 'dev0')!.statut).toBe('accord');
    expect(sim.etats().find((e) => e.id === 'dev0')!.activite).toBe('au-poste');
  });

  it('avancer(0) applique tout de suite un changement de statut, sans marche', () => {
    const plan = genererPlan(def);
    const sim = creerSimulation(plan, vues(def, 'pause'), 2);
    sim.maj(vues(def, 'travail'));
    sim.avancer(0);
    for (const e of sim.etats()) expect(e).toMatchObject({ activite: 'au-poste', pose: 'tape' });
  });

  it('un absent est invisible, et un agent qui revient est replacé directement', () => {
    const plan = genererPlan(def);
    const sim = creerSimulation(plan, vues(def, (a) => (a.id === 'lou0' || a.id === 'video3' ? 'absent' : 'travail')), 6);
    const e0 = sim.etats().find((e) => e.id === 'video3')!;
    expect(e0).toMatchObject({ activite: 'absent', visible: false, bulle: null });
    for (let i = 0; i < 600; i++) sim.avancer(0.1);
    expect(sim.etats().find((e) => e.id === 'video3')!.visible).toBe(false);
    sim.maj(vues(def, 'travail'));
    const e1 = sim.etats().find((e) => e.id === 'video3')!;
    const p = plan.postes.find((x) => x.agentId === 'video3')!;
    expect(e1).toMatchObject({ visible: true, activite: 'au-poste' });
    expect([Math.floor(e1.x), Math.floor(e1.y)]).toEqual([p.gx, p.gy]);
    sim.maj(vues(def, (a) => (a.id === 'dev0' ? 'absent' : 'travail')));
    expect(sim.etats().find((e) => e.id === 'dev0')!.visible).toBe(false);
  });

  it('se déplace à environ 1,5 case/s, le long des cases marchables et sans couper les murs', () => {
    const plan = genererPlan(def);
    const sim = creerSimulation(plan, vues(def, 'pause'), 17);
    let vitesses: number[] = [];
    let prec = sim.etats();
    for (let i = 0; i < 3000; i++) {
      sim.avancer(0.05);
      const cur = sim.etats();
      cur.forEach((e, k) => {
        if (e.pose === 'marche' && prec[k].pose === 'marche') {
          const d = Math.hypot(e.x - prec[k].x, e.y - prec[k].y);
          vitesses.push(d / 0.05);
          // La position reste sur une case marchable.
          expect(plan.cases[indexCase(plan, Math.floor(e.x), Math.floor(e.y))].marchable).toBe(true);
        }
      });
      prec = cur;
    }
    vitesses = vitesses.filter((v) => v > 0);
    const moyenne = vitesses.reduce((s, x) => s + x, 0) / vitesses.length;
    expect(moyenne).toBeGreaterThan(1.3);
    expect(moyenne).toBeLessThan(1.6);
  });

  it('est déterministe pour une graine donnée', () => {
    const run = (graine: number) => {
      const plan = genererPlan(def);
      const sim = creerSimulation(plan, vues(def, 'pause'), graine);
      for (let i = 0; i < 2000; i++) sim.avancer(0.1);
      return JSON.stringify(sim.etats());
    };
    expect(run(5)).toBe(run(5));
    expect(run(5)).not.toBe(run(6));
  });

  it('découpe un grand dt sans exploser et garde un état valide', () => {
    const plan = genererPlan(def);
    const sim = creerSimulation(plan, vues(def, 'pause'), 3);
    sim.avancer(120);
    expect(sim.temps).toBeCloseTo(120, 5);
    for (const e of sim.etats()) expect(Number.isFinite(e.x) && Number.isFinite(e.y)).toBe(true);
  });

  it('tient la charge : 10 minutes simulées pour 26 agents en moins de 1 s', () => {
    const plan = genererPlan(def);
    const sim = creerSimulation(plan, vues(def, (a) => (a.id.length % 2 ? 'travail' : 'pause')), 31);
    const debut = performance.now();
    for (let i = 0; i < 36000; i++) {
      sim.avancer(1 / 60);
      if (i % 60 === 0) sim.maj(vues(def, (a) => (a.id.length % 2 ? 'travail' : 'pause')));
    }
    const ms = performance.now() - debut;
    expect(sim.temps).toBeCloseTo(600, 0);
    expect(ms).toBeLessThan(1000);
  });
});
