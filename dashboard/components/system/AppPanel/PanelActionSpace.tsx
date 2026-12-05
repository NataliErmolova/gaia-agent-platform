'use client';

import { useLayoutEffect, useRef, type HTMLAttributes } from 'react';

const CLEARANCE = '--ds-panel-action-clearance';
const FOOTER = '[data-layer="action-footer"]';
const ACTIONS = '[data-layer="action-island"]';

/** Reserves the height of the floating footer, only while something is actually rendered there. */
export function PanelActionSpace(props: HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const slot = ref.current;
    const panel = slot?.closest<HTMLElement>('[data-layer="panel"], [data-ds-component="CardDrawer"]');
    if (!slot || !panel) return;

    const measure = () => {
      const footers = Array.from(slot.querySelectorAll<HTMLElement>(FOOTER));
      const elements = footers.length ? footers : Array.from(slot.children).filter(el => el instanceof HTMLElement);
      const height = elements.reduce((max, el) => {
        const actions = el.querySelector<HTMLElement>(ACTIONS);
        // The action band stays mounted for some portalled slots; an empty, hidden action group
        // must not reserve the band's own padding.
        return actions?.offsetHeight === 0 ? max : Math.max(max, el.offsetHeight);
      }, 0);
      panel.style.setProperty(CLEARANCE, `${height}px`);
    };
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    const watch = () => {
      resize?.disconnect();
      for (const el of Array.from(slot.children)) resize?.observe(el);
      for (const el of slot.querySelectorAll(`${FOOTER}, ${ACTIONS}`)) resize?.observe(el);
      measure();
    };
    const mutation = new MutationObserver(watch);
    mutation.observe(slot, { childList: true, subtree: true });
    watch();
    return () => {
      mutation.disconnect();
      resize?.disconnect();
      panel.style.removeProperty(CLEARANCE);
    };
  }, []);

  return <div ref={ref} {...props} />;
}
