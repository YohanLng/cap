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
  const meta = document.querySelector('meta[name="theme-color"]');
  const dark = pref === 'dark' || (pref === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  meta?.setAttribute('content', dark ? '#0f1412' : '#eceee9');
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
