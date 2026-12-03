import { useLayoutEffect, useRef, useState } from 'react';
import { formatEuros, formatMonth, formatMonthShort } from '../lib/format';
import type { CategoryTotal, MonthBar } from './summary';

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Arrondit l'échelle à une valeur « ronde » pour des graduations lisibles. */
function niceMax(v: number): number {
  if (v <= 0) return 100_00;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / exp;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * exp;
}

const HATCH = (id: string, color: string) => (
  <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="6" height="6" fill={color} opacity="0.22" />
    <line x1="0" y1="0" x2="0" y2="6" stroke={color} strokeWidth="2.5" />
  </pattern>
);

/** Évolution mensuelle : revenus et dépenses côte à côte ; plein = confirmé, hachuré = prévu. */
export function MonthlyChart({ data, current }: { data: MonthBar[]; current: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const height = 220;
  const pad = { l: 48, r: 8, t: 12, b: 28 };
  const max = niceMax(Math.max(...data.map((d) => Math.max(d.incomeConfirmed + d.incomePlanned, d.expenseConfirmed + d.expensePlanned))));
  const plotW = width - pad.l - pad.r;
  const plotH = height - pad.t - pad.b;
  const group = plotW / data.length;
  const barW = Math.min(26, (group - 14) / 2);
  const y = (v: number) => pad.t + plotH - (v / max) * plotH;
  const ticks = [0, 0.5, 1].map((k) => k * max);

  const bar = (x: number, conf: number, plan: number, color: string, hatch: string) => {
    const top = y(conf + plan);
    const mid = y(conf);
    const base = y(0);
    return (
      <g>
        {plan > 0 && <path d={roundedTop(x, top, barW, mid - top - (conf > 0 ? 2 : 0), conf > 0 ? 0 : 4)} fill={`url(#${hatch})`} />}
        {conf > 0 && <path d={roundedTop(x, mid, barW, base - mid, plan > 0 ? 0 : 4)} fill={color} />}
      </g>
    );
  };

  const h = hover !== null ? data[hover] : null;
  return (
    <div ref={ref} className="chart" onMouseLeave={() => setHover(null)}>
      <svg width={width} height={height} role="img" aria-label={`Revenus et dépenses des ${data.length} derniers mois. Détail dans le tableau.`}>
        <defs>
          {HATCH('hatch-in', 'var(--chart-in)')}
          {HATCH('hatch-out', 'var(--chart-out)')}
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} className="chart-grid" />
            <text x={pad.l - 8} y={y(t)} className="chart-axis" textAnchor="end" dominantBaseline="middle">
              {formatEuros(t, { round: true }).replace(/\s?€/, '')}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const gx = pad.l + i * group + group / 2;
          return (
            <g key={d.month} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
              <rect x={gx - group / 2} y={pad.t} width={group} height={plotH} fill={hover === i ? 'var(--surface-3)' : 'transparent'} opacity={0.6} rx="6" />
              {bar(gx - barW - 1, d.incomeConfirmed, d.incomePlanned, 'var(--chart-in)', 'hatch-in')}
              {bar(gx + 1, d.expenseConfirmed, d.expensePlanned, 'var(--chart-out)', 'hatch-out')}
              <text x={gx} y={height - 8} textAnchor="middle" className={`chart-axis${d.month === current ? ' strong' : ''}`}>
                {formatMonthShort(d.month)}
              </text>
            </g>
          );
        })}
      </svg>
      {h && (
        <div className="chart-tip" style={{ left: Math.min(Math.max(pad.l + hover! * group + group / 2, 90), width - 90) }} role="presentation">
          <strong>{formatMonth(h.month)}</strong>
          <span>
            <i className="sw" style={{ background: 'var(--chart-in)' }} /> Revenus {formatEuros(h.incomeConfirmed + h.incomePlanned, { round: true })}
            {h.incomePlanned > 0 && <em> dont {formatEuros(h.incomePlanned, { round: true })} prévus</em>}
          </span>
          <span>
            <i className="sw" style={{ background: 'var(--chart-out)' }} /> Dépenses {formatEuros(h.expenseConfirmed + h.expensePlanned, { round: true })}
            {h.expensePlanned > 0 && <em> dont {formatEuros(h.expensePlanned, { round: true })} prévues</em>}
          </span>
        </div>
      )}
    </div>
  );
}

function roundedTop(x: number, yTop: number, w: number, h: number, r: number): string {
  if (h <= 0) return '';
  const rr = Math.min(r, h, w / 2);
  return `M${x},${yTop + h} V${yTop + rr} Q${x},${yTop} ${x + rr},${yTop} H${x + w - rr} Q${x + w},${yTop} ${x + w},${yTop + rr} V${yTop + h} Z`;
}

/** Dépenses par catégorie : barres horizontales étiquetées, montant à droite. */
export function CategoryChart({ data }: { data: CategoryTotal[] }) {
  const max = Math.max(1, ...data.map((d) => d.total));
  return (
    <ul className="cat-chart" aria-label="Dépenses du mois par catégorie">
      {data.map((d) => (
        <li key={d.id} className="cat-chart-row">
          <span className="cat-chart-label">{d.label}</span>
          <span className="cat-chart-track" aria-hidden="true">
            <span className="cat-chart-conf" style={{ width: `${(d.confirmed / max) * 100}%` }} />
            <span className="cat-chart-plan" style={{ width: `${(d.planned / max) * 100}%` }} />
          </span>
          <span className="cat-chart-value num">
            {formatEuros(d.total, { round: true })}
            <span className="sr-only">{d.planned ? `, dont ${formatEuros(d.planned, { round: true })} prévus` : ''}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
