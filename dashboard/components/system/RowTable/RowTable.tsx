'use client';

import { Children, createContext, useContext, useRef } from 'react';
import type { HTMLAttributes, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { AiCollectionContext } from '@/lib/ai/react/collection';
import type { AiCollectionBinding } from '@/lib/ai/react/collection';
import { useAiButton } from '@/components/ui/aiShell';
import { SPRING } from '../motion';
import { Skeleton } from '../States/Skeleton';
import { Tooltip } from '../Menu/Menu';
import { deprecated } from '../vocabulary';
import '../tokens/semantic.css';

/*
  RowTable: the website's table (ui-v2 Table, 17 files; the Customer Center's lists). Not a classic
  grid of lines but the layer language: a glass header pill with each column's name on a chip, and
  every record its own white card in the column grid.

    <RowTable columns="2fr 1fr 1fr" collection={binding}>
      <RowTableHeader>
        <RowTableHeaderCell sort={sort.name} onSort={…}>Customer</RowTableHeaderCell>…
      </RowTableHeader>
      <RowTableBody loading={loading} empty={<EmptyState …/>}>
        {rows.map(r => <RowTableRow key={r.id} onClick={…}>…cells…</RowTableRow>)}
      </RowTableBody>
    </RowTable>

  Rows arrive with a small rise and leave shrinking away while the others close the gap; while
  loading, the body shows skeleton rows in the same grid; with no rows, the empty state.
*/

/** Row height: `comfortable` (the default) or `compact` (narrower rows for dense lists). */
export type RowTableDensity = 'comfortable' | 'compact';
/**
 * Space around the table: `padded` (the default, a page of its own), `flush` (aligned with what is
 * beside it: no side padding, no header top gap) or `embedded` (a table inside a panel or a section:
 * no side padding, as tall as its rows, still scrolling sideways past `minWidth`; the header keeps its gap).
 */
export type RowTableInset = 'padded' | 'flush' | 'embedded';

// --ds-cell-py: the cell's own top and bottom padding, for parts that reach past it (TreeGuides).
const CELL_PAD: Record<RowTableDensity, string> = {
  comfortable: 'px-2 py-2 sm-layout:px-4 sm-layout:py-4 [--ds-cell-py:8px] sm-layout:[--ds-cell-py:16px]',
  compact: 'px-2 py-1.5 sm-layout:px-4 sm-layout:py-2.5 [--ds-cell-py:6px] sm-layout:[--ds-cell-py:10px]',
};
type Ctx = { template: string; count: number; density: RowTableDensity; inset: RowTableInset };
const Columns = createContext<Ctx>({ template: '1fr', count: 1, density: 'comfortable', inset: 'padded' });

export interface RowTableProps {
  children: ReactNode;
  /** The column grid (CSS grid-template-columns), shared by the header and every row. */
  columns: string;
  minWidth?: string;
  maxWidth?: string;
  className?: string;
  innerClassName?: string;
  /** The table's Assistant binding (`useAiCollection`): the table is the described collection. */
  collection?: AiCollectionBinding;
  /** Row height. Default `comfortable`. */
  density?: RowTableDensity;
  /** `flush` drops the table's own padding and the header's top gap; `embedded` sits inside a panel (no side padding, height of its rows). Default `padded`. */
  inset?: RowTableInset;
  /** `false`: the table grows with its rows and the page around it scrolls (the header still sticks). Default `true`. */
  scroll?: boolean;
  /** @deprecated Omit this. System scrollbars are always hidden. */
  scrollbar?: 'hidden' | 'visible';
}

export function RowTable({ children, columns, minWidth, maxWidth, className, innerClassName, collection, density = 'comfortable', inset = 'padded', scroll = true, scrollbar }: RowTableProps) {
  if (scrollbar === 'visible') deprecated('RowTable', 'scrollbar="visible"', 'omitting scrollbar');
  const count = columns.trim().split(/\s+(?![^(]*\))/).length;
  const body = (
    <Columns.Provider value={{ template: columns, count, density, inset }}>
      <div
        ref={collection?.ref}
        {...collection?.props}
        data-ds-component="RowTable"
        className={cn(
          'w-full',
          scroll ? (inset === 'embedded' ? 'h-auto overflow-auto' : 'h-full overflow-auto') : 'h-auto overflow-visible',
          inset === 'padded' && 'px-4 sm-layout:px-8',
          className
        )}
      >
        <div className={cn('mx-auto min-h-full', innerClassName)} style={{ ...(minWidth && { minWidth }), ...(maxWidth && { maxWidth }) }}>
          {children}
        </div>
      </div>
    </Columns.Provider>
  );
  return collection ? <AiCollectionContext.Provider value={collection.context}>{body}</AiCollectionContext.Provider> : body;
}

/**
 * The glass header pill, sticky over the rows while they scroll, on the system header blur (as every
 * panel header). Inside a ScrollContainer with `bleed`, it sticks at the scroll area's real edge and
 * its blur covers the strip above it, so rows never show between it and the edge.
 */
export function RowTableHeader({ children, className }: { children: ReactNode; className?: string }) {
  const { template, inset } = useContext(Columns);
  return (
    <div
      className={cn(
        'header-backdrop-blur sticky top-[calc(var(--sc-bleed,0px)*-1)] z-10 pb-3',
        inset === 'flush' ? 'pt-[var(--sc-bleed,0px)]' : 'pt-[calc(var(--sc-bleed,0px)+16px)]',
        'mt-[calc(var(--sc-bleed,0px)*-1)]',
        className
      )}
    >
      <div className="group/header grid w-full items-center rounded-full relative ds-ring backdrop-blur-[12px] shadow-blur-container" style={{ gridTemplateColumns: template }}>
        {children}
      </div>
    </div>
  );
}

export type SortDirection = 'asc' | 'desc' | null;

export interface RowTableHeaderCellProps {
  children?: ReactNode;
  className?: string;
  /** The column's current sort; with `onSort` the chip becomes a sort button (Assistant can press it). */
  sort?: SortDirection;
  onSort?: () => void;
  /**
   * Makes the column resizable (added for the Campaigns rebuild, 2026-12-02): a handle on the cell's right
   * edge. Dragging (or Left/Right arrows on the focused handle) reports the column's new width in px,
   * at least `minWidth` (default 72); a double-click (or Enter) calls `onReset`. The table's `columns`
   * template is the app's: give the column `${width}px` there.
   */
  resize?: { onWidth: (px: number) => void; onReset?: () => void; minWidth?: number; label?: string };
  /**
   * What the column counts (added for the Analytics rebuild, 2026-12-02): the name gets a dotted underline and
   * shows it in a tooltip on hover or keyboard focus (no (?) icon, so narrow columns keep their name). The name
   * stays on one line and cuts with an ellipsis; the tooltip starts with the full name.
   */
  help?: ReactNode;
}

function ResizeHandle({ cell, resize }: { cell: () => HTMLElement | null; resize: NonNullable<RowTableHeaderCellProps['resize']> }) {
  const min = resize.minWidth ?? 72;
  const width = () => cell()?.getBoundingClientRect().width ?? min;
  return (
    <span
      role="separator"
      aria-orientation="vertical"
      aria-label={resize.label ?? 'Resize column'}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      data-ai-skip="column widths are the member's own layout"
      onPointerDown={e => {
        e.preventDefault();
        e.stopPropagation();
        const start = e.clientX;
        const from = width();
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        const move = (ev: PointerEvent) => resize.onWidth(Math.max(min, Math.round(from + ev.clientX - start)));
        const up = () => {
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      }}
      onDoubleClick={e => {
        e.stopPropagation();
        resize.onReset?.();
      }}
      onClick={e => e.stopPropagation()}
      onKeyDown={e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          resize.onWidth(Math.max(min, Math.round(width() + (e.key === 'ArrowRight' ? 16 : -16))));
        } else if (e.key === 'Enter') resize.onReset?.();
      }}
      className="group/resize absolute inset-y-1 right-0 z-[1] flex w-3 cursor-col-resize touch-none items-center justify-center outline-none"
    >
      <span aria-hidden className="h-5 w-[3px] rounded-full bg-[var(--ds-text-default-tertiary)] opacity-0 transition-opacity duration-150 group-hover/header:opacity-60 group-hover/resize:opacity-100 group-focus-visible/resize:opacity-100" />
    </span>
  );
}

/** A column's name on a chip; sortable when given `onSort`, resizable when given `resize`. */
export function RowTableHeaderCell({ children, className, sort = null, onSort, resize, help }: RowTableHeaderCellProps) {
  const cellRef = useRef<HTMLDivElement>(null);
  const label = typeof children === 'string' ? children : undefined;
  const ai = useAiButton<HTMLButtonElement>({ ai: onSort ? { label: label ? `Sort by ${label}` : 'Sort', effect: 'view' } : false, children });
  const chip = 'inline-flex h-6 min-w-0 items-center justify-center gap-1.5 rounded-full border border-stroke-secondary bg-bg-solid-primary px-2 text-[12px] font-medium text-text-tertiary [box-shadow:var(--sys-shadow-card)] sm-layout:h-8 sm-layout:min-w-8 sm-layout:px-3';
  return (
    <div ref={cellRef} className={cn('min-w-0 px-2 py-2 sm-layout:px-3 sm-layout:py-3', resize && 'relative', className)} aria-sort={onSort ? (sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : 'none') : undefined}>
      {children != null &&
        (onSort ? (
          <button type="button" ref={ai.ref} {...ai.props} onClick={onSort} className={cn(chip, 'cursor-pointer outline-none transition-colors hover:text-text-secondary focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]', sort && 'text-text-primary')}>
            {children}
            <svg viewBox="0 0 10 14" fill="none" aria-hidden className="h-3.5 w-2.5 shrink-0">
              <path d="M2 5.5 5 2.5l3 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" opacity={sort === 'asc' ? 1 : 0.35} />
              <path d="M2 8.5l3 3 3-3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" opacity={sort === 'desc' ? 1 : 0.35} />
            </svg>
          </button>
        ) : help != null ? (
          <Tooltip content={<>{label && <strong className="font-semibold">{label}: </strong>}{help}</>} side="bottom">
            <span tabIndex={0} className={cn(chip, 'max-w-full cursor-help whitespace-nowrap outline-none focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]')}>
              <span className="min-w-0 truncate underline decoration-dotted decoration-1 underline-offset-4">{children}</span>
            </span>
          </Tooltip>
        ) : (
          <span className={chip}>{children}</span>
        ))}
      {resize && <ResizeHandle cell={() => cellRef.current} resize={resize} />}
    </div>
  );
}

export interface RowTableBodyProps {
  children?: ReactNode;
  className?: string;
  /** Shows skeleton rows in the same grid instead of the rows. */
  loading?: boolean;
  /** How many skeleton rows (default 6). */
  skeletonRows?: number;
  /** Shown when there are no rows (and not loading). */
  empty?: ReactNode;
}

/** The rows, 16px apart. Keyed rows animate in and out; while loading, skeleton rows hold their place. */
export function RowTableBody({ children, className, loading = false, skeletonRows = 6, empty }: RowTableBodyProps) {
  const { template, count, density } = useContext(Columns);
  const hasRows = Children.toArray(children).length > 0;
  return (
    <div data-ds-component="RowTableBody" aria-busy={loading || undefined} className={cn('flex flex-col gap-4 pb-2 [--ds-row-gap:16px]', className)}>
      {loading ? (
        Array.from({ length: skeletonRows }, (_, i) => (
          <div key={`sk-${i}`} aria-hidden className="grid w-full items-center rounded-2xl relative ds-ring bg-bg-solid-primary [box-shadow:var(--sys-shadow-card)]" style={{ gridTemplateColumns: template }}>
            {Array.from({ length: count }, (_, c) => (
              <div key={c} className={cn(CELL_PAD[density], 'flex min-w-0 items-center gap-3')}>
                {c === 0 && <Skeleton rounded="full" className="size-10 shrink-0" />}
                <span className="flex min-w-0 flex-1 flex-col gap-2">
                  <Skeleton className={cn('h-3', c === 0 ? 'w-3/5' : 'w-1/2')} />
                  {c === 0 && <Skeleton className="h-3 w-2/5 opacity-70" />}
                </span>
              </div>
            ))}
          </div>
        ))
      ) : !hasRows && empty ? (
        <div className="py-10">{empty}</div>
      ) : (
        <AnimatePresence initial={false} mode="popLayout">
          {children}
        </AnimatePresence>
      )}
    </div>
  );
}

export interface RowTableRowProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'className' | 'onClick' | 'style' | 'onAnimationStart' | 'onDragStart' | 'onDragEnd' | 'onDrag'> {
  children: ReactNode;
  className?: string;
  /** Opens the record. Takes the event (a row-to-panel morph can measure the row it came from). */
  onClick?: (event: MouseEvent<HTMLDivElement>) => void;
  /** Selected (bulk selection): an indigo edge and tint. */
  selected?: boolean;
}

/** One record: a white card in the column grid. Pressable rows lift on hover and take Enter / Space. */
export function RowTableRow({ children, className, onClick, selected = false, ...rest }: RowTableRowProps) {
  const { template } = useContext(Columns);
  const reduced = useReducedMotion() ?? false;
  return (
    <motion.div
      {...rest}
      layout={reduced ? false : 'position'}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.98, transition: { duration: 0.14 } }}
      transition={{ ...SPRING.smooth, opacity: { duration: 0.18 } }}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e: KeyboardEvent<HTMLDivElement>) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick(e as unknown as MouseEvent<HTMLDivElement>);
              }
            }
          : undefined
      }
      data-selected={selected || undefined}
      className={cn(
        'grid w-full items-center rounded-2xl relative ds-ring bg-bg-solid-primary [box-shadow:var(--sys-shadow-card)] transition-[box-shadow,background-color] duration-150',
        onClick && 'cursor-pointer select-none outline-none hover:[box-shadow:var(--sys-shadow-raised)] focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]',
        selected && 'bg-primary-fill-quaternary [box-shadow:inset_0_0_0_1.5px_var(--sys-indigo)]',
        className
      )}
      style={{ gridTemplateColumns: template }}
    >
      {children}
    </motion.div>
  );
}

export function RowTableCell({ children, className }: { children?: ReactNode; className?: string }) {
  const { density } = useContext(Columns);
  return <div className={cn(CELL_PAD[density], 'min-w-0', className)}>{children}</div>;
}

/** A plain value on a pill inside a cell (an email, a code); a dash when empty. */
export function RowTablePill({ children, className }: { children?: ReactNode; className?: string }) {
  return <div className={cn('w-full truncate rounded-full border border-stroke-secondary bg-bg-solid-primary px-3 py-1.5 text-sm text-text-primary', className)}>{children ?? '—'}</div>;
}
