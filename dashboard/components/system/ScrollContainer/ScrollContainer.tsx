'use client';
import '../tokens/tokens.css';
import '../tokens/semantic.css';
import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { ScrollOwner, useScrollOwner } from '../foundations/scroll';
import { SurfaceProvider } from '../foundations/surface';
import { BlurBand } from '../Layer/Layer';
export type ScrollDirection = 'vertical' | 'horizontal';
export type ScrollSpace = 'none' | 'xs' | 'sm' | 'md';
const SPACE: Record<ScrollSpace, number> = { none: 0, xs: 4, sm: 8, md: 16 };
const GAP: Record<ScrollSpace, string> = { none: 'gap-0', xs: 'gap-1', sm: 'gap-2', md: 'gap-4' };
export interface ScrollContainerProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
    children: ReactNode;
    direction?: ScrollDirection;
    scroll?: boolean;
    framed?: boolean;
    surface?: 'ground' | 'tinted' | 'none';
    radius?: 'none' | 'sm' | 'md' | 'lg' | 'window';
    corners?: 'all' | 'bottom';
    padding?: ScrollSpace;
    gap?: ScrollSpace;
    elevated?: boolean;
    bleed?: ScrollSpace;
    contentClassName?: string;
    ref?: Ref<HTMLDivElement>;
    scrollRef?: Ref<HTMLDivElement>;
    header?: ReactNode;
    headerPlacement?: 'floating' | 'static';
}
const RADIUS = { none: 'rounded-none', sm: 'rounded-[var(--ds-radius-5xl)]', md: 'rounded-3xl', lg: 'rounded-[32px]', window: 'rounded-[var(--app-body-radius,32px)]' } as const;
const FOOT = { none: 'rounded-b-none', sm: 'rounded-b-[var(--ds-radius-5xl)]', md: 'rounded-b-3xl', lg: 'rounded-b-[32px]', window: 'rounded-b-[var(--app-body-radius,32px)]' } as const;
const FOOT_RADIUS = { none: '0px', sm: 'var(--ds-radius-5xl)', md: 'var(--radius-3xl)', lg: '32px', window: 'var(--app-body-radius,32px)' } as const;
export function ScrollContainer({ children, direction = 'vertical', scroll = true, framed = false, surface = 'ground', radius = 'lg', corners = 'all', padding = 'sm', gap = 'sm', elevated = false, bleed = 'none', className, style, contentClassName, ref, scrollRef, header, headerPlacement = 'floating', ...rest }: ScrollContainerProps) {
    const floating = header != null && headerPlacement === 'floating';
    const vertical = direction === 'vertical';
    const ancestorScrolls = useScrollOwner();
    const actualBleed = scroll ? bleed : 'none';
    return (<div ref={ref} data-ds-component="ScrollContainer" className={cn('flex min-h-0 min-w-0', !scroll ? 'overflow-visible' : actualBleed === 'none' ? 'overflow-hidden' : 'relative overflow-visible', vertical ? 'flex-col' : 'flex-row', corners === 'bottom' ? FOOT[radius] : RADIUS[radius], surface === 'ground' && 'bg-bg-solid-base', surface === 'tinted' && 'bg-[var(--sys-shell-tint)] text-text-primary', framed && 'relative ds-ring', floating && 'relative', elevated && '[box-shadow:var(--sys-shadow-raised)]', className)} style={{
            ['--sc-pad' as string]: `${SPACE[padding]}px`,
            ...(radius !== 'none' ? { ['--ds-foot-radius' as string]: FOOT_RADIUS[radius] } : {}),
            ['--sc-bleed' as string]: `${SPACE[actualBleed]}px`,
            ['--sc-chrome-top' as string]: 'var(--ds-chrome-top, 0px)',
            ['--sc-chrome-bottom' as string]: 'var(--ds-chrome-bottom, 0px)',
            ...style,
        }} {...rest}>
      {header != null && !floating && (<div data-scroll-head="" className="shrink-0 px-[calc(var(--sc-pad)+var(--sc-bleed))] pt-[var(--sc-pad)]">{header}</div>)}
      <div ref={scrollRef} data-scroll={scroll ? direction : undefined} data-scroll-root={floating ? '' : undefined} className={cn('flex', vertical ? 'flex-col' : 'flex-row', scroll && 'flex-1 overscroll-contain', scroll && (vertical ? 'min-h-0 overflow-y-auto overflow-x-hidden' : 'min-w-0 overflow-x-auto overflow-y-hidden'), actualBleed !== 'none' && 'absolute inset-[calc(var(--sc-bleed)*-1)]', 'px-[calc(var(--sc-pad)+var(--sc-bleed))]', vertical && scroll
            ? floating ? 'pb-[calc(var(--sc-pad)+var(--sc-bleed)+var(--sc-chrome-bottom))] pt-[calc(var(--sc-bleed)+var(--sc-chrome-top)+var(--ds-chrome-top,0px))]' : 'pb-[calc(var(--sc-pad)+var(--sc-bleed)+var(--sc-chrome-bottom))] pt-[calc(var(--sc-pad)+var(--sc-bleed)+var(--sc-chrome-top))]'
            : 'py-[calc(var(--sc-pad)+var(--sc-bleed))]', scroll && '[--ds-chrome-bottom:0px] [--ds-chrome-top:0px]', GAP[gap], contentClassName)}>
        <ScrollOwner owns={scroll || ancestorScrolls}>
          {floating ? (<div className="contents [--ds-chrome-bottom:0px] [--ds-chrome-top:0px]">{surface !== 'none' ? <SurfaceProvider level={0}>{children}</SurfaceProvider> : children}</div>) : surface !== 'none' ? <SurfaceProvider level={0}>{children}</SurfaceProvider> : children}
        </ScrollOwner>
      </div>
      
      {floating && <BlurBand className="p-[var(--sc-pad)]">{header}</BlurBand>}
    </div>);
}
