/**
 * Autorisation Google pour un site statique : Google Identity Services, « modèle par jeton »
 * (token client). Aucun secret client, aucun serveur. Le jeton d'accès (valable ~1 h)
 * reste uniquement en mémoire : il disparaît à la fermeture de l'onglet.
 *
 * Le script Google n'est chargé qu'au moment où l'on se connecte, et jamais sur la page du coffre.
 */

import { AuthRequiredError } from './googleApi';

export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  // Lecture seule : sert uniquement à importer les brouillons « [Cap] bilan » déposés par Claude.
  'https://www.googleapis.com/auth/gmail.readonly',
];

const GIS_SRC = 'https://accounts.google.com/gsi/client';

export type AuthState = 'disconnected' | 'connecting' | 'connected' | 'expired';

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(config: {
            client_id: string;
            scope: string;
            callback: (r: TokenResponse) => void;
            error_callback?: (e: { type: string; message?: string }) => void;
          }): TokenClient;
          revoke(token: string, done?: () => void): void;
        };
      };
    };
  }
}

let token: string | null = null;
let expiresAt = 0;
let state: AuthState = 'disconnected';
const listeners = new Set<(s: AuthState) => void>();

function setState(s: AuthState) {
  state = s;
  listeners.forEach((fn) => fn(s));
}

export function getAuthState(): AuthState {
  if (state === 'connected' && Date.now() > expiresAt) setState('expired');
  return state;
}

export function onAuthChange(fn: (s: AuthState) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Jeton valide ou erreur : utilisé par le client d'API. */
export function currentToken(): string {
  if (!token || Date.now() > expiresAt - 30_000) {
    if (state === 'connected') setState('expired');
    throw new AuthRequiredError();
  }
  return token;
}

let gisPromise: Promise<void> | null = null;

export function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!gisPromise) {
    gisPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = GIS_SRC;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        gisPromise = null;
        reject(new Error('Impossible de charger le service de connexion Google (hors ligne ?)'));
      };
      document.head.appendChild(s);
    });
  }
  return gisPromise;
}

/**
 * Ouvre la fenêtre Google (doit être appelé suite à un clic).
 * Avec `silent`, Google ne redemande pas le consentement s'il a déjà été donné.
 */
export async function connectGoogle(clientId: string, silent = false): Promise<void> {
  if (!clientId) throw new Error('Renseignez d’abord l’identifiant client OAuth dans Paramètres.');
  setState('connecting');
  try {
    await loadGis();
  } catch (e) {
    setState(token ? 'expired' : 'disconnected');
    throw e;
  }
  await new Promise<void>((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_SCOPES.join(' '),
      callback: (r) => {
        if (r.error || !r.access_token) {
          setState(token ? 'expired' : 'disconnected');
          reject(new Error(r.error_description || r.error || 'Autorisation refusée'));
          return;
        }
        token = r.access_token;
        expiresAt = Date.now() + (r.expires_in ?? 3600) * 1000;
        setState('connected');
        resolve();
      },
      error_callback: (e) => {
        setState(token ? 'expired' : 'disconnected');
        reject(new Error(e.type === 'popup_closed' ? 'Fenêtre Google fermée avant la fin' : e.message || 'Connexion interrompue'));
      },
    });
    client.requestAccessToken({ prompt: silent ? '' : 'consent' });
  });
}

export function disconnectGoogle(): void {
  if (token && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(token);
  token = null;
  expiresAt = 0;
  setState('disconnected');
}
