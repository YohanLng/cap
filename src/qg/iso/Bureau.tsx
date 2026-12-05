/**
 * Bureau V2 — vue isométrique pixel art de l'open space (canvas 2D natif).
 * Le plan est généré une fois par composition d'équipe, la simulation une fois par plan ; les données réelles lui sont
 * transmises à chaque actualisation. Caméra : glisser, molette, pincement, boutons. Clic sur un agent : sa fiche.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LocateFixed, Minus, Plus } from 'lucide-react';
import { MOBILE, useMedia } from '../../lib/useMedia';
import type { AgentsData, AgentVue } from '../donnees';
import { REDUIT } from '../useFrame';
import { cadreDuPlan, deplacer, limiterVue, limiterZoom, vueCentree, versMonde, versPixel, zoomerSur, zoomInitial, ZOOM_MAX, ZOOM_MIN, type Vue } from './camera';
import { estDirecteur, genererPlan } from './plan';
import { resumeBureau, Scene, type OptionsImage } from './rendu';
import { creerSimulation } from './simulation';

const SEUIL_GLISSE = 6; // pixels CSS avant qu'un appui devienne un déplacement
const CIBLE_MINI = 30; // taille minimale (pixels CSS) de la zone sensible d'un agent

/** Accès de test : position écran d'un agent, zoom, temps d'une image. */
export interface DebugBureau {
  ecran(id: string): { x: number; y: number } | null;
  /** Centre la vue sur l'agent (aide de test). */
  centrer(id: string): void;
  zoom(): number;
  tempsImage(): number;
  images(): number;
}
declare global {
  interface Window {
    __qgBureau?: DebugBureau;
  }
}

function Bureau({ def, agents, choisi, onOpen }: { def: AgentsData; agents: AgentVue[]; choisi: string | null; onOpen: (id: string) => void }) {
  const mobile = useMedia(MOBILE);
  const reduit = useMedia(REDUIT);
  const [zoom, setZoom] = useState(0);

  // Plan : une seule génération par contenu d'équipe (pas à chaque actualisation des états).
  const cle = useMemo(() => JSON.stringify([def.poles, def.agents.map((a) => [a.id, a.prenom, a.pole, a.poste])]), [def]);
  const defRef = useRef(def);
  defRef.current = def;
  const agentsRef = useRef(agents);
  agentsRef.current = agents;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => genererPlan(defRef.current), [cle]);
  const sim = useMemo(() => creerSimulation(plan, agentsRef.current, Math.floor(Math.random() * 0x7fffffff)), [plan]);
  const scene = useMemo(() => {
    const d = defRef.current;
    const couleurs = new Map(d.agents.map((a) => [a.id, d.poles.find((p) => p.id === a.pole)?.couleur ?? '#6c757d']));
    return new Scene(plan, couleurs, new Map(d.agents.map((a) => [a.id, a.prenom])), new Set(d.agents.filter(estDirecteur).map((a) => a.id)));
  }, [plan]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cadreRef = useRef<HTMLDivElement>(null);
  const vueRef = useRef<Vue>({ zoom: 1, cx: 0, cy: 0 });
  const survolRef = useRef<string | null>(null);
  const choisiRef = useRef<string | null>(choisi);
  choisiRef.current = choisi;
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;
  const mobileRef = useRef(mobile);
  mobileRef.current = mobile;
  const actions = useRef({ zoomer: (_niveau: number) => {}, recentrer: () => {}, demander: () => {} });

  useEffect(() => {
    const canvas = canvasRef.current!;
    const cadreEl = cadreRef.current!;
    const ctx = canvas.getContext('2d', { alpha: false })!;
    const cadre = cadreDuPlan(plan);
    const taille = { l: 0, h: 0, dpr: 1 };
    const style = getComputedStyle(canvas);
    const opts: OptionsImage = { W: 0, H: 0, dpr: 1, zoom: 1, cx: 0, cy: 0, etats: [], temps: 0, reduit, survol: null, choisi: null, police: style.fontFamily || 'system-ui, sans-serif' };
    let initialise = false;
    let visibleEcran = true;
    let raf = 0;
    let dernier = 0;
    let imagesTotal = 0;
    let moyenne = 0;

    const publier = () => setZoom(vueRef.current.zoom);
    const recentrer = () => {
      vueRef.current = vueCentree(cadre, zoomInitial(taille.l, taille.h, cadre, mobileRef.current));
      publier();
    };

    const dessiner = () => {
      if (taille.l === 0) return;
      const t0 = performance.now();
      opts.reduit = reduit;
      opts.survol = survolRef.current;
      opts.choisi = choisiRef.current;
      opts.zoom = vueRef.current.zoom;
      opts.cx = vueRef.current.cx;
      opts.cy = vueRef.current.cy;
      opts.temps = sim.temps;
      opts.etats = sim.etats();
      scene.dessiner(ctx, opts);
      const ms = performance.now() - t0;
      moyenne = imagesTotal === 0 ? ms : moyenne * 0.95 + ms * 0.05;
      imagesTotal++;
    };

    const doitTourner = () => !reduit && visibleEcran && document.visibilityState === 'visible';
    const tick = (t: number) => {
      raf = 0;
      if (!doitTourner()) return;
      const dt = dernier ? Math.min((t - dernier) / 1000, 0.1) : 0;
      dernier = t;
      if (dt > 0) sim.avancer(dt);
      dessiner();
      raf = requestAnimationFrame(tick);
    };
    const demarrer = () => {
      if (raf) return;
      dernier = 0;
      raf = requestAnimationFrame(doitTourner() ? tick : () => ((raf = 0), dessiner()));
    };
    /** Demande une image : relance la boucle, ou dessine une fois si elle est à l'arrêt (mouvement réduit, onglet masqué). */
    const demander = () => {
      if (raf) return;
      demarrer();
    };

    const redimensionner = () => {
      const r = cadreEl.getBoundingClientRect();
      const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
      const l = Math.round(r.width);
      const h = Math.round(r.height);
      if (l === taille.l && h === taille.h && dpr === taille.dpr) return;
      taille.l = l;
      taille.h = h;
      taille.dpr = dpr;
      canvas.width = l * dpr;
      canvas.height = h * dpr;
      opts.W = canvas.width;
      opts.H = canvas.height;
      opts.dpr = dpr;
      if (!initialise && l > 0) {
        initialise = true;
        recentrer();
      }
      demander();
    };
    const ro = new ResizeObserver(redimensionner);
    ro.observe(cadreEl);
    redimensionner();

    const io = new IntersectionObserver((es) => {
      visibleEcran = es[es.length - 1]?.isIntersecting ?? true;
      if (visibleEcran) demander();
    });
    io.observe(cadreEl);
    const surVisibilite = () => document.visibilityState === 'visible' && demander();
    document.addEventListener('visibilitychange', surVisibilite);

    /* ---------- caméra ---------- */
    const zoomer = (niveau: number, px = taille.l / 2, py = taille.h / 2) => {
      if (limiterZoom(niveau) === vueRef.current.zoom) return;
      vueRef.current = zoomerSur(vueRef.current, niveau, px, py, taille.l, taille.h, cadre);
      publier();
      demander();
    };
    actions.current = {
      zoomer: (n) => zoomer(n),
      recentrer: () => {
        recentrer();
        demander();
      },
      demander,
    };

    const position = (e: { clientX: number; clientY: number }) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const trouver = (px: number, py: number): string | null => {
      const v = vueRef.current;
      const m = versMonde(v, px, py, taille.l, taille.h);
      return scene.trouver(m.x, m.y, CIBLE_MINI / v.zoom);
    };

    const pointeurs = new Map<number, { x: number; y: number }>();
    let depart = { x: 0, y: 0 };
    let deplace = false;
    let pince: { d0: number; z0: number } | null = null;
    const mesurePince = () => {
      const [a, b] = [...pointeurs.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    };

    const surAppui = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* pointeur déjà relâché : on suit quand même les événements du canvas */
      }
      pointeurs.set(e.pointerId, position(e));
      if (pointeurs.size === 1) {
        depart = position(e);
        deplace = false;
      } else if (pointeurs.size === 2) {
        deplace = true;
        pince = { d0: Math.max(1, mesurePince().d), z0: vueRef.current.zoom };
      }
    };
    const surMouvement = (e: PointerEvent) => {
      const p = position(e);
      const avant = pointeurs.get(e.pointerId);
      if (!avant) {
        // Survol (souris seulement) : curseur et étiquette.
        if (e.pointerType !== 'mouse') return;
        const id = trouver(p.x, p.y);
        if (id !== survolRef.current) {
          survolRef.current = id;
          canvas.style.cursor = id ? 'pointer' : 'grab';
          demander();
        }
        return;
      }
      if (pointeurs.size === 1) {
        if (!deplace && Math.hypot(p.x - depart.x, p.y - depart.y) > SEUIL_GLISSE) {
          deplace = true;
          survolRef.current = null;
          canvas.style.cursor = 'grabbing';
        }
        if (deplace) {
          vueRef.current = deplacer(vueRef.current, p.x - avant.x, p.y - avant.y, cadre);
          demander();
        }
        pointeurs.set(e.pointerId, p);
      } else if (pointeurs.size === 2 && pince) {
        const m0 = mesurePince();
        pointeurs.set(e.pointerId, p);
        const m1 = mesurePince();
        vueRef.current = deplacer(vueRef.current, m1.mx - m0.mx, m1.my - m0.my, cadre);
        zoomer(pince.z0 * (m1.d / pince.d0), m1.mx, m1.my);
        demander();
      }
    };
    const surRelache = (e: PointerEvent) => {
      if (!pointeurs.has(e.pointerId)) return;
      const p = position(e);
      const etaitSeul = pointeurs.size === 1;
      pointeurs.delete(e.pointerId);
      if (pointeurs.size < 2) pince = null;
      if (etaitSeul && !deplace && e.type === 'pointerup') {
        const id = trouver(p.x, p.y);
        if (id) onOpenRef.current(id);
      }
      if (pointeurs.size === 0) canvas.style.cursor = survolRef.current ? 'pointer' : 'grab';
      else deplace = true; // le doigt restant ne doit pas déclencher un clic
    };
    const surSortie = () => {
      if (survolRef.current) {
        survolRef.current = null;
        demander();
      }
    };

    // Molette : un cran = un palier. Les petits deltas (pavé tactile, pincement) s'additionnent ; une pause entre deux paliers
    // évite d'enchaîner ×1 → ×6 d'un seul geste.
    let cumul = 0;
    let dernierEvt = 0;
    let dernierPalier = 0;
    const surMolette = (e: WheelEvent) => {
      e.preventDefault();
      const unite = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
      const maintenant = performance.now();
      if (maintenant - dernierEvt > 250) cumul = 0;
      dernierEvt = maintenant;
      cumul += e.deltaY * unite * (e.ctrlKey ? 8 : 1);
      if (Math.abs(cumul) < 40 || maintenant - dernierPalier < 130) return;
      const p = position(e);
      zoomer(vueRef.current.zoom + (cumul < 0 ? 1 : -1), p.x, p.y);
      cumul = 0;
      dernierPalier = maintenant;
    };

    canvas.addEventListener('pointerdown', surAppui);
    canvas.addEventListener('pointermove', surMouvement);
    canvas.addEventListener('pointerup', surRelache);
    canvas.addEventListener('pointercancel', surRelache);
    canvas.addEventListener('pointerleave', surSortie);
    canvas.addEventListener('wheel', surMolette, { passive: false });

    window.__qgBureau = {
      ecran(id) {
        const m = scene.positionMonde(id);
        if (!m) return null;
        const p = versPixel(vueRef.current, m.x, m.y, taille.l, taille.h);
        const r = canvas.getBoundingClientRect();
        return { x: r.left + p.x, y: r.top + p.y };
      },
      centrer(id) {
        const m = scene.positionMonde(id);
        if (!m) return;
        vueRef.current = limiterVue({ ...vueRef.current, cx: m.x, cy: m.y }, cadre);
        demander();
      },
      zoom: () => vueRef.current.zoom,
      tempsImage: () => moyenne,
      images: () => imagesTotal,
    };

    if (reduit) sim.avancer(0);
    demander();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', surVisibilite);
      canvas.removeEventListener('pointerdown', surAppui);
      canvas.removeEventListener('pointermove', surMouvement);
      canvas.removeEventListener('pointerup', surRelache);
      canvas.removeEventListener('pointercancel', surRelache);
      canvas.removeEventListener('pointerleave', surSortie);
      canvas.removeEventListener('wheel', surMolette);
      delete window.__qgBureau;
    };
  }, [plan, sim, scene, reduit]);

  // Chaque actualisation des données : la simulation décide des déplacements. Mouvement réduit : placement immédiat.
  useEffect(() => {
    sim.maj(agents);
    if (reduit) {
      sim.avancer(0);
      actions.current.demander();
    }
  }, [sim, agents, reduit]);

  // Changement de sélection : redessiner (utile quand la boucle est à l'arrêt).
  useEffect(() => actions.current.demander(), [choisi]);

  const resume = useMemo(() => resumeBureau(agents), [agents]);
  const monter = useCallback(() => actions.current.zoomer(vueRef.current.zoom + 1), []);
  const descendre = useCallback(() => actions.current.zoomer(vueRef.current.zoom - 1), []);
  const recentrer = useCallback(() => actions.current.recentrer(), []);

  return (
    <div className="qg-bureau" ref={cadreRef}>
      <canvas ref={canvasRef} className="qg-bureau-toile" role="img" aria-label={resume} data-zoom={zoom} />
      <div className="qg-bureau-outils" role="group" aria-label="Caméra du bureau">
        <button type="button" onClick={monter} disabled={zoom >= ZOOM_MAX} aria-label="Zoom avant" title="Zoom avant">
          <Plus aria-hidden="true" />
        </button>
        <button type="button" onClick={descendre} disabled={zoom <= ZOOM_MIN} aria-label="Zoom arrière" title="Zoom arrière">
          <Minus aria-hidden="true" />
        </button>
        <button type="button" onClick={recentrer} aria-label="Recentrer" title="Recentrer">
          <LocateFixed aria-hidden="true" />
        </button>
      </div>
      <span className="qg-bureau-zoom" aria-hidden="true">
        ×{zoom}
      </span>
    </div>
  );
}

export default memo(Bureau);
