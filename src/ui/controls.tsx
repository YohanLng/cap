import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** Contrôle segmenté : la pastille glisse vers l'option choisie. */
export function Segmented<T extends string>({ value, options, onChange, label, full }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string; full?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (el) setThumb({ x: el.offsetLeft - 3, w: el.offsetWidth });
  }, [value, options.length]);
  return (
    <div ref={ref} className={`segmented${full ? ' full' : ''}`} role="group" aria-label={label}>
      {thumb && <span className="seg-thumb" style={{ width: thumb.w, transform: `translateX(${thumb.x}px)` }} aria-hidden="true" />}
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: (id: string, describedBy?: string) => ReactNode; className?: string }) {
  const id = useId();
  const hintId = hint || error ? `${id}-hint` : undefined;
  return (
    <div className={`field ${className ?? ''}`}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {children(id, hintId)}
      {error ? (
        <span className="field-error" id={hintId}>
          {error}
        </span>
      ) : hint ? (
        <span className="field-hint" id={hintId}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action, compact }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={`empty${compact ? ' compact' : ''}`}>
      <div className="empty-icon" aria-hidden="true">
        <Icon />
      </div>
      <p className="empty-title">{title}</p>
      {children && <p className="small">{children}</p>}
      {action}
    </div>
  );
}

export function Banner({ tone = 'info', icon: Icon, title, children, actions }: { tone?: 'info' | 'warning' | 'error' | 'now'; icon: LucideIcon; title: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className={`banner ${tone}`} role={tone === 'error' ? 'alert' : undefined}>
      <Icon aria-hidden="true" />
      <div className="banner-body">
        <span className="banner-title">{title}</span>
        {children && <span className="small">{children}</span>}
        {actions && <div className="banner-actions">{actions}</div>}
      </div>
    </div>
  );
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="stack-sm" aria-busy="true" aria-label="Chargement">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton" style={{ height: 44, width: `${100 - i * 12}%` }} />
      ))}
    </div>
  );
}

export function PanelHead({ icon: Icon, title, action, id }: { icon?: LucideIcon; title: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="panel-head">
      <h2 className="panel-title" id={id}>
        {Icon && <Icon aria-hidden="true" />}
        {title}
      </h2>
      {action}
    </div>
  );
}
