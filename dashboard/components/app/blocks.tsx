'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, Check, Inbox, Loader2, RotateCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge, type Tone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { useT } from '@/lib/i18n';
import { DURATION, SPRING } from '@/lib/motion';

const TONE_TEXT: Record<Tone, string> = {
  neutral: 'text-foreground', info: 'text-primary', accent: 'text-accent', success: 'text-success', warning: 'text-warning', danger: 'text-danger',
};

/** A row of numbers with labels. */
export function Stats({ items, className }: { items: { label: string; value: ReactNode; icon?: ReactNode; tone?: Tone; loading?: boolean }[]; className?: string }) {
  return (
    <div className={cn('grid min-w-0 gap-2', className)} style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${items.length > 4 ? 120 : 110}px, 1fr))` }}>
      {items.map(i => (
        <div key={i.label} className="flex min-w-0 flex-col gap-1 rounded-xl bg-muted/70 px-3 py-2.5">
          <span className="flex min-w-0 items-start gap-1.5 text-xs leading-tight text-muted-foreground [&_svg]:mt-px [&_svg]:size-3.5 [&_svg]:shrink-0"><span className="contents">{i.icon}</span><span className="min-w-0 overflow-hidden text-ellipsis">{i.label}</span></span>
          {i.loading ? <span className="h-6 w-10 animate-pulse rounded bg-border" /> : (
            <span className={cn(typeof i.value === 'string' && i.value.length > 7 ? 'break-words text-base leading-snug' : 'truncate text-xl', 'font-semibold tabular-nums', TONE_TEXT[i.tone ?? 'neutral'])}>{i.value}</span>
          )}
        </div>
      ))}
    </div>
  );
}

/** A small round icon holder. */
export function IconDisc({ icon, tone = 'neutral', size = 32 }: { icon: ReactNode; tone?: Tone; size?: number }) {
  const bg = { neutral: 'bg-muted text-muted-foreground', info: 'bg-primary-soft text-primary', accent: 'bg-accent-soft text-accent', success: 'bg-success-soft text-success', warning: 'bg-warning-soft text-warning', danger: 'bg-danger-soft text-danger' }[tone];
  return <span className={cn('flex shrink-0 items-center justify-center rounded-full [&_svg]:size-4', bg)} style={{ width: size, height: size }}>{icon}</span>;
}

/** One line in a list: leading icon, title (and a second line), trailing bits. Clickable when onClick is set. */
export function Row({ leading, title, description, meta, trailing, onClick, className }: {
  leading?: ReactNode; title: ReactNode; description?: ReactNode; meta?: ReactNode; trailing?: ReactNode; onClick?: () => void; className?: string;
}) {
  const body = (
    <>
      {leading}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="line-clamp-2 min-w-0 text-sm font-medium">{title}</span>
          {meta}
        </span>
        {description && <span className="line-clamp-2 text-xs text-muted-foreground">{description}</span>}
      </span>
      {trailing && <span className="flex shrink-0 items-center gap-2">{trailing}</span>}
    </>
  );
  const cls = cn('flex min-w-0 items-center gap-3 rounded-xl px-2 py-1.5 text-left', className);
  return onClick
    ? <button type="button" onClick={onClick} className={cn(cls, 'w-full transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>{body}</button>
    : <div className={cls}>{body}</div>;
}

/** Empty, loading and error, the same everywhere. */
export function EmptyState({ kind = 'empty', icon, title, description, onRetry, compact }: {
  kind?: 'empty' | 'loading' | 'error'; icon?: ReactNode; title?: string; description?: string; onRetry?: () => void; compact?: boolean;
}) {
  const { t } = useT();
  const shownIcon = kind === 'loading' ? <Loader2 className="animate-spin" /> : kind === 'error' ? <AlertTriangle /> : icon ?? <Inbox />;
  const shownTitle = title ?? (kind === 'error' ? t.didntLoad : kind === 'loading' ? t.loading : t.nothingHere);
  if (compact) {
    return <p className="px-2 py-1.5 text-sm text-muted-foreground"><span className="font-medium text-foreground">{shownTitle}</span>{description && ` · ${description}`}</p>;
  }
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed bg-card/60 px-4 py-8 text-center">
      <IconDisc icon={shownIcon} tone={kind === 'error' ? 'danger' : 'neutral'} size={40} />
      <p className="text-sm font-semibold">{shownTitle}</p>
      {description && <p className="max-w-xs text-xs text-muted-foreground">{description}</p>}
      {onRetry && <Button variant="outline" size="sm" onClick={onRetry}><RotateCw />{t.tryAgain}</Button>}
    </div>
  );
}

/** One side of a caught mistake: what the agent said vs what the real data says. */
export function Claim({ who, tone, children }: { who: string; tone: 'danger' | 'success'; children: ReactNode }) {
  return (
    <div className={cn('flex min-w-0 items-start gap-2 rounded-xl px-3 py-2', tone === 'danger' ? 'bg-danger-soft/60' : 'bg-success-soft/60')}>
      <Badge tone={tone} size="xs" className="mt-px">{who}</Badge>
      <span className="min-w-0 break-words text-sm">{children}</span>
    </div>
  );
}

export interface TrailStep { label: string; state: 'done' | 'active'; tone?: Tone }

/** Steps in a line: what happened, and where it stands now. */
export function StepTrail({ steps, label }: { steps: TrailStep[]; label: string }) {
  return (
    <ol aria-label={label} className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
      {steps.map((s, i) => (
        <li key={s.label} className="flex items-center gap-1.5">
          {i > 0 && <span className="h-px w-3 bg-border" />}
          <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium',
            s.state === 'done' ? 'bg-muted text-muted-foreground' : s.tone === 'danger' ? 'bg-danger-soft text-danger' : s.tone === 'warning' ? 'bg-warning-soft text-warning' : 'bg-primary-soft text-primary')}>
            {s.state === 'done' ? <Check className="size-3" /> : <span className="size-1.5 animate-pulse rounded-full bg-current" />}
            {s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Horizontal bars for a few labelled numbers. */
export function BarList({ items, label, max }: { items: { key: string; label: ReactNode; value: number; display?: string; tone?: 'primary' | 'accent' | 'danger' | 'muted' }[]; label: string; max?: number }) {
  const top = max ?? Math.max(1, ...items.map(i => i.value));
  const fill = { primary: 'bg-primary/80', accent: 'bg-accent/80', danger: 'bg-danger/70', muted: 'bg-muted-foreground/40' };
  return (
    <ul aria-label={label} className="flex min-w-0 flex-col gap-2">
      {items.map(i => (
        <li key={i.key} className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center justify-between gap-2 text-xs">
            <span className="min-w-0 truncate">{i.label}</span>
            <span className="shrink-0 font-semibold tabular-nums">{i.display ?? i.value}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <motion.div className={cn('h-full rounded-full', fill[i.tone ?? 'primary'])} initial={{ width: 0 }} animate={{ width: `${(i.value / top) * 100}%` }} transition={SPRING.smooth} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Rows rise in as the run goes; the reverse when one leaves. */
export function Feed({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-2"><AnimatePresence initial={false} mode="popLayout">{children}</AnimatePresence></div>;
}
export function FeedItem({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <motion.div layout={reduced ? false : 'position'} initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: DURATION.out } }} transition={{ ...SPRING.smooth, opacity: { duration: DURATION.in } }}>
      {children}
    </motion.div>
  );
}

/** A window that fills the page area and scrolls under a sticky head. */
export function Panel({ icon, title, trailing, children, className, bodyClassName }: {
  icon: ReactNode; title: string; trailing?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string;
}) {
  return (
    <section className={cn('flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-3xl border bg-card/60 shadow-card', className)}>
      <header className="flex shrink-0 items-center justify-between gap-2 border-b bg-card/80 px-4 py-3 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:size-4">{icon}</span>
          <h2 className="truncate text-sm font-semibold">{title}</h2>
        </div>
        {trailing && <div className="flex shrink-0 items-center gap-2">{trailing}</div>}
      </header>
      <div className={cn('scrollbar-thin min-h-0 flex-1 overflow-y-auto p-3', bodyClassName)}>{children}</div>
    </section>
  );
}

/** A page with one window, content kept to a readable width. */
export function PageWindow({ icon, title, trailing, width = 760, children }: { icon: ReactNode; title: string; trailing?: ReactNode; width?: number; children: ReactNode }) {
  return (
    <div className="absolute inset-0">
      <Panel icon={icon} title={title} trailing={trailing}>
        <div className="mx-auto flex w-full min-w-0 flex-col gap-3" style={{ maxWidth: width }}>{children}</div>
      </Panel>
    </div>
  );
}
