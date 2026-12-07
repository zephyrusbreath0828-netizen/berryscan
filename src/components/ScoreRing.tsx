import clsx from 'clsx';
import { SCORE_BANDS, type ScoreBandKey } from '../types';

/** ブランドマーク（イチゴ断面の抽象化） */
export function StrawberryMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={clsx('shrink-0', className)} role="img" aria-label="果肉色アナライザー">
      <defs>
        <linearGradient id="fca-berry" x1="10" y1="8" x2="38" y2="42" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fb7185" />
          <stop offset="0.55" stopColor="#e11d48" />
          <stop offset="1" stopColor="#9f1239" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill="url(#fca-berry)" />
      <path
        d="M24 12.5c6.9 0 12 3.9 12 9.6 0 8.1-7.2 14.4-12 16.4-4.8-2-12-8.3-12-16.4 0-5.7 5.1-9.6 12-9.6Z"
        fill="#fff"
        fillOpacity="0.94"
      />
      <path d="M24 12.5c-2.9 0-5.5.7-7.5 1.9 2 2 4.5 3.1 7.5 3.1s5.5-1.1 7.5-3.1c-2-1.2-4.6-1.9-7.5-1.9Z" fill="#fff" />
      <path d="M24 13.4c-1-2.4-2.9-4-5.7-4.6 2.4 0 4.3.6 5.7 1.9 1.4-1.3 3.3-1.9 5.7-1.9-2.8.6-4.7 2.2-5.7 4.6Z" fill="#fff" fillOpacity="0.85" />
      <ellipse cx="24" cy="27.5" rx="7.6" ry="8.4" fill="#e11d48" fillOpacity="0.16" />
      <ellipse cx="21.2" cy="24.8" rx="2.2" ry="1.4" fill="#fff" fillOpacity="0.55" transform="rotate(-28 21.2 24.8)" />
    </svg>
  );
}

/** スコアリングゲージ */
export function ScoreRing({
  score,
  size = 168,
  stroke = 12,
  label = '果肉色スコア',
  showBand = true,
  animate = true,
}: {
  score: number;
  size?: number;
  stroke?: number;
  label?: string;
  showBand?: boolean;
  animate?: boolean;
}) {
  const bandKey: ScoreBandKey = score >= 80 ? 'deep' : score >= 60 ? 'red' : score >= 40 ? 'mid' : score >= 20 ? 'pale' : 'white';
  const band = SCORE_BANDS[bandKey];
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const offset = circumference * (1 - clamped / 100);
  const id = `ring-${bandKey}`;
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fda4af" />
            <stop offset="55%" stopColor={band.color} />
            <stop offset="100%" stopColor="#7f1d1d" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#f1f0f1" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: animate ? 'stroke-dashoffset .9s cubic-bezier(.22,1,.36,1)' : undefined }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="num text-[clamp(28px,8vw,44px)] font-semibold leading-none tracking-tight text-ink-900">
          {score.toFixed(1)}
        </span>
        <span className="mt-1 text-[10.5px] font-medium text-ink-400">/ 100</span>
        {showBand && (
          <span
            className="mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
            style={{ backgroundColor: `${band.color}16`, color: band.color === '#d6d3d1' ? '#57534e' : band.color }}
          >
            <span className="h-1 w-1 rounded-full" style={{ backgroundColor: band.color }} />
            {band.label}
          </span>
        )}
      </div>
      <span className="sr-only">{`${label}: ${score.toFixed(1)} / 100`}</span>
    </div>
  );
}
