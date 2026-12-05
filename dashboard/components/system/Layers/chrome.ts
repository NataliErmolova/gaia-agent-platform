'use client';
import { useLayoutEffect, type RefObject } from 'react';
export type ChromeEdge = 'top' | 'bottom';
export const CHROME_VAR: Record<ChromeEdge, string> = { top: '--ds-chrome-top', bottom: '--ds-chrome-bottom' };
export function chromeRootOf(band: HTMLElement): HTMLElement | null {
    const parent = band.parentElement;
    if (!parent)
        return null;
    const siblings = Array.from(parent.children).filter((c): c is HTMLElement => c !== band && c instanceof HTMLElement);
    const marked = siblings.find(c => c.hasAttribute('data-scroll-root'));
    if (marked)
        return marked;
    const scroller = siblings.find(c => /(auto|scroll)/.test(getComputedStyle(c).overflowY));
    return scroller ?? parent;
}
export function usePublishChrome(ref: RefObject<HTMLElement | null>, edge: ChromeEdge) {
    useLayoutEffect(() => {
        const band = ref.current;
        if (!band)
            return;
        const root = chromeRootOf(band);
        if (!root)
            return;
        const name = CHROME_VAR[edge];
        const publish = () => root.style.setProperty(name, `${band.offsetHeight}px`);
        publish();
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(publish) : null;
        ro?.observe(band);
        return () => {
            ro?.disconnect();
            root.style.removeProperty(name);
        };
    }, [ref, edge]);
}
export const chromeTop = (extra = 0) => `calc(var(${CHROME_VAR.top}, 0px) + ${extra}px)`;
export const chromeBottom = (extra = 0) => `calc(var(${CHROME_VAR.bottom}, 0px) + ${extra}px)`;
