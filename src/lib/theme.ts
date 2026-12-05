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
  // Les deux balises (clair / sombre) reçoivent la même couleur : le réglage de Cap prime sur celui de l'appareil.
  const dark = pref === 'dark' || (pref === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#0a0a0f' : '#e9e9ee'));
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
