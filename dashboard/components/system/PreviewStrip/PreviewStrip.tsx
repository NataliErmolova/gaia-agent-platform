'use client';

import '../tokens/tokens.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { Skeleton } from '../States/Skeleton';
import { DURATION, SPRING, Swap } from '../motion';

/**
 * A measured grid of 32px preview tiles with a "+N" overflow pill (ui-v2 PreviewStrip, same props
 * and sizes): the strip at the foot of a Customer Center schema card (avatars) or a products card
 * (thumbnails). It knows nothing about what it shows; the caller keys and draws each tile.
 *
 * - With a known `total`, the last slot is the "+N" pill (N = total - shown).
 * - Without one, every slot holds an item and no pill shows, rather than a made-up count.
 *
 * Loading shows shimmering placeholders in every slot; they fade out as the tiles fade in, one
 * after another. A changing count swaps in place.
 */

export const PREVIEW_TILE_SIZE = 32;
export const PREVIEW_TILE_GAP = 4;

/** Short overflow count, so a big "+N" reads as "+1K" rather than "+1042". */
export function formatCountShort(count: number): string {
  if (count >= 1_000_000) return `${Math.floor(count / 1_000_000)}M`;
  if (count >= 1_000) return `${Math.floor(count / 1_000)}K`;
  return String(count);
}

/** Tiles that fit in one row of `width` px: n tiles + (n-1) gaps <= width, at least 1. */
export function tilesPerRow(width: number): number {
  return Math.max(1, Math.floor((width + PREVIEW_TILE_GAP) / (PREVIEW_TILE_SIZE + PREVIEW_TILE_GAP)));
}

export interface PreviewStripProps<T> {
  items: readonly T[];
  /** The true count behind `items`. Known: the last slot becomes "+N". Unknown: no pill. */
  total?: number;
  loading: boolean;
  /** Radius of the placeholders and the pill; the caller's tiles carry their own. */
  shape: 'circle' | 'rounded';
  rows?: number;
  /** Tiles per row before the first measurement lands. */
  initialPerRow?: number;
  getKey: (item: T, index: number) => string;
  renderItem: (item: T, index: number) => ReactNode;
  /** Slots the strip can show (per row x rows), reported whenever a measurement changes it. */
  onCapacityChange?: (slots: number) => void;
  /** Names the strip for screen readers ("Customers in this table"). */
  label?: string;
}

export function PreviewStrip<T>({
  items,
  total,
  loading,
  shape,
  rows = 2,
  initialPerRow = 9,
  getKey,
  renderItem,
  onCapacityChange,
  label,
}: PreviewStripProps<T>) {
  const reduced = useReducedMotion() ?? false;
  const gridRef = useRef<HTMLDivElement>(null);
  const [perRow, setPerRow] = useState(initialPerRow);

  const measure = useCallback(() => {
    const el = gridRef.current;
    if (!el) return;
    setPerRow(tilesPerRow(el.clientWidth));
  }, []);

  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  const totalSlots = perRow * rows;
  useEffect(() => {
    onCapacityChange?.(totalSlots);
  }, [totalSlots, onCapacityChange]);

  const knowsTotal = typeof total === 'number';
  const visibleCount = knowsTotal ? Math.min(items.length, totalSlots - 1) : Math.min(items.length, totalSlots);
  const visible = loading ? [] : items.slice(0, visibleCount);
  const remainingCount = knowsTotal && !loading ? total - visibleCount : 0;

  const radius = shape === 'circle' ? 'rounded-full' : 'rounded-lg';
  const grid: CSSProperties = {
    gridTemplateColumns: `repeat(${perRow}, ${PREVIEW_TILE_SIZE}px)`,
    gap: `${PREVIEW_TILE_GAP}px`,
    justifyContent: 'space-between',
  };
  const tileIn = (i: number) =>
    reduced
      ? { opacity: 1, transition: { duration: DURATION.fade } }
      : { opacity: 1, scale: 1, transition: { ...SPRING.snappy, delay: Math.min(i * 0.02, 0.24), opacity: { duration: DURATION.fade, delay: Math.min(i * 0.02, 0.24) } } };

  return (
    <div data-ds-component="PreviewStrip" className="relative w-full" aria-busy={loading || undefined} aria-label={label} role={label ? 'group' : undefined}>
      <div ref={gridRef} className="grid w-full" style={grid}>
        <AnimatePresence initial={false}>
          {visible.map((item, index) => (
            <motion.div
              key={getKey(item, index)}
              className="size-8"
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.85 }}
              animate={tileIn(index)}
              exit={{ opacity: 0, transition: { duration: DURATION.out } }}
            >
              {renderItem(item, index)}
            </motion.div>
          ))}
          {remainingCount > 0 && (
            <motion.div
              key="more"
              aria-label={`${remainingCount} more`}
              className={cn('flex size-8 items-center justify-center bg-[var(--ds-bg-surface-gray-fill-tertiary)] text-[10px] font-semibold text-text-tertiary tabular-nums', radius)}
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.85 }}
              animate={tileIn(visible.length)}
              exit={{ opacity: 0, transition: { duration: DURATION.out } }}
            >
              <Swap id={remainingCount} className="inline-flex">
                +{formatCountShort(remainingCount)}
              </Swap>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {/* Placeholders on their own layer over the same grid, so they fade out while the tiles fade in. */}
      <AnimatePresence initial={false}>
        {loading && (
          <motion.div
            key="skeletons"
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 grid w-full"
            style={grid}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: DURATION.fade } }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
          >
            {Array.from({ length: totalSlots }).map((_, i) => (
              <Skeleton key={`skeleton-${i}`} rounded={shape === 'circle' ? 'full' : 'md'} className={cn('size-8', radius)} style={{ animationDelay: `${i * 50}ms` }} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      {/* While loading the real grid is empty: hold the strip's height so nothing below jumps. */}
      {loading && <div aria-hidden style={{ height: rows * PREVIEW_TILE_SIZE + (rows - 1) * PREVIEW_TILE_GAP }} />}
    </div>
  );
}

export default PreviewStrip;
