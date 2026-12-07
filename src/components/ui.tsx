import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import clsx from 'clsx';
import { Loader2, type LucideIcon } from 'lucide-react';
import { SCORE_BANDS, type ScoreBandKey } from '../types';

/* ----------------------------- 基本レイアウト ----------------------------- */

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={clsx('card', className)}>{children}</div>;
}

export function SectionHeader({
  eyebrow,
  title,
  description,
  action,
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx('flex items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
        <h2 className="text-lg font-semibold tracking-tight text-ink-900 sm:text-xl">{title}</h2>
        {description && <p className="mt-1 text-[13px] leading-relaxed text-ink-500">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* ------------------------------- ボタン -------------------------------- */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'outline' | 'dark';
  size?: 'sm' | 'md';
  loading?: boolean;
  icon?: LucideIcon;
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon: Icon,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      className={clsx(
        variant === 'primary' && 'btn-primary',
        variant === 'secondary' && 'btn-secondary',
        variant === 'ghost' && 'btn-ghost',
        variant === 'outline' && 'btn border border-berry-200 bg-berry-50 text-berry-700 hover:border-berry-300 hover:bg-berry-100',
        variant === 'dark' && 'btn bg-ink-900 text-white hover:bg-ink-800',
        size === 'sm' && 'btn-sm',
        className,
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon ? <Icon className="h-4 w-4" /> : null}
      {children}
    </button>
  );
}

/* -------------------------------- 入力 --------------------------------- */

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function TextInput(
  { className, ...rest },
  ref,
) {
  return <input ref={ref} className={clsx('input', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref,
) {
  return (
    <select ref={ref} className={clsx('input appearance-none bg-white pr-9', className)} {...rest}>
      {children}
    </select>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...rest },
  ref,
) {
  return <textarea ref={ref} className={clsx('input min-h-[84px] resize-y', className)} {...rest} />;
});

export function Field({
  label,
  hint,
  required,
  error,
  htmlFor,
  children,
  className,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  error?: string;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="label">
        {label}
        {required && <span className="ml-1 text-berry-600">*</span>}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-[12px] font-medium text-berry-600">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-[11.5px] leading-relaxed text-ink-400">{hint}</p>
      ) : null}
    </div>
  );
}

/* -------------------------------- 表示 --------------------------------- */

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'red' | 'green' | 'amber' | 'dark';
  className?: string;
}) {
  return (
    <span
      className={clsx(
        'chip border',
        tone === 'neutral' && 'border-ink-200 bg-ink-50 text-ink-600',
        tone === 'red' && 'border-berry-100 bg-berry-50 text-berry-700',
        tone === 'green' && 'border-emerald-200 bg-emerald-50 text-emerald-700',
        tone === 'amber' && 'border-amber-200 bg-amber-50 text-amber-700',
        tone === 'dark' && 'border-ink-800 bg-ink-900 text-white',
        className,
      )}
    >
      {children}
    </span>
  );
}

export function ScorePill({ score, size = 'md' }: { score: number; size?: 'sm' | 'md' }) {
  const key = score >= 80 ? 'deep' : score >= 60 ? 'red' : score >= 40 ? 'mid' : score >= 20 ? 'pale' : 'white';
  const band = SCORE_BANDS[key as ScoreBandKey];
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full font-semibold',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
      )}
      style={{ backgroundColor: `${band.color}14`, color: band.color === '#d6d3d1' ? '#57534e' : band.color }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: band.color }} />
      {score.toFixed(1)}
      <span className="font-normal opacity-70">{band.label}</span>
    </span>
  );
}

export function StatusDot({ tone = 'neutral' }: { tone?: 'ok' | 'warn' | 'off' | 'neutral' }) {
  return (
    <span
      className={clsx(
        'inline-block h-1.5 w-1.5 rounded-full',
        tone === 'ok' && 'bg-emerald-500',
        tone === 'warn' && 'bg-amber-500',
        tone === 'off' && 'bg-ink-300',
        tone === 'neutral' && 'bg-ink-300',
      )}
    />
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-berry-100 bg-berry-50 text-berry-600">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="text-[15px] font-semibold text-ink-900">{title}</h3>
      <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-ink-500">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Spinner({ label = '読み込み中' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-ink-400">
      <Loader2 className="h-4 w-4 animate-spin" />
      {label}
    </div>
  );
}

export function KeyValue({ label, value, mono = true }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-[12px] text-ink-500">{label}</dt>
      <dd className={clsx('text-[13px] font-medium text-ink-900', mono && 'num')}>{value}</dd>
    </div>
  );
}
