'use client';

import type { ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { Skeleton } from '../States/Skeleton';

/*
  Layered skeletons: placeholders in the shapes the system's screens are made of (section cards,
  wells of pill rows, form fields), so loading content holds the same layout it will fill. Loadable
  swaps a skeleton for the content with a crossfade, never a jump. The shells (Modal, Sheet,
  CardStack panels, LayerPanel, AppPanel, AppWindowModal) take `loading` and use these by themselves.
*/

/** A well of pill rows (a list loading). */
export function SkeletonPills({ rows = 3, avatar = false, className }: { rows?: number; avatar?: boolean; className?: string }) {
  return (
    <div aria-hidden className={cn('flex flex-col gap-2 rounded-3xl border border-stroke-secondary bg-bg-opacity-gray-secondary p-2', className)}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-12 items-center gap-3 rounded-full relative ds-ring bg-bg-solid-primary px-4 [box-shadow:var(--sys-shadow-card)]">
          {avatar && <Skeleton rounded="full" className="size-7 shrink-0" />}
          <Skeleton className="h-3" style={{ width: `${[52, 38, 46, 30, 58][i % 5]}%` }} />
          <Skeleton rounded="full" className="ml-auto h-5 w-12 opacity-70" />
        </div>
      ))}
    </div>
  );
}

/** Form fields loading: a label and a 40px field box each. */
export function SkeletonFields({ fields = 3, className }: { fields?: number; className?: string }) {
  return (
    <div aria-hidden className={cn('flex flex-col gap-4', className)}>
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-10 w-full rounded-[var(--ds-radius-md)]" />
        </div>
      ))}
    </div>
  );
}

/** A section card loading: its title, a line under it, and a well of rows. */
export function SkeletonSection({ rows = 3, avatar = false, className }: { rows?: number; avatar?: boolean; className?: string }) {
  return (
    <div aria-hidden className={cn('flex flex-col gap-4 rounded-4xl relative ds-ring bg-bg-solid-primary p-5 [box-shadow:var(--sys-shadow-raised)]', className)}>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-3 w-1/2 opacity-70" />
      </div>
      <SkeletonPills rows={rows} avatar={avatar} />
    </div>
  );
}

/** A whole panel loading (the shells' default): two section cards. */
export function SkeletonPanel({ sections = 2, className }: { sections?: number; className?: string }) {
  return (
    <div aria-busy className={cn('flex flex-col gap-3', className)}>
      {Array.from({ length: sections }, (_, i) => (
        <SkeletonSection key={i} rows={i === 0 ? 3 : 2} avatar={i === 0} />
      ))}
    </div>
  );
}

/**
 * Shows `skeleton` while `loading`, the content after, crossfading between them (the skeleton
 * fades out as the content fades in, in the same place). Default skeleton: SkeletonPanel.
 */
export function Loadable({ loading, skeleton, className, children }: { loading: boolean; skeleton?: ReactNode; className?: string; children: ReactNode }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <div className={cn('relative', className)} aria-busy={loading || undefined}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={loading ? 'skeleton' : 'content'}
          initial={{ opacity: 0, ...(reduced || loading ? {} : { y: 4 }) }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.14 } }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
        >
          {loading ? skeleton ?? <SkeletonPanel /> : children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
