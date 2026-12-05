'use client';

import type { ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';

export type CarouselItemSize = 'sm' | 'md' | 'lg';

/** How much of the row one item takes: the next one always peeks in at the edge, so the row reads as scrollable. */
const ITEM: Record<CarouselItemSize, string> = {
  sm: 'calc((100% - 24px) / 3.3)',
  md: 'calc((100% - 16px) / 2.3)',
  lg: 'calc((100% - 8px) / 1.25)',
};

export interface CarouselProps {
  /** Its name for screen readers (the section it sits in usually names it). */
  'aria-label'?: string;
  /** `md` (default): a little over two items in view; `sm` over three; `lg` one and a peek. */
  itemSize?: CarouselItemSize;
  /** The items, keyed. Each direct child is one item; an AnimatePresence of keyed items works too. */
  children: ReactNode;
  className?: string;
  ref?: Ref<HTMLDivElement>;
  [key: `data-${string}`]: string | boolean | undefined;
}

/**
 * A horizontal row of same-size items that scrolls sideways (a gallery of looks, a strip of cards):
 * 8px apart, snapping to each item's start, the scrollbar hidden as everywhere in the system. Items
 * are sized by the row (tokens/semantic.css), so a keyed item keeps its own enter and exit motion.
 */
export function Carousel({ itemSize = 'md', className, children, ref, ...rest }: CarouselProps) {
  return (
    <div
      {...rest}
      ref={ref}
      role="group"
      data-ds-component="Carousel"
      data-ds-scroll-root=""
      style={{ ['--ds-carousel-item' as string]: ITEM[itemSize] }}
      // 8px of room on every side: a scrolling row clips both ways, so its cards' shadows need it.
      className={cn('relative flex min-w-0 snap-x snap-mandatory scroll-px-2 gap-2 overflow-x-auto overscroll-x-contain p-2', className)}
    >
      {children}
    </div>
  );
}
