'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { Button } from '../Button/Button';
import { Island } from '../Layer/Layer';
import { Presence } from '../motion';
import { CloseGlyph } from '../Overlay/Overlay';
import { AppLayoutContext, BottomBarContext, type ScreenLayout } from '../responsive';

/*
  Where an app's controls live, by default, on a desktop, a tablet and a phone. The developer says
  what an island IS (its kind); the system decides where it goes. An island can still override its
  spot (`placement`), but the defaults are the rule.

  The general rule: on phones and tablets, search, filters, view options and the app's actions
  (Select / Done, Create a task, Add a product…) live in the bottom bar, under the thumb.

                 desktop                              tablet                         phone (below 768px)
    title        header, app name first               header, app name only          header, app name only
    history      after the title                      after the title                Back only, after the title
    view         header, left group                   bottom bar, left               bottom bar, left (icons)
    filter       header, left group, after view       bottom bar, left               bottom bar, left (icons)
    custom       header, right group                  bottom bar, right              bottom bar, right
    team         header, right group                  header, right                  header, right (minimized)
    actions      header, right, primary last          bottom bar, right              bottom bar, right, primary rightmost (icons)
    window       header, far right                    header, far right              header, far right
*/

export type IslandKind = 'view' | 'filter' | 'custom' | 'team' | 'actions';
export type DesktopSpot = 'start' | 'end' | 'hidden';
/** Phone and tablet share these spots (`header` = the header's right group). */
export type PhoneSpot = 'header' | 'bottom-start' | 'bottom-end' | 'hidden';
export type AppLayout = ScreenLayout;

export interface PlacedIsland {
  /** Stable identity: islands animate in, out and between spots by it. */
  key: string;
  kind: IslandKind;
  node: ReactNode;
  /** Overrides the default spot for this island only (`phone` applies to tablets too). */
  placement?: { desktop?: DesktopSpot; phone?: PhoneSpot };
}

export const DEFAULT_PLACEMENT: Record<IslandKind, { desktop: DesktopSpot; phone: PhoneSpot; order: number }> = {
  view: { desktop: 'start', phone: 'bottom-start', order: 1 },
  filter: { desktop: 'start', phone: 'bottom-start', order: 2 },
  custom: { desktop: 'end', phone: 'bottom-end', order: 3 },
  team: { desktop: 'end', phone: 'header', order: 4 },
  actions: { desktop: 'end', phone: 'bottom-end', order: 5 },
};

const keyed = (island: PlacedIsland) => (
  <div key={island.key} data-island-kind={island.kind} className="flex min-w-0 items-center">
    {island.node}
  </div>
);

/** Sorts islands into their spots for a layout: default order by kind, then the order given. */
export function placeIslands(islands: readonly PlacedIsland[] | undefined, layout: AppLayout) {
  const spots = { start: [] as ReactNode[], end: [] as ReactNode[], header: [] as ReactNode[], bottomStart: [] as ReactNode[], bottomEnd: [] as ReactNode[] };
  const sorted = [...(islands ?? [])]
    .map((island, index) => ({ island, index }))
    .sort((a, b) => DEFAULT_PLACEMENT[a.island.kind].order - DEFAULT_PLACEMENT[b.island.kind].order || a.index - b.index)
    .map(x => x.island);
  for (const island of sorted) {
    const spot = layout === 'desktop' ? island.placement?.desktop ?? DEFAULT_PLACEMENT[island.kind].desktop : island.placement?.phone ?? DEFAULT_PLACEMENT[island.kind].phone;
    if (spot === 'start') spots.start.push(keyed(island));
    else if (spot === 'end') spots.end.push(keyed(island));
    else if (spot === 'header') spots.header.push(keyed(island));
    else if (spot === 'bottom-start') spots.bottomStart.push(keyed(island));
    else if (spot === 'bottom-end') spots.bottomEnd.push(keyed(island));
  }
  return spots;
}

/** The bottom bar's height, which content scrolls clear of (`--app-bottom-bar`). */
export const APP_BOTTOM_BAR_HEIGHT = 72;
/** How far a scroll must travel before the bar answers it, px (a resting thumb jitters). */
const SCROLL_SLACK = 6;
/** Near the top of the content the bar always shows. */
const TOP_ZONE = 24;

/**
 * The floating bar at the foot of an app window on phones and tablets: views and filters on the
 * left, the app's actions on the right (the primary one at the far right, under the thumb).
 *
 *   - It slides down out of view while the content scrolls down (the member is browsing) and comes
 *     back as soon as it scrolls up, or reaches the top.
 *   - A search in it opens to the bar's whole width: the other controls slide away to make room,
 *     and a close button folds the search again.
 *
 * It floats over the content on the progressive blur; the window gives content `--app-bottom-bar`
 * of room under it. It listens to scrolling anywhere inside its parent (the window's body).
 */
export function AppBottomBar({
  islands,
  layout = 'phone',
  hideOnScroll = true,
  className,
}: {
  islands: readonly PlacedIsland[] | undefined;
  /** `phone` minimizes its controls to their icons; `tablet` keeps their words. */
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
  const context = useMemo(
    () => ({
      setSearching,
      registerSearch: (fn: () => void) => {
        collapse.current = fn;
        return () => {
          if (collapse.current === fn) collapse.current = null;
          setSearching(false);
        };
      },
    }),
    []
  );
  const closeSearch = useCallback(() => collapse.current?.(), []);

  // Down to browse: out of the way. Up, or back at the top: here again. Never while searching or
  // while the keyboard is in the bar.
  useEffect(() => {
    if (!hideOnScroll) return;
    const host = bar.current?.parentElement;
    if (!host) return;
    const last = new WeakMap<Element, number>();
    const onScroll = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element) || !host.contains(target) || bar.current?.contains(target)) return;
      const top = target.scrollTop;
      // A scroller seen for the first time started at its top.
      const before = last.get(target) ?? 0;
      if (Math.abs(top - before) < SCROLL_SLACK && top >= TOP_ZONE) return;
      last.set(target, top);
      // Typing in the bar (its search) keeps it in view; a button merely left focused doesn't.
      const active = document.activeElement;
      if (active instanceof HTMLElement && bar.current?.contains(active) && active.matches('input, textarea')) return setHidden(false);
      setHidden(top >= TOP_ZONE && top > before);
    };
    document.addEventListener('scroll', onScroll, true);
    return () => document.removeEventListener('scroll', onScroll, true);
  }, [hideOnScroll]);
  useEffect(() => {
    if (searching) setHidden(false);
  }, [searching]);

  if (!bottomStart.length && !bottomEnd.length) return null;
  return (
    <BottomBarContext.Provider value={context}>
      <AppLayoutContext.Provider value={layout}>
        <div
          ref={bar}
          data-ds-component="AppBottomBar"
          data-layout={layout}
          data-searching={searching || undefined}
          data-hidden={hidden || undefined}
          // Keyboard focus coming into a hidden bar brings it back.
          onFocusCapture={event => {
            if (event.target instanceof HTMLElement && event.target.matches(':focus-visible')) setHidden(false);
          }}
          className={cn(
            'pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end gap-2 rounded-b-[inherit] px-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] pt-3',
            reduced ? 'transition-opacity duration-200' : 'transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]',
            hidden && (reduced ? 'opacity-0' : 'translate-y-[calc(100%+8px)]'),
            className
          )}
        >
          <div data-bar-group="start" className="pointer-events-auto flex min-w-0 items-center gap-2">{bottomStart}</div>
          <div aria-hidden className="min-w-0 flex-1" data-bar-spacer="" />
          <div data-bar-group="end" className="pointer-events-auto flex shrink-0 items-center gap-2">{bottomEnd}</div>
          <Presence show={searching} preset="grow" className="pointer-events-auto flex shrink-0">
            <Island size="sm">
              <Button intent="white" shape="pill" size="sm" icon={CloseGlyph} iconSize={14} aria-label="Close search" ai={{ label: 'Close search', effect: 'view' }} onClick={closeSearch} />
            </Island>
          </Presence>
        </div>
      </AppLayoutContext.Provider>
    </BottomBarContext.Provider>
  );
}
