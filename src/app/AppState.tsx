import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { all, getSettings } from '../lib/db';
import { useLive } from '../lib/useLive';
import type { SettingsData } from '../lib/types';
import { applyTheme } from '../lib/theme';
import { connectGoogle, currentToken, disconnectGoogle, getAuthState, onAuthChange, type AuthState } from '../agenda/googleAuth';
import { createGoogleCalendarApi } from '../agenda/googleApi';
import { syncNow, type SyncReport } from '../agenda/sync';
import { updateSettings } from '../lib/db';
import { ensureRecurringOccurrences } from '../budget/actions';

interface AppState {
  settings: SettingsData | undefined;
  auth: AuthState;
  syncing: boolean;
  lastReport?: SyncReport;
  pendingCount: number;
  conflictCount: number;
  pendingSuggestions: number;
  connect: () => Promise<void>;
  disconnect: () => void;
  sync: () => Promise<SyncReport | undefined>;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('AppStateProvider manquant');
  return v;
}

const api = createGoogleCalendarApi(currentToken);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const settings = useLive(getSettings, ['kv']);
  const counts = useLive(
    async () => {
      const [outbox, conflicts, suggestions] = await Promise.all([all('outbox'), all('conflicts'), all('suggestions')]);
      return { pending: outbox.length, conflicts: conflicts.length, suggestions: suggestions.filter((s) => s.status === 'pending').length };
    },
    ['outbox', 'conflicts', 'suggestions'],
  );
  const [auth, setAuth] = useState<AuthState>(getAuthState());
  const [syncing, setSyncing] = useState(false);
  const [lastReport, setLastReport] = useState<SyncReport>();
  const syncingRef = useRef(false);

  useEffect(() => onAuthChange(setAuth), []);
  useEffect(() => {
    if (settings) applyTheme(settings.theme);
  }, [settings?.theme]);
  useEffect(() => {
    ensureRecurringOccurrences().catch(console.error);
  }, []);

  const sync = useCallback(async () => {
    if (syncingRef.current || getAuthState() !== 'connected') return undefined;
    syncingRef.current = true;
    setSyncing(true);
    try {
      const r = await syncNow(api);
      setLastReport(r);
      if (r.authRequired) setAuth('expired');
      return r;
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, []);

  const connect = useCallback(async () => {
    const s = await getSettings();
    await connectGoogle(s.googleClientId, !!s.googleConnectedOnce);
    await updateSettings({ googleConnectedOnce: true });
    await sync();
  }, [sync]);

  const disconnect = useCallback(() => {
    disconnectGoogle();
    updateSettings({ googleConnectedOnce: false });
  }, []);

  // Synchronisation au retour sur l'onglet et toutes les 5 minutes tant que le jeton est valide.
  useEffect(() => {
    if (auth !== 'connected') return;
    const onFocus = () => document.visibilityState === 'visible' && sync();
    document.addEventListener('visibilitychange', onFocus);
    const t = setInterval(() => sync(), 5 * 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onFocus);
      clearInterval(t);
    };
  }, [auth, sync]);

  const value = useMemo<AppState>(
    () => ({
      settings,
      auth,
      syncing,
      lastReport,
      pendingCount: counts?.pending ?? 0,
      conflictCount: counts?.conflicts ?? 0,
      pendingSuggestions: counts?.suggestions ?? 0,
      connect,
      disconnect,
      sync,
    }),
    [settings, auth, syncing, lastReport, counts, connect, disconnect, sync],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
