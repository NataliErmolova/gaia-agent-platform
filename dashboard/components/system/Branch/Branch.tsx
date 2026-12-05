'use client';

import { Children, isValidElement, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { Collapse, SPRING } from '../motion';

/*
  Branch: rows that belong to the card above them, hung off a thin tree line. The line drops from
  under the parent card along the left, and a rounded elbow turns into each child row; the last
  elbow ends the line. Use it for children shown in place of a panel (a catalogue's collections,
  a section's tools), never for a flat list.

  `open` folds the whole branch (Collapse); the rows build out one after another.
*/

export interface BranchProps {
  /** The child rows, in order. Each child is one branch. */
  children: ReactNode;
  /** Shown or folded away under its parent (animated). Leave out for an always-open branch. */
  open?: boolean;
  /** Where the line runs, from the left edge of the branch (centre of the parent's icon disc). */
  lineX?: number;
  /** How far in the child rows start. */
  indent?: number;
  /** The gap between rows, which the line bridges. Match the parent list's gap. */
  gap?: number;
  'aria-label'?: string;
  className?: string;
}

// 1.5px in the tertiary text grey: quiet, but it reads on white in light mode and on black in dark.
const LINE = 'border-[1.5px] border-t-0 border-r-0 border-[color:var(--ds-stroke-default-accent-primary)]';

export function Branch({ children, open = true, lineX = 36, indent = 56, gap = 8, className, ...rest }: BranchProps) {
  const reduced = useReducedMotion() ?? false;
  const rows = Children.toArray(children).filter(isValidElement);
  const elbow = Math.min(14, indent - lineX);
  return (
    // The fold clips: `bleed` keeps 8px of room under the last row for its shadow, without moving the layout.
    <Collapse open={open && rows.length > 0} bleed={8}>
      <div role="group" aria-label={rest['aria-label']} data-ds-component="Branch" className={cn('flex flex-col', className)} style={{ gap, paddingTop: gap, paddingLeft: indent }}>
        {rows.map((row, i) => {
          const last = i === rows.length - 1;
          return (
            <motion.div
              key={row.key ?? i}
              className="relative min-w-0"
              initial={reduced ? { opacity: 0 } : { opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0, transition: reduced ? { duration: 0.15 } : { ...SPRING.smooth, delay: 0.03 * i } }}
            >
              {/* The line: straight from above (the parent or the previous row), on past this row unless
                  it is the last; one curve turns from it into this row's middle. */}
              <span
                aria-hidden
                className={cn('pointer-events-none absolute border-b-0', LINE)}
                style={{ left: lineX - indent, top: -gap, height: last ? `calc(50% + ${gap}px - ${elbow}px)` : `calc(100% + ${gap}px)` }}
              />
              <span
                aria-hidden
                className={cn('pointer-events-none absolute', LINE)}
                style={{ left: lineX - indent, top: `calc(50% - ${elbow}px)`, height: elbow, width: indent - lineX, borderBottomLeftRadius: elbow }}
              />
              {row}
            </motion.div>
          );
        })}
      </div>
    </Collapse>
  );
}

/*
  TreeGuides (owner, 2026-11-25): the same tree line for rows of a table (a place and its branches).
  Put it at the start of a row's first cell around the row's icon; it indents the icon by its depth
  and draws, from under each parent's icon, the line down to its children with a rounded elbow into
  each child's icon. The line runs through the gaps between rows; the table's cells tell it their
  padding (--ds-cell-py, RowTableCell) and the gap between rows (--ds-row-gap, RowTableBody).
*/

export interface TreeGuidesProps {
  /** 0 for a top row. */
  depth: number;
  /** The last of its parent's children: its line ends at its elbow. */
  last: boolean;
  /** For each ancestor level above the parent (0 .. depth - 2): whether that level's line runs on past this row. */
  continues: readonly boolean[];
  /** It has children below it: a short line drops from under its icon. */
  hasChildren: boolean;
  /** The row's icon (a disc of `iconSize`). */
  icon: ReactNode;
  /** How far in each level is, px. Default 28. */
  indent?: number;
  /** The icon's size, px. Default 32. */
  iconSize?: number;
  className?: string;
}

export function TreeGuides({ depth, last, continues, hasChildren, icon, indent = 28, iconSize = 32, className }: TreeGuidesProps) {
  const half = iconSize / 2;
  const elbow = Math.min(10, indent - half);
  const up = 'calc(-1 * (var(--ds-cell-py, 10px) + var(--ds-row-gap, 16px)))';
  const down = 'calc(-1 * var(--ds-cell-py, 10px))';
  const x = (level: number) => level * indent + half;
  return (
    <span data-ds-component="TreeGuides" className={cn('relative flex shrink-0 items-center self-stretch', className)} style={{ paddingLeft: depth * indent }}>
      {/* The lines of the levels above that run on past this row. */}
      {continues.map((on, level) =>
        on ? <span key={level} aria-hidden className={cn('pointer-events-none absolute border-b-0', LINE)} style={{ left: x(level), top: up, bottom: down }} /> : null
      )}
      {depth > 0 && (
        <>
          {/* Its own line, from its parent down to this row, on past it unless it is the last child. */}
          <span
            aria-hidden
            className={cn('pointer-events-none absolute border-b-0', LINE)}
            style={last ? { left: x(depth - 1), top: up, height: `calc(50% - ${elbow}px - (${up}))` } : { left: x(depth - 1), top: up, bottom: down }}
          />
          <span
            aria-hidden
            className={cn('pointer-events-none absolute', LINE)}
            style={{ left: x(depth - 1), top: `calc(50% - ${elbow}px)`, height: elbow, width: depth * indent - x(depth - 1), borderBottomLeftRadius: elbow }}
          />
        </>
      )}
      {/* Down from under its icon to its first child. */}
      {hasChildren && <span aria-hidden className={cn('pointer-events-none absolute border-b-0', LINE)} style={{ left: x(depth), top: `calc(50% + ${half}px)`, bottom: down }} />}
      <span className="relative flex shrink-0" style={{ width: iconSize, height: iconSize }}>
        {icon}
      </span>
    </span>
  );
}
