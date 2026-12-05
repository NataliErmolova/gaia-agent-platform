'use client';

import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode, Ref } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowDownRight, faArrowUpRight } from '@/components/system/icons';
import { cn } from '@/lib/utils/tailwindMerge';
import type { AiHint } from '@/lib/ai';
import { useAiButton } from '@/components/ui/aiShell';
import { useMergedRef } from '@/components/ui/aiPrimitiveProps';
import { Skeleton } from '../States/Skeleton';
import { Sparkline } from '../Sparkline/Sparkline';
import { deprecated, toTone, type Tone } from '../vocabulary';

/*
  Tiles: StatTile (a number and its change; replaces KpiTile x2, StatTile, Stat, MetricTile,
  StatCard x2, SegmentStatCard, Counters, MiniStat, ReachStat), TileCard (a thing shown by its
  picture: media, folders, products, jobs, groups, collections, looks, drive files) and AppIcon
  (one app icon instead of five looks). Grids of them (StatGrid, TileGrid) fit as many columns as
  the width allows, so they work on every device without breakpoints.
*/

/** Makes a card a button. The handler gets the card, so a layer can grow out of it. */
function usePressable(onClick: ((from: HTMLDivElement) => void) | undefined, label: string | undefined, ai: AiHint | undefined) {
  const binding = useAiButton<HTMLDivElement>({ ai: onClick ? (ai ?? { effect: 'view' }) : false, ariaLabel: label });
  if (!onClick) return {};
  return {
    ref: binding.ref,
    ...binding.props,
    role: 'button',
    tabIndex: 0,
    onClick: (event: MouseEvent<HTMLDivElement>) => onClick(event.currentTarget),
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.target !== event.currentTarget) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onClick(event.currentTarget);
      }
    },
  };
}

/* ─────────────────────────────── StatTile ─────────────────────────────── */

/** The icon disc's and trend line's tone. `primary` is the old spelling of `accent`. */
export type StatTone = Tone | 'primary';
const ICON_TONE: Record<Tone, string> = {
  neutral: 'bg-bg-solid-base text-text-tertiary',
  accent: 'bg-primary-fill-quaternary text-primary-shades-base',
  info: 'bg-blue-fill-quaternary text-blue-shades-base',
  success: 'bg-green-fill-quaternary text-green-shades-base',
  warning: 'bg-orange-fill-quaternary text-orange-shades-base',
  danger: 'bg-red-fill-quaternary text-red-shades-base',
};

export interface StatTileProps {
  label: ReactNode;
  value: ReactNode;
  /** A short status beside the value, pushed to the tile's right edge ("1 off", "3 new"). */
  badge?: ReactNode;
  /** The change and whether it's good: up isn't always good (response time). */
  delta?: { value: ReactNode; direction: 'up' | 'down' | 'flat'; good?: boolean };
  /** "vs last week". */
  caption?: ReactNode;
  icon?: ReactNode;
  tone?: StatTone;
  /**
   * `tile` (default): the layered tile, label beside its icon disc. `overline`: the classic metric
   * card (what StatCard drew): an overline label with the icon on the right, the change in `footer`.
   */
  variant?: 'tile' | 'overline';
  /** Under the value (`overline`): one change pill (a StatusPill). */
  footer?: ReactNode;
  /** A small trend line under the value. */
  points?: number[];
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  /** Opens the detail behind the number. */
  onClick?: () => void;
  ai?: AiHint;
  className?: string;
}

export function StatTile({ label, value, badge, delta, caption, icon, tone: ownTone = 'neutral', variant = 'tile', footer, points, size = 'md', loading = false, onClick, ai, className }: StatTileProps) {
  const press = usePressable(onClick, typeof label === 'string' ? label : undefined, ai);
  if (ownTone === 'primary') deprecated('StatTile', 'tone="primary"', 'tone="accent"');
  const tone = toTone(ownTone);
  if (variant === 'overline')
    return (
      <div {...press} data-ds-component="StatTile" data-variant="overline" className={cn('flex min-w-0 flex-col gap-2 rounded-[var(--ds-radius-6xl)] border border-[color:var(--sys-border)] bg-[var(--sys-surface)] p-5 outline-none [box-shadow:var(--sys-shadow-card)]', className)}>
        <div className="flex items-center justify-between gap-2">
          <span className="ds-text-p-xs font-semibold text-[var(--sys-ink-subtle)]">{label}</span>
          {icon && <span className="flex text-[var(--sys-ink-subtle)] [&_svg]:size-4">{icon}</span>}
        </div>
        {loading ? <Skeleton className="h-7 w-20" /> : <span className="ds-text-h4 font-semibold tabular-nums text-[var(--sys-ink)]">{value}</span>}
        {footer && <span>{footer}</span>}
      </div>
    );
  const deltaTone = !delta || delta.direction === 'flat' ? 'text-text-tertiary bg-bg-solid-base' : (delta.good ?? delta.direction === 'up') ? 'text-green-shades-base bg-green-fill-quaternary' : 'text-red-shades-base bg-red-fill-quaternary';
  return (
    <div
      {...press}
      data-ds-component="StatTile"
      className={cn(
        'relative flex min-w-0 flex-col rounded-4xl ds-ring bg-bg-solid-primary [box-shadow:var(--sys-shadow-raised)] outline-none dark:shadow-none',
        size === 'sm' ? 'gap-1 p-3' : size === 'lg' ? 'gap-3 p-6' : 'gap-2 p-4',
        onClick && 'cursor-pointer transition-shadow hover:shadow-depth-4 focus-visible:[box-shadow:var(--ds-shadow-focus-primary)]',
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        {icon && <span className={cn('flex shrink-0 items-center justify-center rounded-full [&_svg]:size-3.5', size === 'sm' ? 'size-6' : 'size-8', ICON_TONE[tone])}>{icon}</span>}
        <span className="ds-text-p-xs min-w-0 truncate font-medium text-text-secondary">{label}</span>
      </div>
      {loading ? (
        <Skeleton className={cn(size === 'lg' ? 'h-9 w-28' : 'h-7 w-20')} />
      ) : (
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className={cn('truncate font-semibold tabular-nums text-text-primary', size === 'sm' ? 'ds-text-p-lg' : size === 'lg' ? 'ds-text-h3' : 'ds-text-h4')}>{value}</span>
          {delta && (
            <span className={cn('ds-text-p-xs inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 font-semibold tabular-nums', deltaTone)}>
              {delta.direction !== 'flat' && <FontAwesomeIcon icon={delta.direction === 'up' ? faArrowUpRight : faArrowDownRight} aria-hidden className="size-2.5" />}
              {delta.value}
            </span>
          )}
          {badge && <span className="ml-auto flex shrink-0 items-center">{badge}</span>}
        </div>
      )}
      {points && points.length > 1 && !loading && <Sparkline points={points} width={160} height={size === 'lg' ? 36 : 24} tone={tone} label={typeof label === 'string' ? `${label} trend` : 'Trend'} />}
      {caption && <span className="ds-text-p-xs truncate text-text-tertiary">{caption}</span>}
    </div>
  );
}

export interface StatStripItem {
  label: ReactNode;
  value: ReactNode;
  icon?: ReactNode;
  tone?: StatTone;
  loading?: boolean;
  /** Opens what the number counts (a layer that grows out of the card, which it receives). */
  onSelect?: (from: HTMLElement) => void;
  /** Assistant's hint for a card with `onSelect` (default `{ effect: 'view' }`). */
  ai?: AiHint;
}

function StatStripCard({ item: it, wide }: { item: StatStripItem; wide: boolean }) {
  const tone = toTone(it.tone ?? 'neutral');
  const press = usePressable(it.onSelect, typeof it.label === 'string' ? it.label : undefined, it.ai);
  return (
    <div {...press}
      className={cn(
        'relative flex min-w-0 flex-col gap-1 rounded-4xl ds-ring bg-bg-solid-primary px-4 py-3 outline-none [box-shadow:var(--sys-shadow-raised)] dark:shadow-none sm-layout:flex-1',
        it.onSelect && 'cursor-pointer transition-shadow hover:shadow-depth-4 focus-visible:[box-shadow:var(--ds-shadow-focus-primary)]',
        wide && 'col-span-2',
      )}>
      <div className="flex min-w-0 items-center gap-2">
        {it.icon && <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full [&_svg]:size-3.5', ICON_TONE[tone])}>{it.icon}</span>}
        <span className="ds-text-p-xs min-w-0 truncate font-medium text-text-secondary">{it.label}</span>
      </div>
      {it.loading ? <Skeleton className="h-7 w-20" /> : <span className="ds-text-p-lg truncate font-semibold tabular-nums text-text-primary">{it.value}</span>}
    </div>
  );
}

/**
 * A page's few headline numbers across its width (added for the Campaigns rebuild, 2026-12-02): one
 * card per number, equal columns 8px apart, each an icon and label over its value. Two by two when the
 * screen is narrow (an odd last one spans the row). Use it over a row of small StatTiles that would
 * leave most of the row empty.
 */
export function StatStrip({ items, className }: { items: StatStripItem[]; className?: string }) {
  const oddLast = items.length % 2 === 1 ? items.length - 1 : -1;
  return (
    <div data-ds-component="StatStrip" className={cn('grid min-w-0 grid-cols-2 gap-2 sm-layout:flex', className)}>
      {items.map((it, i) => <StatStripCard key={typeof it.label === 'string' ? it.label : i} item={it} wide={i === oddLast} />)}
    </div>
  );
}

/** Stat tiles in as many columns as fit (min 160px each). */
export function StatGrid({ children, min = 160, className }: { children: ReactNode; min?: number; className?: string }) {
  return (
    <div data-ds-component="StatGrid" className={cn('grid min-w-0 gap-2', className)} style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(${min}px, 100%), 1fr))` }}>
      {children}
    </div>
  );
}

/* ─────────────────────────────── AppIcon ─────────────────────────────── */

export type AppIconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
const APP_PX: Record<AppIconSize, number> = { xs: 24, sm: 32, md: 40, lg: 56, xl: 72 };

export interface AppIconProps {
  icon: ReactNode;
  /** A Tailwind bg class or a CSS colour/gradient for the tile. */
  color?: string;
  size?: AppIconSize;
  /** The app's name, for screen readers (decorative when left out). */
  label?: string;
  /** A count of what needs attention (red badge). */
  badge?: number;
  className?: string;
}

/** One app icon everywhere (dock, store, home screen, window title, admin): a rounded square, white glyph. */
export function AppIcon({ icon, color = 'bg-primary-shades-base', size = 'md', label, badge, className }: AppIconProps) {
  const px = APP_PX[size];
  const isClass = color.startsWith('bg-');
  const style: CSSProperties = { width: px, height: px, borderRadius: Math.round(px * 0.28), ...(isClass ? {} : { background: color }) };
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-ds-component="AppIcon"
      className={cn('relative inline-flex shrink-0 items-center justify-center text-generic-white [box-shadow:var(--sys-shadow-card)] dark:shadow-none', isClass && color, className)}
      style={style}
    >
      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] border-gradient-v2 opacity-60" />
      <span className="flex items-center justify-center" style={{ fontSize: Math.round(px * 0.45) }}>
        <span className="flex [&_svg]:!h-[1em] [&_svg]:!w-[1em]">{icon}</span>
      </span>
      {badge != null && badge > 0 && (
        <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-bg-solid-primary bg-red-shades-base px-1 text-[10px] font-semibold leading-none text-generic-white">
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </span>
  );
}

/* ─────────────────────────────── TileCard ─────────────────────────────── */

export interface TileCardProps {
  /** An image, a video poster, an AppIcon or a glyph on a tinted ground. */
  media: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Over the media's top-left corner (a status, "Draft"). */
  badge?: ReactNode;
  /** Top-right corner of the media (a menu button): shows on hover and focus, always on touch. */
  actions?: ReactNode;
  /** Under the title (a price, avatars). */
  footer?: ReactNode;
  /** The picture's shape. `fill`: the card takes its cell's full height and the picture takes what the title leaves (bento grids of cards in different sizes). */
  aspect?: 'square' | 'video' | 'portrait' | 'fill';
  selected?: boolean;
  onClick?: () => void;
  ai?: AiHint;
  className?: string;  /** The card's element (to measure it: a card that grows into the view it opens, and back). */
  ref?: Ref<HTMLDivElement>;
}

export function TileCard({ media, title, subtitle, badge, actions, footer, aspect = 'square', selected = false, onClick, ai, className, ref }: TileCardProps) {
  const { ref: pressRef, ...press } = usePressable(onClick, typeof title === 'string' ? title : undefined, ai) as ReturnType<typeof usePressable> & { ref?: Ref<HTMLDivElement> };
  const merged = useMergedRef(pressRef, ref);
  return (
    <div
      ref={merged}
      {...press}
      aria-pressed={onClick ? selected : undefined}
      data-ds-component="TileCard"
      className={cn(
        'group relative flex min-w-0 flex-col gap-2 rounded-4xl',
        aspect === 'fill' && 'h-full',
        'ds-ring bg-bg-solid-primary p-2 [box-shadow:var(--sys-shadow-raised)] outline-none dark:shadow-none',
        onClick && 'cursor-pointer transition-shadow hover:shadow-depth-4 focus-visible:[box-shadow:var(--ds-shadow-focus-primary)]',
        selected && '![box-shadow:var(--ds-shadow-focus-primary)]',
        className
      )}
    >
      <div data-tile-media="" className={cn('relative flex items-center justify-center overflow-hidden rounded-[var(--ds-radius-5xl)] bg-bg-solid-base [&>img]:size-full [&>img]:object-cover', aspect === 'square' ? 'aspect-square' : aspect === 'video' ? 'aspect-video' : aspect === 'fill' ? 'min-h-[120px] flex-1' : 'aspect-[3/4]')}>
        {media}
        {badge && <div className="absolute left-2 top-2 flex">{badge}</div>}
        {actions && (
          <div className="absolute right-2 top-2 flex opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100" onClick={e => e.stopPropagation()}>
            {actions}
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-0.5 px-2 pb-1.5">
        <span className="ds-text-p-sm truncate font-medium text-text-primary">{title}</span>
        {subtitle && <span className="ds-text-p-xs truncate text-text-tertiary">{subtitle}</span>}
        {footer && <div className="pt-1">{footer}</div>}
      </div>
    </div>
  );
}

/** Tiles in as many columns as fit (min 160px; two columns even on a small phone at min 136). */
export function TileGrid({ children, min = 160, className }: { children: ReactNode; min?: number; className?: string }) {
  return (
    <div data-ds-component="TileGrid" className={cn('grid min-w-0 gap-2', className)} style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(${min}px, calc(50% - 4px)), 1fr))` }}>
      {children}
    </div>
  );
}
