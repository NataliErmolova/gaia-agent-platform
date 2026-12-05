'use client';
import type { ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
export type CarouselItemSize = 'sm' | 'md' | 'lg';
const ITEM: Record<CarouselItemSize, string> = {
    sm: 'calc((100% - 24px) / 3.3)',
    md: 'calc((100% - 16px) / 2.3)',
    lg: 'calc((100% - 8px) / 1.25)',
};
export interface CarouselProps {
    'aria-label'?: string;
    itemSize?: CarouselItemSize;
    children: ReactNode;
    className?: string;
    ref?: Ref<HTMLDivElement>;
    [key: `data-${string}`]: string | boolean | undefined;
}
export function Carousel({ itemSize = 'md', className, children, ref, ...rest }: CarouselProps) {
    return (<div {...rest} ref={ref} role="group" data-ds-component="Carousel" data-ds-scroll-root="" style={{ ['--ds-carousel-item' as string]: ITEM[itemSize] }} className={cn('relative flex min-w-0 snap-x snap-mandatory scroll-px-2 gap-2 overflow-x-auto overscroll-x-contain p-2', className)}>
      {children}
    </div>);
}
