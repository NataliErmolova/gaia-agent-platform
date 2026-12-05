'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { Button } from '../Button/Button';
import { Island } from '../Layer/Layer';
import { Presence } from '../motion';
import { CloseGlyph } from '../Overlay/Overlay';
import { AppLayoutContext, BottomBarContext, type ScreenLayout } from '../responsive';
export type IslandKind = 'view' | 'filter' | 'custom' | 'team' | 'actions';
export type DesktopSpot = 'start' | 'end' | 'hidden';
export type PhoneSpot = 'header' | 'bottom-start' | 'bottom-end' | 'hidden';
export type AppLayout = ScreenLayout;
export interface PlacedIsland {
    key: string;
    kind: IslandKind;
    node: ReactNode;
    placement?: {
        desktop?: DesktopSpot;
        phone?: PhoneSpot;
    };
}
export const DEFAULT_PLACEMENT: Record<IslandKind, {
    desktop: DesktopSpot;
    phone: PhoneSpot;
    order: number;
}> = {
    view: { desktop: 'start', phone: 'bottom-start', order: 1 },
    filter: { desktop: 'start', phone: 'bottom-start', order: 2 },
    custom: { desktop: 'end', phone: 'bottom-end', order: 3 },
    team: { desktop: 'end', phone: 'header', order: 4 },
    actions: { desktop: 'end', phone: 'bottom-end', order: 5 },
};
const keyed = (island: PlacedIsland) => (<div key={island.key} data-island-kind={island.kind} className="flex min-w-0 items-center">
    {island.node}
  </div>);
export function placeIslands(islands: readonly PlacedIsland[] | undefined, layout: AppLayout) {
    const spots = { start: [] as ReactNode[], end: [] as ReactNode[], header: [] as ReactNode[], bottomStart: [] as ReactNode[], bottomEnd: [] as ReactNode[] };
    const sorted = [...(islands ?? [])]
        .map((island, index) => ({ island, index }))
        .sort((a, b) => DEFAULT_PLACEMENT[a.island.kind].order - DEFAULT_PLACEMENT[b.island.kind].order || a.index - b.index)
        .map(x => x.island);
    for (const island of sorted) {
        const spot = layout === 'desktop' ? island.placement?.desktop ?? DEFAULT_PLACEMENT[island.kind].desktop : island.placement?.phone ?? DEFAULT_PLACEMENT[island.kind].phone;
        if (spot === 'start')
            spots.start.push(keyed(island));
        else if (spot === 'end')
            spots.end.push(keyed(island));
        else if (spot === 'header')
            spots.header.push(keyed(island));
        else if (spot === 'bottom-start')
            spots.bottomStart.push(keyed(island));
        else if (spot === 'bottom-end')
            spots.bottomEnd.push(keyed(island));
    }
    return spots;
}
export const APP_BOTTOM_BAR_HEIGHT = 72;
const SCROLL_SLACK = 6;
const TOP_ZONE = 24;
export function AppBottomBar({ islands, layout = 'phone', hideOnScroll = true, className, }: {
    islands: readonly PlacedIsland[] | undefined;
    layout?: Exclude<AppLayout, 'desktop'>;
    hideOnScroll?: boolean;
    className?: string;
}) {
    const { bottomStart, bottomEnd } = placeIslands(islands, layout);
    const reduced = useReducedMotion() ?? false;
    const bar = useRef<HTMLDivElement>(null);
    const [searching, setSearching] = useState(false);
    const [hidden, setHidden] = useState(false);
    const collapse = useRef<(() => void) | null>(null);
    const context = useMemo(() => ({
        setSearching,
        registerSearch: (fn: () => void) => {
            collapse.current = fn;
            return () => {
                if (collapse.current === fn)
                    collapse.current = null;
                setSearching(false);
            };
        },
    }), []);
    const closeSearch = useCallback(() => collapse.current?.(), []);
    useEffect(() => {
        if (!hideOnScroll)
            return;
        const host = bar.current?.parentElement;
        if (!host)
            return;
        const last = new WeakMap<Element, number>();
        const onScroll = (event: Event) => {
            const target = event.target;
            if (!(target instanceof Element) || !host.contains(target) || bar.current?.contains(target))
                return;
            const top = target.scrollTop;
            const before = last.get(target) ?? 0;
            if (Math.abs(top - before) < SCROLL_SLACK && top >= TOP_ZONE)
                return;
            last.set(target, top);
            const active = document.activeElement;
            if (active instanceof HTMLElement && bar.current?.contains(active) && active.matches('input, textarea'))
                return setHidden(false);
            setHidden(top >= TOP_ZONE && top > before);
        };
        document.addEventListener('scroll', onScroll, true);
        return () => document.removeEventListener('scroll', onScroll, true);
    }, [hideOnScroll]);
    useEffect(() => {
        if (searching)
            setHidden(false);
    }, [searching]);
    if (!bottomStart.length && !bottomEnd.length)
        return null;
    return (<BottomBarContext.Provider value={context}>
      <AppLayoutContext.Provider value={layout}>
        <div ref={bar} data-ds-component="AppBottomBar" data-layout={layout} data-searching={searching || undefined} data-hidden={hidden || undefined} onFocusCapture={event => {
            if (event.target instanceof HTMLElement && event.target.matches(':focus-visible'))
                setHidden(false);
        }} className={cn('pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end gap-2 rounded-b-[inherit] px-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] pt-3', reduced ? 'transition-opacity duration-200' : 'transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]', hidden && (reduced ? 'opacity-0' : 'translate-y-[calc(100%+8px)]'), className)}>
          <div data-bar-group="start" className="pointer-events-auto flex min-w-0 items-center gap-2">{bottomStart}</div>
          <div aria-hidden className="min-w-0 flex-1" data-bar-spacer=""/>
          <div data-bar-group="end" className="pointer-events-auto flex shrink-0 items-center gap-2">{bottomEnd}</div>
          <Presence show={searching} preset="grow" className="pointer-events-auto flex shrink-0">
            <Island size="sm">
              <Button intent="white" shape="pill" size="sm" icon={CloseGlyph} iconSize={14} aria-label="Close search" ai={{ label: 'Close search', effect: 'view' }} onClick={closeSearch}/>
            </Island>
          </Presence>
        </div>
      </AppLayoutContext.Provider>
    </BottomBarContext.Provider>);
}
