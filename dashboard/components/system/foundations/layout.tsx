'use client';
import type { CSSProperties, HTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
export type Space = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type Align = 'start' | 'center' | 'end' | 'stretch' | 'baseline';
export type Justify = 'start' | 'center' | 'end' | 'between' | 'around';
type Tag = 'div' | 'section' | 'ul' | 'ol' | 'li' | 'nav' | 'header' | 'footer' | 'aside' | 'main' | 'form' | 'fieldset';
export const SPACE_PX: Record<Space, number> = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32 };
const GAP: Record<Space, string> = { 0: 'gap-0', 1: 'gap-1', 2: 'gap-2', 3: 'gap-3', 4: 'gap-4', 5: 'gap-6', 6: 'gap-8' };
const PAD: Record<Space, string> = { 0: 'p-0', 1: 'p-1', 2: 'p-2', 3: 'p-3', 4: 'p-4', 5: 'p-6', 6: 'p-8' };
const PAD_X: Record<Space, string> = { 0: 'px-0', 1: 'px-1', 2: 'px-2', 3: 'px-3', 4: 'px-4', 5: 'px-6', 6: 'px-8' };
const PAD_Y: Record<Space, string> = { 0: 'py-0', 1: 'py-1', 2: 'py-2', 3: 'py-3', 4: 'py-4', 5: 'py-6', 6: 'py-8' };
const ALIGN: Record<Align, string> = { start: 'items-start', center: 'items-center', end: 'items-end', stretch: 'items-stretch', baseline: 'items-baseline' };
const JUSTIFY: Record<Justify, string> = { start: 'justify-start', center: 'justify-center', end: 'justify-end', between: 'justify-between', around: 'justify-around' };
interface BaseProps extends Omit<HTMLAttributes<HTMLElement>, 'className'> {
    as?: Tag;
    className?: string;
    children?: ReactNode;
    ref?: Ref<HTMLElement>;
}
export interface StackProps extends BaseProps {
    gap?: Space;
    align?: Align;
    justify?: Justify;
}
export function Stack({ as = 'div', gap = 0, align = 'stretch', justify, className, children, ref, ...rest }: StackProps) {
    const El = as as 'div';
    return (<El ref={ref as Ref<HTMLDivElement>} data-ds-component="Stack" className={cn('flex min-w-0 flex-col', GAP[gap], ALIGN[align], justify && JUSTIFY[justify], className)} {...rest}>
      {children}
    </El>);
}
export interface InlineProps extends BaseProps {
    gap?: Space;
    align?: Align;
    justify?: Justify;
    wrap?: boolean;
}
export function Inline({ as = 'div', gap = 2, align = 'center', justify, wrap = true, className, children, ref, ...rest }: InlineProps) {
    const El = as as 'div';
    return (<El ref={ref as Ref<HTMLDivElement>} data-ds-component="Inline" className={cn('flex min-w-0 flex-row', wrap ? 'flex-wrap' : 'flex-nowrap', GAP[gap], ALIGN[align], justify && JUSTIFY[justify], className)} {...rest}>
      {children}
    </El>);
}
export interface GridProps extends BaseProps {
    columns?: number;
    min?: number;
    gap?: Space;
    align?: Exclude<Align, 'baseline'>;
    justify?: Justify;
}
export function Grid({ as = 'div', columns, min = 240, gap = 4, align = 'start', justify, className, style, children, ref, ...rest }: GridProps) {
    const El = as as 'div';
    const template: CSSProperties = {
        gridTemplateColumns: columns ? `repeat(${columns}, minmax(0, 1fr))` : `repeat(auto-fit, minmax(min(${min}px, 100%), 1fr))`,
        ...style,
    };
    return (<El ref={ref as Ref<HTMLDivElement>} data-ds-component="Grid" className={cn('grid min-w-0', GAP[gap], ALIGN[align], justify && JUSTIFY[justify], className)} style={template} {...rest}>
      {children}
    </El>);
}
export interface BoxProps extends BaseProps {
    pad?: Space;
    padX?: Space;
    padY?: Space;
}
export function Box({ as = 'div', pad, padX, padY, className, children, ref, ...rest }: BoxProps) {
    const El = as as 'div';
    return (<El ref={ref as Ref<HTMLDivElement>} data-ds-component="Box" className={cn('min-w-0', pad !== undefined && PAD[pad], padX !== undefined && PAD_X[padX], padY !== undefined && PAD_Y[padY], className)} {...rest}>
      {children}
    </El>);
}
