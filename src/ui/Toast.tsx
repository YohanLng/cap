import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';

export interface ToastOptions {
  message: string;
  tone?: 'success' | 'error' | 'info';
  /** Action secondaire, ex. « Annuler » après une suppression. */
  action?: { label: string; run: () => void };
  duration?: number;
  /** Retire d'abord les messages affichés (ex. verrouillage du coffre). */
  replace?: boolean;
}

interface ToastItem extends ToastOptions {
  id: number;
  leaving?: boolean;
}

const Ctx = createContext<(t: ToastOptions) => void>(() => {});

export function useToast() {
  return useContext(Ctx);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), 200);
  }, []);

  const show = useCallback(
    (t: ToastOptions) => {
      const id = ++seq.current;
      setItems((list) => [...(t.replace ? [] : list.slice(-2)), { ...t, id }]);
      setTimeout(() => dismiss(id), t.duration ?? (t.action ? 6000 : 3200));
    },
    [dismiss],
  );

  return (
    <Ctx.Provider value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast${t.tone === 'error' ? ' error' : ''}${t.leaving ? ' leaving' : ''}`}>
            {t.tone === 'error' ? (
              <AlertCircle className="toast-icon" aria-hidden="true" />
            ) : (
              <svg className="toast-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="10" fill="currentColor" opacity="0.18" />
                <path className="check-path" d="M7.5 12.5l3 3 6-6.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
            <span className="toast-text">{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  t.action!.run();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
