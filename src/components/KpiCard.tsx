import React from 'react';
import { LucideIcon } from 'lucide-react';

interface KpiCardProps {
  label: string;
  value: string | number;
  sublabel: string;
  icon: LucideIcon;
  cornerIcon?: LucideIcon;
  accent: 'blue' | 'amber' | 'emerald' | 'purple';
  sparkline: number[];
}

const ACCENT_STYLES = {
  blue: {
    cardClass: 'kpi-card-blue border-sky-300/25',
    iconColor: 'text-sky-300',
    cornerBg: 'border-sky-300/25 bg-sky-400/15 text-sky-200',
    stroke: '#60a5fa',
    fill: 'rgba(96, 165, 250, 0.16)',
    sub: 'text-sky-300',
  },
  amber: {
    cardClass: 'kpi-card-amber border-amber-300/25',
    iconColor: 'text-amber-300',
    cornerBg: 'border-amber-300/25 bg-amber-400/15 text-amber-200',
    stroke: '#fbbf24',
    fill: 'rgba(251, 191, 36, 0.14)',
    sub: 'text-amber-300',
  },
  emerald: {
    cardClass: 'kpi-card-emerald border-emerald-300/25',
    iconColor: 'text-emerald-300',
    cornerBg: 'border-emerald-300/25 bg-emerald-400/15 text-emerald-200',
    stroke: '#34d399',
    fill: 'rgba(52, 211, 153, 0.15)',
    sub: 'text-emerald-300',
  },
  purple: {
    cardClass: 'kpi-card-purple border-violet-300/25',
    iconColor: 'text-violet-300',
    cornerBg: 'border-violet-300/25 bg-violet-400/15 text-violet-200',
    stroke: '#c084fc',
    fill: 'rgba(192, 132, 252, 0.18)',
    sub: 'text-violet-300',
  },
} as const;

export function KpiCard({
  label,
  value,
  sublabel,
  icon: Icon,
  cornerIcon: CornerIcon,
  accent,
  sparkline,
}: KpiCardProps) {
  const style = ACCENT_STYLES[accent];
  const points = sparkline.length >= 2 ? sparkline : [2, 3, 2, 4, 3, 5];
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const w = 96;
  const h = 38;

  const coords = points.map((p, idx) => {
    const x = (idx / (points.length - 1)) * w;
    const y = h - 4 - ((p - min) / span) * (h - 10);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const linePath = `M ${coords.join(' L ')}`;
  const areaPath = `${linePath} L ${w},${h} L 0,${h} Z`;

  return (
    <div className={`rounded-2xl border p-5 backdrop-blur-xl transition-transform duration-150 hover:-translate-y-0.5 ${style.cardClass}`}>
      <div className="flex items-start justify-between gap-2">
        <Icon className={`h-5 w-5 ${style.iconColor}`} />
        {CornerIcon ? (
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-lg border ${style.cornerBg}`}
          >
            <CornerIcon className="h-3.5 w-3.5" />
          </span>
        ) : null}
      </div>

      <p className="mt-3.5 text-xs font-medium text-slate-300/85">{label}</p>
      <div className="mt-1 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tracking-tight text-white tabular-nums">
              {value}
            </span>
          </div>
          <p className={`mt-0.5 truncate text-[11px] font-medium ${style.sub}`}>
            {sublabel}
          </p>
        </div>

        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="h-9 w-24 shrink-0 overflow-visible"
          aria-hidden="true"
        >
          <path d={areaPath} fill={style.fill} />
          <path
            d={linePath}
            fill="none"
            stroke={style.stroke}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
}
