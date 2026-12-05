import { describe, expect, it } from 'vitest';
import { cadreDuPlan, deplacer, limiterVue, limiterZoom, vueCentree, versMonde, versPixel, zoomerSur, zoomInitial, ZOOM_MAX, ZOOM_MIN } from '../src/qg/iso/camera';

const cadre = cadreDuPlan({ largeur: 30, hauteur: 22 });

describe('caméra du bureau', () => {
  it('le cadre englobe toute la plateforme', () => {
    expect(cadre.minX).toBeLessThan(-22 * 16);
    expect(cadre.maxX).toBeGreaterThan(30 * 16);
    expect(cadre.maxY).toBeGreaterThan((30 + 22) * 8);
    expect(cadre.minY).toBeLessThan(-14); // murs et têtes au nord
  });

  it('zoom de départ entier : le plus grand qui montre tout, plafonné (×4 PC, ×2 téléphone), jamais sous ×1', () => {
    const lc = cadre.maxX - cadre.minX;
    const hc = cadre.maxY - cadre.minY;
    expect(zoomInitial(lc * 2.5, hc * 2.5, cadre, false)).toBe(2);
    expect(zoomInitial(lc * 9, hc * 9, cadre, false)).toBe(4);
    expect(zoomInitial(lc * 9, hc * 9, cadre, true)).toBe(2);
    expect(zoomInitial(lc * 1.2, hc * 3, cadre, false)).toBe(1);
    expect(zoomInitial(390, 500, cadre, true)).toBe(1); // trop étroit : ×1, on déplace au doigt
    expect(zoomInitial(lc * 3, hc * 1.4, cadre, false)).toBe(1); // la hauteur limite aussi
  });

  it('paliers entiers de ×1 à ×6', () => {
    expect(limiterZoom(0)).toBe(ZOOM_MIN);
    expect(limiterZoom(2.4)).toBe(2);
    expect(limiterZoom(2.6)).toBe(3);
    expect(limiterZoom(40)).toBe(ZOOM_MAX);
    expect(limiterZoom(Number.NaN)).toBeGreaterThanOrEqual(ZOOM_MIN);
  });

  it('vue centrée : le centre du cadre est au milieu du canvas', () => {
    const v = vueCentree(cadre, 2);
    const p = versPixel(v, (cadre.minX + cadre.maxX) / 2, (cadre.minY + cadre.maxY) / 2, 800, 600);
    expect(p).toEqual({ x: 400, y: 300 });
  });

  it('versMonde et versPixel sont réciproques', () => {
    const v = { zoom: 3, cx: 12, cy: -7 };
    const m = versMonde(v, 123, 45, 700, 500);
    const p = versPixel(v, m.x, m.y, 700, 500);
    expect(p.x).toBeCloseTo(123);
    expect(p.y).toBeCloseTo(45);
  });

  it('le zoom garde fixe le point sous le pointeur', () => {
    const v = vueCentree(cadre, 1);
    const avant = versMonde(v, 600, 200, 900, 600);
    const apres = zoomerSur(v, 4, 600, 200, 900, 600, cadre);
    expect(apres.zoom).toBe(4);
    const m = versMonde(apres, 600, 200, 900, 600);
    expect(m.x).toBeCloseTo(avant.x);
    expect(m.y).toBeCloseTo(avant.y);
  });

  it('le glisser déplace dans le sens du doigt, et on ne perd pas la plateforme', () => {
    const v = vueCentree(cadre, 2);
    const d = deplacer(v, 100, 40, cadre);
    expect(d.cx).toBeCloseTo(v.cx - 50);
    expect(d.cy).toBeCloseTo(v.cy - 20);
    const loin = deplacer(v, -1e6, 1e6, cadre);
    expect(loin.cx).toBe(cadre.maxX);
    expect(loin.cy).toBe(cadre.minY);
    expect(limiterVue({ zoom: 3, cx: 0, cy: 0 }, cadre)).toEqual({ zoom: 3, cx: 0, cy: 0 });
  });
});
