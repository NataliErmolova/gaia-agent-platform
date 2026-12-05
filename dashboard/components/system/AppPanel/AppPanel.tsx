'use client';
import { useLayoutEffect, useRef, useState, type ComponentProps, type CSSProperties } from 'react';
import { Unfold } from '@/components/layers/Unfold';
import { cn } from '@/lib/utils/tailwindMerge';
import type { ReactNode } from 'react';
import { SkeletonPills } from '../Feedback/Skeletons';
import { PanelActionSpace } from './PanelActionSpace';
export interface AppPanelProps extends ComponentProps<typeof Unfold> {
    height?: 'hug' | 'fill' | 'fit';
    scroll?: boolean;
    headerBlur?: boolean;
    framed?: boolean;
    loading?: boolean;
    skeleton?: ReactNode;
    width?: AppPanelWidth;
}
export type AppPanelWidth = 'sm' | 'md' | 'lg' | 'xl' | 'fill';
export const APP_PANEL_WIDTH: Record<Exclude<AppPanelWidth, 'fill'>, number> = { sm: 420, md: 560, lg: 760, xl: 960 };
const SIDE_INSET = 16;
function placeIn(host: HTMLElement, origin: HTMLElement | null, max: number, fill: boolean): CSSProperties | null {
    const W = host.clientWidth;
    if (!W || W <= max + SIDE_INSET * 2)
        return null;
    const frame = host.getBoundingClientRect();
    const k = frame.width / (host.offsetWidth || 1) || 1;
    const o = origin?.getBoundingClientRect();
    const centre = o && o.width ? (o.left + o.width / 2 - frame.left) / k : W / 2;
    const left = Math.max(SIDE_INSET, Math.min(centre - max / 2, W - SIDE_INSET - max));
    return { position: 'absolute', top: 0, left, width: max, ...(fill ? { bottom: 0 } : {}) };
}
export function AppPanel({ height = 'hug', scroll = false, headerBlur = true, framed = false, loading = false, skeleton, width = 'md', className, contentClassName, island, children, ...rest }: AppPanelProps) {
    const hug = height === 'hug';
    const fit = height === 'fit';
    const probe = useRef<HTMLDivElement>(null);
    const [box, setBox] = useState<CSSProperties | null | undefined>(width === 'fill' ? null : undefined);
    useLayoutEffect(() => {
        if (width === 'fill')
            return;
        const host = probe.current?.parentElement;
        setBox(host ? placeIn(host, rest.origin(), APP_PANEL_WIDTH[width], height === 'fill') : null);
    }, []);
    if (box === undefined)
        return <div ref={probe} aria-hidden className="pointer-events-none absolute inset-0"/>;
    const panel = (<Unfold {...rest} headerBlur={headerBlur} island={island ? <PanelActionSpace className="contents">{island}</PanelActionSpace> : undefined} className={cn(headerBlur && '[&_[data-header-blur]]:rounded-t-max', framed && 'ds-panel-framed', 'ds-app-panel', height !== 'fill' && '!h-auto [&>[data-layer=panel]]:!h-auto', fit && 'max-h-[inherit] [&>[data-layer=panel]]:max-h-[inherit]', className)} contentClassName={cn(hug || fit ? 'flex-auto' : '', fit ? '' : scroll ? (hug ? 'max-h-[var(--ds-panel-max,480px)]' : '') : hug ? '!overflow-visible' : '!overflow-hidden', contentClassName)}>
      {loading ? skeleton ?? <SkeletonPills rows={3} avatar/> : children}
    </Unfold>);
    return box ? (<div data-app-panel-placed="" style={box}>
      {panel}
    </div>) : (panel);
}
