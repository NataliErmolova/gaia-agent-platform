'use client';

import '../tokens/tokens.css';
import '../tokens/semantic.css';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';

/*
  The skeleton family: one placeholder primitive (Skeleton), one row (SkeletonRow), a run of rows
  (SkeletonRows) and one card (SkeletonCard). Each row and card has a `variant` for every shape the
  apps load into, so a list never jumps when its content hands over:

    SkeletonRow   line    a bare list line: avatar, two lines, a trailing pill (no background)
                  tile    a white 20px-radius tile (StateBlock's loading rows)
                  raised  a ringed 24px-radius row with a 40px disc (the layers kit's 72px rows)
                  layer   a layer row (24px radius, layer edge) that shimmers as one band (Products)
    SkeletonCard  default a bordered card: avatar and title, three lines
                  section a ringed section card: a title line and `lines` lines under it
                  layer   a layer section card that shimmers as one band (Products)

  Bigger shapes (a well of pill rows, fields, a section, a whole panel) are SkeletonPills,
  SkeletonFields, SkeletonSection and SkeletonPanel; Loadable crossfades any skeleton into content.
*/

/**
 * A placeholder block that shimmers while content loads; match the shape of what will appear.
 * `tone="soft"`: a translucent fill and a faint sweep, for placeholders on a tinted panel (an editor's
 * side columns) where the solid block and its white sweep glow too hard (owner, 2026-12-02).
 */
export function Skeleton({ className, rounded = 'md', tone = 'solid', ...rest }: HTMLAttributes<HTMLDivElement> & { rounded?: 'md' | 'full' | 'lg'; tone?: 'solid' | 'soft' }) {
  return (
    <div
      aria-hidden
      data-ds-component="Skeleton"
      data-tone={tone === 'soft' ? 'soft' : undefined}
      className={cn(
        'relative overflow-hidden',
        tone === 'soft' ? 'bg-gray-fill-quaternary' : 'bg-[var(--ds-bg-surface-gray-fill-tertiary)]',
        rounded === 'full' ? 'rounded-full' : rounded === 'lg' ? 'rounded-[var(--ds-radius-5xl)]' : 'rounded-[var(--ds-radius-sm)]',
        'after:absolute after:inset-0 after:-translate-x-full after:animate-[ds-shimmer_1.4s_ease-in-out_infinite] motion-reduce:after:hidden',
        tone === 'soft'
          ? 'after:bg-[linear-gradient(90deg,transparent,var(--gray-fill-quaternary),transparent)]'
          : 'after:bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.35),transparent)]',
        className
      )}
      {...rest}
    />
  );
}

/** The band that crosses a whole `layer` row or card (the parts inside don't shimmer on their own). */
const BAND =
  "relative overflow-hidden after:absolute after:inset-0 after:-translate-x-full after:content-[''] after:animate-[ds-shimmer_1.6s_ease-in-out_infinite] after:bg-[linear-gradient(100deg,transparent_20%,var(--bg-opacity-white-tertiary)_50%,transparent_80%)] motion-reduce:after:animate-none motion-reduce:after:opacity-0";
/** A flat bar inside a `layer` skeleton (site gray fills, fully round). */
const bar = (strong: boolean) => cn('block h-3 rounded-full', strong ? 'bg-gray-fill-tertiary' : 'bg-gray-fill-quaternary');

export type SkeletonRowVariant = 'line' | 'tile' | 'raised' | 'layer';

export interface SkeletonRowProps {
  /** The row's shape. Default `line`. */
  variant?: SkeletonRowVariant;
  /** The leading disc. Default true. */
  avatar?: boolean;
}

/** One list row loading, in the shape of the rows it hands over to. */
export function SkeletonRow({ variant = 'line', avatar = true }: SkeletonRowProps) {
  if (variant === 'tile')
    return (
      <div aria-hidden data-ds-component="SkeletonRow" className="flex items-center gap-3 rounded-[20px] bg-bg-solid-primary px-3 py-3">
        {avatar && <Skeleton rounded="full" className="size-9 shrink-0" />}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="h-3 w-2/5" />
          <Skeleton className="h-3 w-4/5" />
        </div>
      </div>
    );
  if (variant === 'raised')
    return (
      <div aria-hidden="true" data-ds-component="SkeletonRow" className="relative ds-ring flex w-full min-w-0 shrink-0 items-center gap-3 rounded-[24px] bg-bg-solid-primary p-4 [box-shadow:var(--sys-shadow-card)]">
        {avatar && <Skeleton rounded="full" className="size-10 shrink-0" />}
        <span className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-3 w-3/4 opacity-70" />
        </span>
      </div>
    );
  if (variant === 'layer')
    return (
      <div
        aria-hidden="true"
        data-ds-component="SkeletonRow"
        className={cn(
          'flex w-full min-w-0 shrink-0 items-center gap-2 rounded-4xl border border-[color:var(--layer-edge-stroke)] bg-[var(--layer-surface-fill)] p-4 text-left',
          BAND
        )}
      >
        {avatar && <span className="block h-10 w-10 shrink-0 rounded-full bg-gray-fill-tertiary" />}
        <span className="flex flex-1 flex-col gap-2">
          <span className={cn(bar(true), 'w-1/2')} />
          <span className={cn(bar(false), 'w-3/4')} />
        </span>
      </div>
    );
  return (
    <div data-ds-component="SkeletonRow" className="flex items-center gap-3 py-2">
      {avatar && <Skeleton rounded="full" className="size-8 shrink-0" />}
      <div className="flex flex-1 flex-col gap-1.5">
        <Skeleton className="h-3.5 w-2/5" />
        <Skeleton className="h-3 w-3/5" />
      </div>
      <Skeleton rounded="full" className="h-6 w-16" />
    </div>
  );
}

export interface SkeletonRowsProps extends SkeletonRowProps {
  /** How many rows. Default 3. */
  count?: number;
  /** What is loading, for screen readers. Default "Loading". */
  label?: string;
  className?: string;
}

/** A list loading: `count` rows 8px apart, announced once as loading. */
export function SkeletonRows({ count = 3, variant = 'line', avatar = true, label = 'Loading', className }: SkeletonRowsProps) {
  return (
    <div role="status" aria-label={label} data-ds-component="SkeletonRows" className={cn('flex flex-col gap-2', className)}>
      {Array.from({ length: count }, (_, index) => (
        <SkeletonRow key={index} variant={variant} avatar={avatar} />
      ))}
    </div>
  );
}

export type SkeletonCardVariant = 'default' | 'section' | 'layer';

export interface SkeletonCardProps {
  /** The card's shape. Default `default`. */
  variant?: SkeletonCardVariant;
  /** Lines under the title (`section` and `layer`; default 2). */
  lines?: number;
}

/** A card loading: its title line and a few lines of body. */
export function SkeletonCard({ variant = 'default', lines = 2 }: SkeletonCardProps = {}) {
  if (variant === 'section')
    return (
      <div aria-hidden="true" data-ds-component="SkeletonCard" className="relative ds-ring flex min-w-0 flex-col gap-4 rounded-4xl bg-bg-solid-primary p-4 [box-shadow:var(--sys-shadow-raised)]">
        <Skeleton className="h-4 w-1/3" />
        {Array.from({ length: lines }, (_, index) => (
          <Skeleton key={index} className="h-3 opacity-70" style={{ width: `${80 - index * 15}%` }} />
        ))}
      </div>
    );
  if (variant === 'layer')
    return (
      <div
        aria-hidden="true"
        data-ds-component="SkeletonCard"
        className={cn(
          'flex min-w-0 flex-col gap-4 rounded-4xl border-b border-[color:var(--layer-edge-stroke)] bg-[var(--layer-surface-fill)] p-4 [box-shadow:var(--box-shadow-section-card)]',
          BAND
        )}
      >
        <span className={cn(bar(true), 'w-1/3')} />
        {Array.from({ length: lines }, (_, index) => (
          <span key={index} className={cn(bar(false), 'w-3/4')} />
        ))}
      </div>
    );
  return (
    <div data-ds-component="SkeletonCard" className="flex flex-col gap-3 rounded-[var(--ds-radius-6xl)] border border-[color:var(--sys-border)] bg-[var(--sys-surface)] p-4">
      <div className="flex items-center gap-3">
        <Skeleton rounded="full" className="size-8" />
        <Skeleton className="h-4 w-1/3" />
      </div>
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-5/6" />
      <Skeleton className="h-3 w-2/3" />
    </div>
  );
}
