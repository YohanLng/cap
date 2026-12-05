export type ThemePref = 'auto' | 'light' | 'dark';

const KEY = 'cap.theme';

/** Préférence de thème : copie en localStorage pour l'appliquer dès le chargement (et sur la page du coffre). */
export function applyTheme(pref: ThemePref): void {
  const root = document.documentElement;
  if (pref === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', pref);
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    /* navigation privée : sans conséquence */
  }
  // Auto : chaque balise garde sa couleur (le navigateur choisit selon l'appareil) ; sinon le réglage de Cap prime sur les deux.
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    const media = m.getAttribute('media') ?? '';
    const dark = pref === 'auto' ? media.includes('dark') : pref === 'dark';
    m.setAttribute('content', dark ? '#0a0a0f' : '#e9e9ee');
  });
}

export function storedTheme(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark' || v === 'auto') return v;
  } catch {
    /* ignoré */
  }
  return 'auto';
}
