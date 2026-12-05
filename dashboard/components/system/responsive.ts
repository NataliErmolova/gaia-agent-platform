'use client';

import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from 'react';

/**
 * Whether an element's content is wider than its box. Re-measured whenever the element or its
 * contents resize, so a control can switch to a horizontal scroll only when it needs one (and keep
 * its focus rings unclipped otherwise).
 */
export function useOverflowsX<T extends HTMLElement>() {
  const [node, setNode] = useState<T | null>(null);
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    if (!node) return;
    const measure = () => setOverflows(node.scrollWidth > node.clientWidth + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    for (const child of Array.from(node.children)) ro.observe(child);
    return () => ro.disconnect();
  }, [node]);
  return [setNode, overflows] as const;
}

/**
 * A full layout that falls back to a compact one when its box gets too narrow, and comes back
 * once the box is wide enough for the full layout again (it remembers the width the full layout
 * needed, so it can't flip back and forth at one width). The element must fill its parent's width.
 */
export function useCompactWhenNarrow<T extends HTMLElement>(enabled = true) {
  const [node, setNode] = useState<T | null>(null);
  const [compact, setCompact] = useState(false);
  const needed = useRef<number | null>(null);
  const measure = useCallback(() => {
    if (!node) return;
    setCompact(current => {
      if (!current) {
        if (node.scrollWidth <= node.clientWidth + 1) return false;
        needed.current = node.scrollWidth;
        return true;
      }
      return needed.current === null || node.clientWidth < needed.current;
    });
  }, [node]);
  useLayoutEffect(() => {
    if (!node || !enabled) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, [node, enabled, measure]);
  return [setNode, enabled && compact] as const;
}

/** The site's phone breakpoint (Tailwind `sm-layout`): below it, the phone layout applies. */
export const PHONE_MAX_WIDTH = 767;

/** True below the phone breakpoint. False on the server and on the first render, then measured. */
export function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useLayoutEffect(() => {
    const query = window.matchMedia(`(max-width: ${PHONE_MAX_WIDTH}px)`);
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return phone;
}

/**
 * The layout a region is drawn for, when a parent decides it (the app toolbar's phone header, the
 * bottom bar, a forced preview). Components inside follow it instead of the screen width.
 */
export type ScreenLayout = 'desktop' | 'tablet' | 'phone';
export const AppLayoutContext = createContext<ScreenLayout | null>(null);

/**
 * The screen's layout: `phone` below 768px; `tablet` below 1152px, or a touch screen up to 1400px
 * (the site's touch-tablet: an iPad in landscape); `desktop` otherwise. Desktop until measured.
 */
export function useScreenLayout(): ScreenLayout {
  const [layout, setLayout] = useState<ScreenLayout>('desktop');
  useLayoutEffect(() => {
    const phone = window.matchMedia(`(max-width: ${PHONE_MAX_WIDTH}px)`);
    const tablet = window.matchMedia('(max-width: 1151px), (pointer: coarse) and (max-width: 1400px)');
    const update = () => setLayout(phone.matches ? 'phone' : tablet.matches ? 'tablet' : 'desktop');
    update();
    phone.addEventListener('change', update);
    tablet.addEventListener('change', update);
    return () => {
      phone.removeEventListener('change', update);
      tablet.removeEventListener('change', update);
    };
  }, []);
  return layout;
}

/** The layout this component is drawn in: its region's, else the screen's. */
export function useAppLayout(): ScreenLayout {
  const region = useContext(AppLayoutContext);
  const screen = useScreenLayout();
  return region ?? screen;
}

/**
 * The bottom bar a control sits in (phone and tablet). A collapsible search inside it opens to the
 * bar's full width while the bar's other controls slide away, and the bar can close it.
 */
export const BottomBarContext = createContext<{
  setSearching: (searching: boolean) => void;
  /** The open search's collapse, so the bar's close button can fold it; returns the unregister. */
  registerSearch: (collapse: () => void) => () => void;
} | null>(null);
