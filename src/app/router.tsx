import { useEffect, useState, type AnchorHTMLAttributes, type MouseEvent } from 'react';

/**
 * Routeur minimal basé sur l'historique du navigateur.
 * BASE = chemin de publication (« / » en local, « /<dépôt>/ » sur GitHub Pages).
 * Le rechargement d'une URL profonde fonctionne grâce à 404.html (copie de index.html).
 */
export const BASE = import.meta.env.BASE_URL;

export type Route = 'today' | 'budget' | 'agenda' | 'mails' | 'qg' | 'settings';

export const ROUTES: Record<Route, string> = {
  today: '',
  budget: 'budget',
  agenda: 'agenda',
  mails: 'mails',
  qg: 'qg',
  settings: 'parametres',
};

export function href(route: Route, query?: Record<string, string | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== '') qs.set(k, v);
  const s = qs.toString();
  return BASE + ROUTES[route] + (s ? `?${s}` : '');
}

export const VAULT_HREF = BASE + 'coffre/';

export function parseLocation(loc: Location = window.location): { route: Route; query: URLSearchParams } {
  let path = loc.pathname;
  if (path.startsWith(BASE)) path = path.slice(BASE.length);
  path = path.replace(/^\/+|\/+$/g, '');
  const route = (Object.entries(ROUTES).find(([, p]) => p === path)?.[0] as Route | undefined) ?? 'today';
  return { route, query: new URLSearchParams(loc.search) };
}

const listeners = new Set<() => void>();

export function navigate(to: string, opts: { replace?: boolean } = {}): void {
  if (to === window.location.pathname + window.location.search) return;
  if (opts.replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  listeners.forEach((fn) => fn());
}

/** Modifie seulement les paramètres de l'URL actuelle (ex. ouverture d'un panneau). */
export function setQuery(patch: Record<string, string | undefined>, opts: { replace?: boolean } = {}): void {
  const { route, query } = parseLocation();
  const next: Record<string, string | undefined> = Object.fromEntries(query.entries());
  Object.assign(next, patch);
  navigate(href(route, next), opts);
}

export function useLocation(): { route: Route; query: URLSearchParams } {
  const [loc, setLoc] = useState(() => parseLocation());
  useEffect(() => {
    const update = () => setLoc(parseLocation());
    listeners.add(update);
    window.addEventListener('popstate', update);
    return () => {
      listeners.delete(update);
      window.removeEventListener('popstate', update);
    };
  }, []);
  return loc;
}

/** Lien interne : navigation sans rechargement, comportement natif conservé (Ctrl+clic, etc.). */
export function Link({ to, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(to);
  };
  return <a href={to} onClick={handle} {...rest} />;
}
