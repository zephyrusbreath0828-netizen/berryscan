/** 軽量 SVG チャート（外部依存なし） */
import clsx from 'clsx';
import type { VarietyAverage } from '../lib/stats';

type Point = { date: string; value: number; label: string; id?: string };

export function TrendChart({ points, height = 200 }: { points: Point[]; height?: number }) {
  if (!points.length) return <p className="py-8 text-center text-[12px] text-ink-400">データがありません</p>;
  const w = 640;
  const h = height;
  const pad = { l: 34, r: 12, t: 12, b: 24 };
  const xs = points.map((p) => new Date(`${p.date}T00:00:00`).getTime());
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const spanX = maxX - minX || 1;
  const scaleX = (t: number) => pad.l + ((t - minX) / spanX) * (w - pad.l - pad.r);
  const scaleY = (v: number) => pad.t + (1 - v / 100) * (h - pad.t - pad.b);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${scaleX(xs[i]).toFixed(1)},${scaleY(p.value).toFixed(1)}`).join(' ');
  const area = `${path} L${scaleX(xs[xs.length - 1]).toFixed(1)},${h - pad.b} L${scaleX(xs[0]).toFixed(1)},${h - pad.b} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label="時系列推移">
      {[0, 20, 40, 60, 80, 100].map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={w - pad.r} y1={scaleY(v)} y2={scaleY(v)} stroke="#eeeef0" strokeWidth={1} />
          <text x={pad.l - 6} y={scaleY(v) + 3} textAnchor="end" fontSize={9} fill="#a1a1aa">
            {v}
          </text>
        </g>
      ))}
      <path d={area} fill="url(#trendGrad)" opacity={0.35} />
      <defs>
        <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e11d48" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#e11d48" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={path} fill="none" stroke="#e11d48" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => (
        <circle key={`${p.id ?? p.date}-${i}`} cx={scaleX(xs[i])} cy={scaleY(p.value)} r={3.2} fill="#fff" stroke="#e11d48" strokeWidth={1.8}>
          <title>{`${p.label}｜${p.date}｜${p.value.toFixed(1)}`}</title>
        </circle>
      ))}
      {points.length <= 12 &&
        points.map((p, i) => (
          <text key={`t-${i}`} x={scaleX(xs[i])} y={h - 8} fontSize={8.5} fill="#a1a1aa" textAnchor="middle">
            {p.date.slice(5)}
          </text>
        ))}
    </svg>
  );
}

export function VarietyBars({ items, max = 100 }: { items: VarietyAverage[]; max?: number }) {
  if (!items.length) return <p className="py-8 text-center text-[12px] text-ink-400">データがありません</p>;
  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div key={item.variety}>
          <div className="flex items-baseline justify-between text-[12px]">
            <span className="font-medium text-ink-800">
              {item.variety} <span className="text-[10.5px] font-normal text-ink-400">n={item.count}</span>
            </span>
            <span className="num font-semibold text-ink-900">{item.mean.toFixed(1)}</span>
          </div>
          <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-ink-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-berry-300 to-berry-600 transition-all"
              style={{ width: `${Math.max(2, Math.min(100, (item.mean / max) * 100))}%` }}
            />
          </div>
          <p className="mt-1 text-[10px] text-ink-400">
            最小 {item.min.toFixed(1)} / 最大 {item.max.toFixed(1)}
          </p>
        </div>
      ))}
    </div>
  );
}

export function Histogram({ bins }: { bins: { label: string; from: number; to: number; count: number }[] }) {
  const max = Math.max(1, ...bins.map((b) => b.count));
  return (
    <div className="flex h-40 items-end gap-1.5">
      {bins.map((b) => (
        <div key={b.label} className="flex flex-1 flex-col items-center gap-1">
          <span className="num text-[10px] text-ink-500">{b.count || ''}</span>
          <div
            className={clsx('w-full rounded-t-md', b.from >= 60 ? 'bg-berry-500' : b.from >= 40 ? 'bg-berry-400' : 'bg-berry-200')}
            style={{ height: `${(b.count / max) * 100}%`, minHeight: b.count ? 4 : 0 }}
            title={`${b.label}: ${b.count}件`}
          />
          <span className="text-[9px] text-ink-400">{b.label}</span>
        </div>
      ))}
    </div>
  );
}

export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const w = 120;
  const h = 32;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const d = values
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${(i / (values.length - 1)) * w},${h - ((v - min) / span) * (h - 4) - 2}`)
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={clsx('h-8 w-28', className)} aria-hidden>
      <path d={d} fill="none" stroke="#e11d48" strokeWidth={1.6} strokeLinecap="round" />
    </svg>
  );
}
