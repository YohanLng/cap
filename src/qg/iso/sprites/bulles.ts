/** Bulles d'état au-dessus des têtes (petites, lisibles à ×3). L'ancre est la pointe de la bulle. */
import type { ImagePixels } from '../contrat';
import { Toile, versImage } from './outils';

type Bulle = 'travail' | 'cafe' | 'attente' | 'accord' | 'discute';
const L = 15;
const H = 16;
const OUT = '#2a2535';
const FOND = '#fbf8ff';
const OMBRE = '#d8d2e6';

/** Cadre arrondi de 15×12 + pointe, origine = pointe (x = 7, y = bas de la pointe). */
function cadre(t: Toile, fond = FOND, bord = OUT): void {
  // corps 15×11 (y = -15 … -5), coins coupés
  for (let y = -15; y <= -5; y++) {
    for (let x = -7; x <= 7; x++) {
      const bordX = x === -7 || x === 7;
      const bordY = y === -15 || y === -5;
      const coin = bordX && bordY;
      if (coin) continue;
      t.p(x, y, bordX || bordY ? bord : y === -6 ? OMBRE : fond);
    }
  }
  // pointe (triangle de 3 rangées)
  for (let x = -2; x <= 2; x++) t.p(x, -4, x === -2 || x === 2 ? bord : fond);
  t.p(-1, -3, bord);
  t.p(0, -3, fond);
  t.p(1, -3, bord);
  t.p(0, -2, bord);
}

export function spriteBulleImpl(type: Bulle, frame: number): ImagePixels {
  const f = ((Math.trunc(frame) % 4) + 4) % 4;
  const t = new Toile(L, H, 7, 15);
  if (type === 'accord') {
    cadre(t, f % 2 === 0 ? '#ffe27a' : '#fff0b0', '#7a5a00');
    const c = '#d4232d';
    t.rect(-1, -13, 2, 5, c); // barre du « ! »
    t.rect(-1, -7, 2, 1, c); // point (y = -7 : au-dessus du bas du cadre)
  } else if (type === 'attente') {
    cadre(t);
    const n = f % 4; // points qui apparaissent : 1, 2, 3, 3
    const nb = n === 0 ? 1 : n === 1 ? 2 : 3;
    for (let i = 0; i < 3; i++) t.rect(-4 + i * 4, -10, 2, 2, i < nb ? '#7a4fd0' : '#d2c8ea');
  } else if (type === 'travail') {
    cadre(t);
    // petit écran avec des lignes de code qui défilent
    t.rect(-4, -13, 9, 6, '#2c3350');
    const lignes = [0, 1, 2];
    lignes.forEach((i) => {
      const w = 2 + ((i + f) % 3) * 2;
      t.rect(-3, -12 + i * 2, Math.min(w, 7), 1, i === (f % 3) ? '#8fd3ff' : '#6e8bd6');
    });
  } else if (type === 'cafe') {
    cadre(t);
    // tasse + vapeur
    t.rect(-3, -9, 6, 3, '#8a5a2b');
    t.rect(-3, -9, 6, 1, '#c9a074');
    t.p(3, -8, '#8a5a2b');
    t.p(4, -8, '#8a5a2b');
    t.p(4, -7, '#8a5a2b');
    const v = f % 2;
    t.p(-1 + v, -13, '#b8b2c8');
    t.p(-1 + v, -12, '#b8b2c8');
    t.p(1 - v, -12, '#b8b2c8');
    t.p(1 - v, -11, '#b8b2c8');
  } else {
    cadre(t);
    // deux traits de parole qui s'alternent
    const a = f % 2 === 0;
    t.rect(-5, -13, a ? 8 : 5, 1, '#7a4fd0');
    t.rect(-5, -11, a ? 5 : 8, 1, '#a99bd6');
    t.rect(-5, -9, a ? 7 : 4, 1, '#7a4fd0');
  }
  return versImage(t);
}
