'use client';

import { Children, Fragment, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { SPRING, slideVariants, useDirection } from '../motion';
import type { MotionDirection } from '../motion';

/*
  The header of an app window changes with the panel that is open: some islands leave, some arrive,
  some stay (a search the old and the new panel both have). HeaderGroup makes every change move, in
  the direction of the change:

    opening a panel (deeper)   leaving islands slide up and fade; arriving ones rise from below
    going back                 leaving islands slide down and fade; arriving ones drop in from above
    staying                    keeps its element (no remount, no flash) and slides to its new place

  Identity is the child's `key`. Give each island a stable key that names what it is ("search",
  "filters", "new-ticket"); two panels that both show key="search" share one island, which only
  moves and changes its contents in place.

  `depth` says how deep the open panel is (0 = the app's home). AppWindowModal passes its own (1 while
  a Back button shows), so an app gets all of this by giving its islands keys.
*/

export interface HeaderGroupProps {
  /** Islands (or any controls), each with a stable `key`. Falsy children are skipped. */
  children?: ReactNode;
  /** How deep the open panel is; a change sets the direction islands move in. */
  depth?: number;
  /** Or the direction itself, when the caller tracks it. */
  direction?: MotionDirection;
  /** `start` lines them up from the left (leading); `end` from the right (actions). */
  align?: 'start' | 'end';
  className?: string;
  /** Gap between islands, px (WidgeraModal's title row uses 16). */
  gap?: number;
}

export function HeaderGroup({ children, depth = 0, direction, align = 'start', className, gap = 16 }: HeaderGroupProps) {
  const reduced = useReducedMotion() ?? false;
  const inferred = useDirection(depth);
  const dir = direction ?? inferred;
  // Fragments are looked through, so islands passed as <>...</> keep their own keys.
  const flatten = (nodes: ReactNode): ReactElement[] =>
    Children.toArray(nodes).flatMap(n => (isValidElement(n) && n.type === Fragment ? flatten((n.props as { children?: ReactNode }).children) : isValidElement(n) ? [n] : []));
  const items = flatten(children);
  return (
    <LayoutGroup>
      <div data-ds-component="HeaderGroup" className={cn('flex min-w-0 items-center', align === 'end' && 'justify-end', className)} style={{ gap }}>
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          {items.map(child => (
            <motion.div
              key={child.key ?? undefined}
              custom={dir}
              // Position only: a size animation would scale the island's contents while it resizes
              // (a search field widening); widths change by themselves.
              layout="position"
              className="flex shrink-0 items-center"
              variants={reduced ? { enter: { opacity: 0 }, center: { opacity: 1 }, exit: { opacity: 0 } } : slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={reduced ? { duration: 0.12 } : { layout: SPRING.smooth, y: SPRING.smooth, opacity: { duration: 0.18, ease: 'easeOut' } }}
            >
              {child}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </LayoutGroup>
  );
}
