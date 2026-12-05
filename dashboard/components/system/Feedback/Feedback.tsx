'use client';

import '../tokens/tokens.css';
import '../tokens/semantic.css';
import type { ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { create } from 'zustand';
import { cn } from '@/lib/utils/tailwindMerge';
import { Button } from '../Button/Button';
import { Z } from '../Layers/z';
import { GLOBAL_OVERLAY } from '@/lib/utils/globalOverlay';
import { REDUCED_FADE } from '@/components/layers/motion';
import { SPRING } from '../motion';
import { Alert } from '../Alert/Alert';
import { StateBlock } from '../States/States';
import { toTone, type Tone } from '../vocabulary';

// The skeleton family lives in States/Skeleton, the spinner in Feedback/Spinner; re-exported here so
// every existing import keeps working.
export { Skeleton, SkeletonRow, SkeletonCard } from '../States/Skeleton';
export { Spinner } from './Spinner';

/* ─────────────────────────────── Toast ─────────────────────────────── */

/**
 * Toast: confirms that something happened, briefly, without interrupting. An inverted pill at the
 * bottom centre, one line, at most one action (Undo, Open). Leaves after ~5s, stays while hovered.
 * Same call shape as our Snackbar (`toast('Saved')`, `toast.success`, `toast.error`) so moving the
 * 17 Snackbar callers (and the sonner calls that never showed) is a rename. Errors that need action
 * belong in a Banner, not a toast.
 */
type ToastTone = 'neutral' | 'success' | 'error';
interface ToastEntry {
  id: number;
  tone: ToastTone;
  message: string;
  description?: string;
  action?: { label: string; onClick: () => void };
}
interface ToastOptions {
  /** A second, quieter line under the message (why it failed, what happens next). */
  description?: string;
  action?: { label: string; onClick: () => void };
  /** Milliseconds before it leaves on its own. Defaults: 5s, 8s with an action, 7s for errors. */
  duration?: number;
}
const useToastStore = create<{ list: ToastEntry[]; push: (t: ToastEntry) => void; dismiss: (id: number) => void }>(set => ({
  list: [],
  push: t => set(s => ({ list: [...s.list, t].slice(-3) })),
  dismiss: id => set(s => ({ list: s.list.filter(t => t.id !== id) })),
}));
let nextId = 1;
const timers = new Map<number, number>();
function push(tone: ToastTone, message: string, o: ToastOptions = {}) {
  const id = nextId++;
  useToastStore.getState().push({ id, tone, message, description: o.description, action: o.action });
  const fallback = o.action ? 8000 : tone === 'error' ? 7000 : 5000;
  timers.set(id, window.setTimeout(() => useToastStore.getState().dismiss(id), o.duration ?? fallback));
  return id;
}
export const toast = Object.assign((message: string, o?: ToastOptions) => push('neutral', message, o), {
  success: (message: string, o?: ToastOptions) => push('success', message, o),
  error: (message: string, o?: ToastOptions) => push('error', message, o),
  dismiss: (id: number) => useToastStore.getState().dismiss(id),
});

const TONE_GLYPH: Record<ToastTone, ReactNode> = {
  neutral: null,
  success: (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-4 text-[var(--ds-text-success-tertiary)]">
      <path d="M3 8.5 6.5 12 13 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  error: (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden className="size-4 text-[var(--ds-text-error-tertiary)]">
      <path d="M8 4.5v4.5M8 11.5v.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  ),
};

/** Mount once (the dashboard shell); renders the live toasts. */
export function Toaster() {
  const list = useToastStore(s => s.list);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 flex flex-col items-center gap-2" style={{ zIndex: Z.toast }} data-app-nested-modal="true" {...GLOBAL_OVERLAY}>
      <AnimatePresence initial={false}>
        {list.map(t => (
          <motion.div
            key={t.id}
            layout
            role="status"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, transition: { duration: 0.12 } }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onPointerEnter={() => window.clearTimeout(timers.get(t.id))}
            onPointerLeave={() => timers.set(t.id, window.setTimeout(() => toast.dismiss(t.id), 2500))}
          >
            <ToastPill tone={t.tone} message={t.message} description={t.description} action={t.action} onClose={() => toast.dismiss(t.id)} />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/** The toast itself, also usable on its own (the preview page shows it static). */
export function ToastPill({ tone: ownTone = 'neutral', message, description, action, onClose }: { tone?: ToastTone | Tone; message: string; description?: string; action?: { label: string; onClick: () => void }; onClose?: () => void }) {
  // Tones: neutral, success, danger (`error` is the old spelling); the rest read as neutral.
  const t = toTone(ownTone);
  const tone: ToastTone = t === 'success' ? 'success' : t === 'danger' ? 'error' : 'neutral';
  return (
    <div
      data-ds-component="Toast"
      className={`pointer-events-auto flex min-h-11 max-w-[min(520px,100%,calc(100vw-32px))] items-center gap-2.5 bg-[var(--sys-inverse)] py-1.5 pl-4 pr-1.5 text-[var(--sys-on-inverse)] [box-shadow:var(--sys-shadow-window)] ${description ? 'rounded-[22px]' : 'rounded-full'}`}
    >
      {TONE_GLYPH[tone]}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="ds-text-p-sm truncate font-medium">{message}</span>
        {description && <span className="ds-text-p-xs line-clamp-2 opacity-70">{description}</span>}
      </span>
      {action && (
        <button type="button" onClick={action.onClick} className="ds-text-p-sm rounded-full px-3 py-1.5 font-semibold text-[var(--ds-text-indigo-quaternary)] hover:bg-white/10">
          {action.label}
        </button>
      )}
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Dismiss" className="flex size-8 items-center justify-center rounded-full opacity-70 hover:bg-white/10 hover:opacity-100">
          <svg viewBox="0 0 12 12" fill="none" aria-hidden className="size-3">
            <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      )}
    </div>
  );
}

/* ─────────────────────────────── Banner ─────────────────────────────── */

/** @deprecated Banner's tones; `info` is the indigo tint (Alert tone `accent`). */
export type BannerTone = 'info' | 'success' | 'warning' | 'danger';
const BANNER_TONE: Record<BannerTone, Tone> = { info: 'accent', success: 'success', warning: 'warning', danger: 'danger' };

export interface BannerProps {
  tone?: BannerTone;
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  onClose?: () => void;
  className?: string;
}

/**
 * @deprecated Use `<Alert variant="banner">` (same look; its `info` here is Alert's `accent`).
 * A lasting state at the top of a window or section that may need action. One per area.
 */
export function Banner({ tone = 'info', icon, title, description, action, onClose, className }: BannerProps) {
  return (
    <Alert
      variant="banner"
      tone={BANNER_TONE[tone]}
      role={tone === 'danger' ? 'alert' : 'status'}
      data-ds-component="Banner"
      icon={icon}
      title={title}
      description={description}
      actions={action}
      onClose={onClose}
      className={className}
    />
  );
}

/* ─────────────────────────────── EmptyState ─────────────────────────────── */

export interface EmptyStateProps {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** At most two actions (a primary and a secondary Button). */
  actions?: ReactNode;
  /** `dashed` for first use / no results inside a list; `plain` inside a card that already has an edge. */
  variant?: 'dashed' | 'plain';
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * @deprecated Use `<StateBlock kind="empty">` (size `card` = sm, `section` = md; `frame` = variant).
 * Why a space is empty and what to do next: first use, all done, or no results.
 */
export function EmptyState({ icon, title, description, actions, variant = 'dashed', size = 'md', className }: EmptyStateProps) {
  return (
    <StateBlock
      kind="empty"
      size={size === 'md' ? 'section' : 'card'}
      frame={variant}
      icon={icon ?? null}
      title={title}
      description={description ?? null}
      action={actions}
      data-ds-component="EmptyState"
      className={className}
    />
  );
}

/* ─────────────────────────────── Progress ─────────────────────────────── */

export interface ProgressBarProps {
  value: number;
  max?: number;
  /** Visible name: over the bar (`stacked`), or on its left (`inline`). */
  label?: ReactNode;
  /** Hidden name, when there is no visible label ("Monthly cap used"). */
  'aria-label'?: string;
  /** A count or detail under the bar ("1,240 of 4,000 sent"). */
  caption?: ReactNode;
  /** What the fill means. Default `accent`. Old spellings (`primary`, `ok`, `warn`) are accepted. */
  tone?: Tone | 'primary' | 'ok' | 'warn' | 'error';
  /**
   * `progress` (default): work moving to done (Figma tone tokens), announced as a progressbar.
   * `meter`: a share of a whole (a fill rate, spend against its cap): site hues on the site's gray
   * track, scaled on the smooth spring, announced as a meter.
   */
  variant?: 'progress' | 'meter';
  /** `stacked` (default): label and value over the bar. `inline`: label, bar, value on one line. */
  layout?: 'stacked' | 'inline';
  /** Track height: sm 4px, md 6px, lg 8px. Default `lg`. */
  size?: 'sm' | 'md' | 'lg';
  /** Show the value (the percentage, or `valueText`). */
  showValue?: boolean;
  /** Words for the value instead of the percentage ("12 of 40", "92% filled"). */
  valueText?: ReactNode;
  className?: string;
}

const BAR_TONE: Record<Tone, string> = {
  neutral: 'bg-[var(--ds-bg-surface-gray-solid-tertiary)]',
  accent: 'bg-[var(--ds-bg-surface-indigo-solid-tertiary)]',
  info: 'bg-[var(--ds-bg-surface-blue-solid-tertiary)]',
  success: 'bg-[var(--ds-bg-surface-success-solid-tertiary)]',
  warning: 'bg-[var(--ds-bg-surface-warning-solid-tertiary)]',
  danger: 'bg-[var(--ds-bg-surface-error-solid-tertiary)]',
};
const METER_TONE: Record<Tone, string> = {
  neutral: 'bg-gray-shades-3',
  accent: 'bg-primary-shades-base',
  info: 'bg-blue-shades-base',
  success: 'bg-green-shades-base',
  warning: 'bg-orange-shades-base',
  danger: 'bg-red-shades-base',
};
const RING_TONE: Record<Tone, string> = {
  neutral: 'var(--ds-bg-surface-gray-solid-tertiary)',
  accent: 'var(--ds-bg-surface-indigo-solid-tertiary)',
  info: 'var(--ds-bg-surface-blue-solid-tertiary)',
  success: 'var(--ds-bg-surface-success-solid-tertiary)',
  warning: 'var(--ds-bg-surface-warning-solid-tertiary)',
  danger: 'var(--ds-bg-surface-error-solid-tertiary)',
};
const TRACK_H = { sm: 'h-1', md: 'h-1.5', lg: 'h-2' } as const;

/** Old spellings: `ok` was the meter's accent fill (Products Meter), the rest go through toTone. */
const progressTone = (tone: ProgressBarProps['tone'], variant: 'progress' | 'meter'): Tone => (tone === 'ok' && variant === 'meter' ? 'accent' : toTone(tone, 'accent'));

/** Work of known length (a label, the percentage, the bar and a count), or a share of a whole (`meter`). */
export function ProgressBar({ value, max = 100, label, caption, tone: ownTone = 'accent', variant = 'progress', layout = 'stacked', size: ownSize, showValue = true, valueText, className, 'aria-label': ariaLabel }: ProgressBarProps) {
  const reduced = useReducedMotion() ?? false;
  const tone = progressTone(ownTone, variant);
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const meter = variant === 'meter';
  const size = ownSize ?? (meter ? 'md' : 'lg');
  const valueNode = valueText ?? `${Math.round(pct)}%`;
  const track = (
    <span
      role={meter ? 'meter' : 'progressbar'}
      aria-label={ariaLabel}
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn('block w-full overflow-hidden rounded-full', meter ? 'bg-gray-fill-tertiary' : 'bg-[var(--ds-bg-surface-gray-fill-tertiary)]', TRACK_H[size], layout === 'inline' && 'flex-1')}
    >
      {meter ? (
        <motion.span className={cn('block h-full origin-left rounded-full', METER_TONE[tone])} initial={false} animate={{ scaleX: pct / 100 }} transition={reduced ? REDUCED_FADE : SPRING.smooth} />
      ) : (
        <span className={cn('block h-full rounded-full transition-[width] duration-300 ease-out', BAR_TONE[tone])} style={{ width: `${pct}%` }} />
      )}
    </span>
  );
  if (layout === 'inline')
    return (
      <span data-ds-component="ProgressBar" className={cn('flex w-full min-w-0 items-center gap-3', className)}>
        {label && <span className="ds-text-p-xs w-32 shrink-0 truncate tracking-[0.2px] text-text-tertiary">{label}</span>}
        {track}
        {showValue && (
          <span className={cn('ds-text-p-xs shrink-0 text-right tabular-nums tracking-[0.2px]', label ? 'min-w-12 font-medium text-text-primary' : 'w-20 text-text-tertiary')}>{valueNode}</span>
        )}
      </span>
    );
  return (
    <span data-ds-component="ProgressBar" className={cn('flex w-full flex-col gap-1.5', className)}>
      {(label || showValue) && (
        <span className="ds-text-p-sm flex items-baseline justify-between gap-3">
          <span className="font-medium text-[var(--sys-ink)]">{label}</span>
          {showValue && <span className="tabular-nums text-[var(--sys-ink-muted)]">{valueNode}</span>}
        </span>
      )}
      {track}
      {caption && <span className="ds-text-p-xs text-[var(--sys-ink-subtle)]">{caption}</span>}
    </span>
  );
}

/** A compact circular progress (a completion score, a quota). */
export function ProgressRing({ value, size = 40, stroke = 4, tone = 'accent', label }: { value: number; size?: number; stroke?: number; tone?: ProgressBarProps['tone']; label?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  const color = RING_TONE[toTone(tone, 'accent')];
  return (
    <span data-ds-component="ProgressRing" role="progressbar" aria-valuenow={Math.round(pct)} className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ds-bg-surface-gray-fill-tertiary)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} className="transition-[stroke-dashoffset] duration-300" />
      </svg>
      <span className="ds-text-p-xs absolute font-semibold tabular-nums text-[var(--sys-ink)]">{label ?? `${Math.round(pct)}`}</span>
    </span>
  );
}

/** Assistant is composing: three dots in the AI bubble style. */
export function TypingIndicator() {
  return (
    <span role="status" aria-label="Assistant is typing" className="inline-flex items-center gap-1 rounded-[var(--ds-radius-6xl)] rounded-bl-[var(--ds-radius-2xs)] bg-[var(--sys-surface-sunken)] px-3.5 py-3">
      {[0, 1, 2].map(i => (
        <span key={i} className="size-1.5 animate-bounce rounded-full bg-[var(--sys-ink-subtle)] motion-reduce:animate-none" style={{ animationDelay: `${i * 140}ms`, animationDuration: '1s' }} />
      ))}
    </span>
  );
}
