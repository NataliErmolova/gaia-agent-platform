'use client';

import '../tokens/tokens.css';
import '../tokens/semantic.css';
import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { Badge } from '../Badge/Badge';
import type { Minimize } from '../Button/Button';
import { StatTile } from '../Tiles/Tiles';
import { deprecated, toTone, type Tone } from '../vocabulary';

/* ─────────────────────────────── StatusPill ─────────────────────────────── */

/**
 * The state of a conversation, task or campaign in one word: a preset of Badge (Accent variant, so
 * soft fills with readable text), so it is the same pill everywhere. Always a word: colour never
 * carries the state alone. A running timer goes after a dot: "Ongoing · 1:17".
 */
/** @deprecated Same values as Tone; use `Tone` from vocabulary. */
export type Status = Tone;

export interface StatusPillProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'color'> {
  /** What the state means. Default `neutral`. */
  tone?: Tone;
  /** @deprecated Use `tone`. */
  status?: Status;
  icon?: ReactNode;
  size?: 'sm' | 'md';
  children: ReactNode;
  minimize?: Minimize;
  shortLabel?: ReactNode;
}

export function StatusPill({ tone, status, icon, children, size = 'sm', ...rest }: StatusPillProps) {
  if (status !== undefined) deprecated('StatusPill', 'status', 'tone');
  return (
    <Badge variant="accent" tone={toTone(tone ?? status)} size={size} iconLeft={icon} data-ds-component="StatusPill" {...rest}>
      {children}
    </Badge>
  );
}

/* ─────────────────────────────── AiBadge ─────────────────────────────── */

export const Spark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden className={className}>
    <path d="M8 1.2 9.4 6.6 14.8 8 9.4 9.4 8 14.8 6.6 9.4 1.2 8 6.6 6.6Z" />
  </svg>
);

/**
 * Marks anything an AI employee did, so people always know who acted: "Drafted by Assistant", "Handed off
 * by Assistant", or just "AI". Accent tint with the spark. Human work gets a plain name, never this.
 */
export function AiBadge({ children = 'AI', size = 'sm' }: { children?: ReactNode; size?: 'xs' | 'sm' }) {
  return (
    <span
      data-ds-component="AiBadge"
      className={cn(
        'inline-flex w-fit shrink-0 items-center gap-1 rounded-full bg-[var(--sys-accent-soft)] font-semibold text-[var(--sys-accent-text)]',
        size === 'sm' ? 'ds-text-p-xs h-6 px-2' : 'h-5 px-1.5 text-[11px] leading-4'
      )}
    >
      <Spark className={size === 'sm' ? 'size-3' : 'size-2.5'} />
      {children}
    </span>
  );
}

/* ─────────────────────────────── Chip (fact) ─────────────────────────────── */

/**
 * One fact about a customer or record: a phone, an email, a location. A sunken pill with an icon and
 * the value; a trailing verified tick, or the spark when AI added the fact. A link when it has an
 * obvious action (call, write, open map). Chips are facts; states go in a StatusPill.
 */
export function FactChip({ icon, children, verified, ai, href, title }: { icon?: ReactNode; children: ReactNode; verified?: boolean; ai?: boolean; href?: string; title?: string }) {
  const cls = cn(
    'ds-text-p-sm inline-flex h-8 max-w-full items-center gap-1.5 rounded-full bg-[var(--sys-surface-sunken)] px-3 text-[var(--sys-ink)]',
    href && 'transition-colors hover:bg-[var(--ds-bg-states-gray-accent-hover)] focus-visible:[box-shadow:var(--ds-shadow-focus-gray)] outline-none'
  );
  const body = (
    <>
      {icon && <span className="flex shrink-0 text-[var(--sys-ink-muted)] [&_svg]:size-4">{icon}</span>}
      <span className="truncate">{children}</span>
      {verified && (
        <span aria-label="Verified" className="flex shrink-0 text-[var(--ds-text-success-tertiary)]">
          <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden className="size-4">
            <path d="M8 1.5l1.6 1.2 2-.1.6 1.9 1.6 1.2-.6 1.9.6 1.9-1.6 1.2-.6 1.9-2-.1L8 14.5l-1.6-1.2-2 .1-.6-1.9-1.6-1.2.6-1.9-.6-1.9 1.6-1.2.6-1.9 2 .1Z" />
            <path d="M5.5 8.2 7.2 9.8 10.6 6.3" stroke="white" strokeWidth="1.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      )}
      {ai && <Spark className="size-3 shrink-0 text-[var(--sys-accent-text)]" />}
    </>
  );
  return href ? (
    <a href={href} className={cls} title={title} data-ds-component="FactChip">
      {body}
    </a>
  ) : (
    <span className={cls} title={title} data-ds-component="FactChip">
      {body}
    </span>
  );
}

/* ─────────────────────────────── StatCard ─────────────────────────────── */

/**
 * @deprecated Use `StatTile variant="overline"` (a footer slot holds the change pill).
 * One metric with its context: an overline label, the value in big tabular figures, and one change pill.
 */
export function StatCard({ label, value, change, changeTone = 'neutral', icon }: { label: ReactNode; value: ReactNode; change?: ReactNode; changeTone?: Tone; icon?: ReactNode }) {
  return <StatTile variant="overline" label={label} value={value} icon={icon} footer={change ? <StatusPill tone={changeTone}>{change}</StatusPill> : undefined} />;
}

/* ─────────────────────────────── Table ─────────────────────────────── */

/**
 * Records people scan and act on. A white container with a hairline edge; overline headers; rows
 * divided by hairlines; numbers right-aligned in tabular figures; statuses as StatusPills; per-row
 * actions in a ghost kebab at the end. Scrolls horizontally on narrow screens.
 */
export function Table({ className, children, ...rest }: HTMLAttributes<HTMLTableElement>) {
  return (
    <div data-ds-component="Table" className="w-full overflow-x-auto rounded-[var(--ds-radius-6xl)] border border-[color:var(--sys-border)] bg-[var(--sys-surface)]">
      <table className={cn('w-full border-collapse text-left', className)} {...rest}>
        {children}
      </table>
    </div>
  );
}
export function Th({ className, numeric, ...rest }: ThHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean }) {
  return (
    <th
      className={cn(
        'ds-text-p-xs h-10 border-b border-[color:var(--sys-border)] bg-[var(--sys-surface-sunken)] px-4 font-semibold text-[var(--sys-ink-subtle)] first:pl-5 last:pr-5',
        numeric && 'text-right',
        className
      )}
      {...rest}
    />
  );
}
export function Td({ className, numeric, ...rest }: TdHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean }) {
  return <td className={cn('ds-text-p-sm h-14 border-b border-[color:var(--sys-border)] px-4 text-[var(--sys-ink)] first:pl-5 last:pr-5', numeric && 'text-right tabular-nums', className)} {...rest} />;
}
export function Tr({ className, selected, ...rest }: HTMLAttributes<HTMLTableRowElement> & { selected?: boolean }) {
  return <tr className={cn('transition-colors [&:last-child>td]:border-b-0 hover:bg-[var(--ds-bg-states-gray-accent-default)]', selected && 'bg-[var(--sys-accent-soft)] hover:bg-[var(--sys-accent-soft)]', className)} {...rest} />;
}
/** A cell's two-line content: the value and a caption ("From Support Center · handed off by Assistant"). */
export function CellText({ primary, secondary }: { primary: ReactNode; secondary?: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate font-medium">{primary}</span>
      {secondary && <span className="ds-text-p-xs truncate text-[var(--sys-ink-subtle)]">{secondary}</span>}
    </span>
  );
}
