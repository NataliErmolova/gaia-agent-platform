'use client';

import { useLayoutEffect, type RefObject } from 'react';

/*
  Chrome publishes its size (CONVENTIONS 3). A header band (BlurBand) or a footer band (FooterBand)
  floats over a scroll area; it measures itself and sets `--ds-chrome-top` / `--ds-chrome-bottom` on
  that scroll root, which pads by `var(--ds-chrome-top, 0px)` plus its own base padding. Nobody types
  a clearance number again.

  The scroll root is the band's sibling marked `data-scroll-root` (shells mark theirs), else the
  sibling that scrolls, else the band's parent.

  A header band is frosted, with no tint of its own (owner, 2026-12-01): what scrolls up under it
  shows through blurred. At rest, and while a panel opens, the first container sits 8px below it,
  crisp.
*/

export type ChromeEdge = 'top' | 'bottom';
export const CHROME_VAR: Record<ChromeEdge, string> = { top: '--ds-chrome-top', bottom: '--ds-chrome-bottom' };

/** The scroll root a band floats over. */
export function chromeRootOf(band: HTMLElement): HTMLElement | null {
  const parent = band.parentElement;
  if (!parent) return null;
  const siblings = Array.from(parent.children).filter((c): c is HTMLElement => c !== band && c instanceof HTMLElement);
  const marked = siblings.find(c => c.hasAttribute('data-scroll-root'));
  if (marked) return marked;
  const scroller = siblings.find(c => /(auto|scroll)/.test(getComputedStyle(c).overflowY));
  return scroller ?? parent;
}

/** Measures `ref`'s element and publishes its height on the scroll root it floats over. */
export function usePublishChrome(ref: RefObject<HTMLElement | null>, edge: ChromeEdge) {
  useLayoutEffect(() => {
    const band = ref.current;
    if (!band) return;
    const root = chromeRootOf(band);
    if (!root) return;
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

/** The top padding of a scroll root under a header band: the band's height plus `extra` px. */
export const chromeTop = (extra = 0) => `calc(var(${CHROME_VAR.top}, 0px) + ${extra}px)`;
/** The bottom padding of a scroll root over a footer band: the band's height plus `extra` px. */
export const chromeBottom = (extra = 0) => `calc(var(${CHROME_VAR.bottom}, 0px) + ${extra}px)`;
