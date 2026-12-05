'use client';
import { Children, isValidElement, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { Collapse, SPRING } from '../motion';
export interface BranchProps {
    children: ReactNode;
    open?: boolean;
    lineX?: number;
    indent?: number;
    gap?: number;
    'aria-label'?: string;
    className?: string;
}
const LINE = 'border-[1.5px] border-t-0 border-r-0 border-[color:var(--ds-stroke-default-accent-primary)]';
export function Branch({ children, open = true, lineX = 36, indent = 56, gap = 8, className, ...rest }: BranchProps) {
    const reduced = useReducedMotion() ?? false;
    const rows = Children.toArray(children).filter(isValidElement);
    const elbow = Math.min(14, indent - lineX);
    return (<Collapse open={open && rows.length > 0} bleed={8}>
      <div role="group" aria-label={rest['aria-label']} data-ds-component="Branch" className={cn('flex flex-col', className)} style={{ gap, paddingTop: gap, paddingLeft: indent }}>
        {rows.map((row, i) => {
            const last = i === rows.length - 1;
            return (<motion.div key={row.key ?? i} className="relative min-w-0" initial={reduced ? { opacity: 0 } : { opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0, transition: reduced ? { duration: 0.15 } : { ...SPRING.smooth, delay: 0.03 * i } }}>
              
              <span aria-hidden className={cn('pointer-events-none absolute border-b-0', LINE)} style={{ left: lineX - indent, top: -gap, height: last ? `calc(50% + ${gap}px - ${elbow}px)` : `calc(100% + ${gap}px)` }}/>
              <span aria-hidden className={cn('pointer-events-none absolute', LINE)} style={{ left: lineX - indent, top: `calc(50% - ${elbow}px)`, height: elbow, width: indent - lineX, borderBottomLeftRadius: elbow }}/>
              {row}
            </motion.div>);
        })}
      </div>
    </Collapse>);
}
export interface TreeGuidesProps {
    depth: number;
    last: boolean;
    continues: readonly boolean[];
    hasChildren: boolean;
    icon: ReactNode;
    indent?: number;
    iconSize?: number;
    className?: string;
}
export function TreeGuides({ depth, last, continues, hasChildren, icon, indent = 28, iconSize = 32, className }: TreeGuidesProps) {
    const half = iconSize / 2;
    const elbow = Math.min(10, indent - half);
    const up = 'calc(-1 * (var(--ds-cell-py, 10px) + var(--ds-row-gap, 16px)))';
    const down = 'calc(-1 * var(--ds-cell-py, 10px))';
    const x = (level: number) => level * indent + half;
    return (<span data-ds-component="TreeGuides" className={cn('relative flex shrink-0 items-center self-stretch', className)} style={{ paddingLeft: depth * indent }}>
      
      {continues.map((on, level) => on ? <span key={level} aria-hidden className={cn('pointer-events-none absolute border-b-0', LINE)} style={{ left: x(level), top: up, bottom: down }}/> : null)}
      {depth > 0 && (<>
          
          <span aria-hidden className={cn('pointer-events-none absolute border-b-0', LINE)} style={last ? { left: x(depth - 1), top: up, height: `calc(50% - ${elbow}px - (${up}))` } : { left: x(depth - 1), top: up, bottom: down }}/>
          <span aria-hidden className={cn('pointer-events-none absolute', LINE)} style={{ left: x(depth - 1), top: `calc(50% - ${elbow}px)`, height: elbow, width: depth * indent - x(depth - 1), borderBottomLeftRadius: elbow }}/>
        </>)}
      
      {hasChildren && <span aria-hidden className={cn('pointer-events-none absolute border-b-0', LINE)} style={{ left: x(depth), top: `calc(50% + ${half}px)`, bottom: down }}/>}
      <span className="relative flex shrink-0" style={{ width: iconSize, height: iconSize }}>
        {icon}
      </span>
    </span>);
}
