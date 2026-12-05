'use client';

import type { CSSProperties, HTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';

/*
  Layout primitives. Containers own space (CONVENTIONS.md section 3): gap and padding come from here,
  on the spacing scale, never from margins on the children.

    space  0  1  2   3   4   5   6
    px     0  4  8  12  16  24  32

  `className` is for placement only (`flex-1`, `min-w-0`, `w-full`, a grid area), never spacing.
*/

export type Space = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type Align = 'start' | 'center' | 'end' | 'stretch' | 'baseline';
export type Justify = 'start' | 'center' | 'end' | 'between' | 'around';
type Tag = 'div' | 'section' | 'ul' | 'ol' | 'li' | 'nav' | 'header' | 'footer' | 'aside' | 'main' | 'form' | 'fieldset';

/** The spacing scale in px. */
export const SPACE_PX: Record<Space, number> = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32 };

const GAP: Record<Space, string> = { 0: 'gap-0', 1: 'gap-1', 2: 'gap-2', 3: 'gap-3', 4: 'gap-4', 5: 'gap-6', 6: 'gap-8' };
const PAD: Record<Space, string> = { 0: 'p-0', 1: 'p-1', 2: 'p-2', 3: 'p-3', 4: 'p-4', 5: 'p-6', 6: 'p-8' };
const PAD_X: Record<Space, string> = { 0: 'px-0', 1: 'px-1', 2: 'px-2', 3: 'px-3', 4: 'px-4', 5: 'px-6', 6: 'px-8' };
const PAD_Y: Record<Space, string> = { 0: 'py-0', 1: 'py-1', 2: 'py-2', 3: 'py-3', 4: 'py-4', 5: 'py-6', 6: 'py-8' };
const ALIGN: Record<Align, string> = { start: 'items-start', center: 'items-center', end: 'items-end', stretch: 'items-stretch', baseline: 'items-baseline' };
const JUSTIFY: Record<Justify, string> = { start: 'justify-start', center: 'justify-center', end: 'justify-end', between: 'justify-between', around: 'justify-around' };

interface BaseProps extends Omit<HTMLAttributes<HTMLElement>, 'className'> {
  as?: Tag;
  /** Placement only (flex-1, min-w-0, w-full, grid-area). Spacing comes from `gap` / `pad`. */
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLElement>;
}

export interface StackProps extends BaseProps {
  /** Space between the children. Default 0. */
  gap?: Space;
  /** Cross-axis alignment. Default `stretch` (children take the column's width). */
  align?: Align;
  justify?: Justify;
}

/** Children one under another, `gap` apart. */
export function Stack({ as = 'div', gap = 0, align = 'stretch', justify, className, children, ref, ...rest }: StackProps) {
  const El = as as 'div';
  return (
    <El ref={ref as Ref<HTMLDivElement>} data-ds-component="Stack" className={cn('flex min-w-0 flex-col', GAP[gap], ALIGN[align], justify && JUSTIFY[justify], className)} {...rest}>
      {children}
    </El>
  );
}

export interface InlineProps extends BaseProps {
  /** Space between the children (both ways when they wrap). Default 2 (8px). */
  gap?: Space;
  /** Cross-axis alignment. Default `center`. */
  align?: Align;
  justify?: Justify;
  /** Wrap onto more lines when there is no room. Default true. */
  wrap?: boolean;
}

/** Children side by side, `gap` apart, wrapping when there is no room. */
export function Inline({ as = 'div', gap = 2, align = 'center', justify, wrap = true, className, children, ref, ...rest }: InlineProps) {
  const El = as as 'div';
  return (
    <El
      ref={ref as Ref<HTMLDivElement>}
      data-ds-component="Inline"
      className={cn('flex min-w-0 flex-row', wrap ? 'flex-wrap' : 'flex-nowrap', GAP[gap], ALIGN[align], justify && JUSTIFY[justify], className)}
      {...rest}
    >
      {children}
    </El>
  );
}

export interface GridProps extends BaseProps {
  /** Fixed number of equal columns. */
  columns?: number;
  /** Or: as many columns as fit, each at least this many px (auto-fit). Ignored when `columns` is set. */
  min?: number;
  /** Space between cells. Default 4 (16px). */
  gap?: Space;
  /**
   * Block alignment of the cells. Default `start`: each child is as tall as its content (panels hug).
   * `stretch` makes a row's cells as tall as the tallest.
   */
  align?: Exclude<Align, 'baseline'>;
  justify?: Justify;
}

/** Children in columns. Cells hug their content unless `align="stretch"`. */
export function Grid({ as = 'div', columns, min = 240, gap = 4, align = 'start', justify, className, style, children, ref, ...rest }: GridProps) {
  const El = as as 'div';
  const template: CSSProperties = {
    gridTemplateColumns: columns ? `repeat(${columns}, minmax(0, 1fr))` : `repeat(auto-fit, minmax(min(${min}px, 100%), 1fr))`,
    ...style,
  };
  return (
    <El ref={ref as Ref<HTMLDivElement>} data-ds-component="Grid" className={cn('grid min-w-0', GAP[gap], ALIGN[align], justify && JUSTIFY[justify], className)} style={template} {...rest}>
      {children}
    </El>
  );
}

export interface BoxProps extends BaseProps {
  /** Padding on every side. */
  pad?: Space;
  /** Horizontal padding (wins over `pad` on that axis). */
  padX?: Space;
  /** Vertical padding (wins over `pad` on that axis). */
  padY?: Space;
}

/** A plain box that owns its padding. No background: surfaces come from the container components. */
export function Box({ as = 'div', pad, padX, padY, className, children, ref, ...rest }: BoxProps) {
  const El = as as 'div';
  return (
    <El
      ref={ref as Ref<HTMLDivElement>}
      data-ds-component="Box"
      className={cn('min-w-0', pad !== undefined && PAD[pad], padX !== undefined && PAD_X[padX], padY !== undefined && PAD_Y[padY], className)}
      {...rest}
    >
      {children}
    </El>
  );
}
