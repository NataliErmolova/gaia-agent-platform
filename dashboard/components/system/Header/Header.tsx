'use client';
import { Children, Fragment, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { SPRING, slideVariants, useDirection } from '../motion';
import type { MotionDirection } from '../motion';
export interface HeaderGroupProps {
    children?: ReactNode;
    depth?: number;
    direction?: MotionDirection;
    align?: 'start' | 'end';
    className?: string;
    gap?: number;
}
export function HeaderGroup({ children, depth = 0, direction, align = 'start', className, gap = 16 }: HeaderGroupProps) {
    const reduced = useReducedMotion() ?? false;
    const inferred = useDirection(depth);
    const dir = direction ?? inferred;
    const flatten = (nodes: ReactNode): ReactElement[] => Children.toArray(nodes).flatMap(n => (isValidElement(n) && n.type === Fragment ? flatten((n.props as {
        children?: ReactNode;
    }).children) : isValidElement(n) ? [n] : []));
    const items = flatten(children);
    return (<LayoutGroup>
      <div data-ds-component="HeaderGroup" className={cn('flex min-w-0 items-center', align === 'end' && 'justify-end', className)} style={{ gap }}>
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          {items.map(child => (<motion.div key={child.key ?? undefined} custom={dir} layout="position" className="flex shrink-0 items-center" variants={reduced ? { enter: { opacity: 0 }, center: { opacity: 1 }, exit: { opacity: 0 } } : slideVariants} initial="enter" animate="center" exit="exit" transition={reduced ? { duration: 0.12 } : { layout: SPRING.smooth, y: SPRING.smooth, opacity: { duration: 0.18, ease: 'easeOut' } }}>
              {child}
            </motion.div>))}
        </AnimatePresence>
      </div>
    </LayoutGroup>);
}
