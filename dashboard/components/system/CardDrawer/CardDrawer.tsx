'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { motion, useIsPresent, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { MOTION, SPRING } from '../motion';
import { LayerScope, useLayer } from '../Layers/LayerStack';
import { Z } from '../Layers/z';
import { PanelActionSpace } from '../AppPanel/PanelActionSpace';
import { ScrollContainer } from '../ScrollContainer/ScrollContainer';

/** A framed drawer's content inset (a ScrollContainer's `sm` padding). */
const INSET = 8;
/** Space between the header card and the content. */
const GAP = 8;

/*
  CardDrawer: a card in a list that opens into its panel, in place.

  The card it opens from rises to the top of the area (a column), the rest of the list fades away
  under it, and the panel's content slides down from behind the card. Closing runs it backwards:
  the content slides up behind the card and the card sinks back to its row. Mount it inside an
  <AnimatePresence> (the exit is part of it).

    <AnimatePresence>
      {open && (
        <CardDrawer from={() => rowEl} area={() => columnEl} head={<RowCard … />}>
          …the panel's cards…
        </CardDrawer>
      )}
    </AnimatePresence>

  The drawer positions itself over `area`, relative to its nearest positioned ancestor. Its content
  scrolls without a visible scrollbar; `footer` stays at its foot (an action island).
*/

export interface CardDrawerProps {
  /** The card that rises: draw it like the row it opens from. */
  head: ReactNode;
  /** The row it rises from (its top edge is where the card starts). */
  from: () => HTMLElement | null;
  /** The area it fills (the column the row is in). */
  area: () => HTMLElement | null;
  /** Stays at the foot of the drawer, over the content. */
  footer?: ReactNode;
  /** The drawer is the area's container: the card ring and corners, its content 8px in (match a framed ScrollContainer area). */
  framed?: boolean;
  /**
   * Closes it (Escape, through the layer stack: only when it is the top layer, after any field that
   * used the Escape). Without it the drawer doesn't answer Escape (the host does).
   */
  onClose?: () => void;
  className?: string;
  children: ReactNode;
}

type Box = { top: number; left: number; width: number; height: number; rise: number };

export function CardDrawer({ head, from, area, footer, framed = false, onClose, className, children }: CardDrawerProps) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  // In the stack while present (it leaves it as its exit starts); focus goes back to its row.
  const present = useIsPresent();
  const layer = useLayer({ open: present && !!onClose, kind: 'inline', refs: [ref], onDismiss: () => onClose?.(), dismissOnOutside: false, returnFocus: false });
  const [box, setBox] = useState<Box | null>(null);
  // Framed, the drawer is the area's container (ring, corners, 8px in); its card rises inside it.
  const inset = framed ? INSET : 0;

  useLayoutEffect(() => {
    const host = ref.current?.offsetParent as HTMLElement | null;
    const a = area();
    if (!host || !a) return;
    const h = host.getBoundingClientRect();
    const r = a.getBoundingClientRect();
    const row = from()?.getBoundingClientRect();
    setBox({ top: r.top - h.top, left: r.left - h.left, width: r.width, height: r.height, rise: row ? Math.max(0, row.top - r.top - inset) : 0 });
    // Focus goes back to the row the drawer opened from.
    const back = from();
    return () => back?.focus({ preventScroll: true });
    // Measured once, at opening: the area doesn't move while the drawer is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The header card's height: the content starts just below it (and scrolls under it).
  const headRef = useRef<HTMLDivElement>(null);
  const [headHeight, setHeadHeight] = useState(72);
  useLayoutEffect(() => {
    const el = headRef.current;
    if (!el) return;
    const measure = () => setHeadHeight(el.offsetHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [box]);
  // Once shown (an invisible element can't take focus), focus comes in so Escape and the keyboard reach it.
  const shown = !!box;
  useLayoutEffect(() => {
    if (shown) ref.current?.focus({ preventScroll: true });
  }, [shown]);

  return (
    <div
      ref={ref}
      data-ds-component="CardDrawer"
      {...layer.layerProps}
      tabIndex={-1}
      className={cn('absolute overflow-hidden outline-none', framed && 'gradient-ring-over isolate rounded-[32px] border-gradient-v2', !box && 'invisible', className)}
      style={box ? { top: box.top, left: box.left, width: box.width, height: box.height } : undefined}
    >
      {/* Mounted only once the row is measured, so the card starts where the row is and slides up
          from there (never from the top). */}
      {box && (
        <>
          {/* The rest of the list fades away under the drawer (the area's own ground colour). */}
          <motion.div
            aria-hidden
            className="absolute inset-0 bg-bg-solid-base"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: MOTION.drawer.fade }}
            exit={{ opacity: 0, transition: { ...MOTION.drawer.fade, delay: reduce ? 0 : MOTION.drawer.fadeOutDelay } }}
          />
          {/* The card and its panel travel together. The panel scrolls under the card (which floats
              on the system header blur, as every panel header does) and starts just below it; it
              comes in from behind the card. */}
          <motion.div
            className="absolute"
            style={{ top: inset, left: inset, right: inset, bottom: 0 }}
            initial={reduce ? { opacity: 0 } : { y: box.rise }}
            animate={reduce ? { opacity: 1 } : { y: 0, transition: SPRING.smooth }}
            exit={reduce ? { opacity: 0 } : { y: box.rise, transition: { ...SPRING.smooth, delay: MOTION.drawer.sinkDelay } }}
          >
            {/* Framed, the clip reaches the container's edges (the content pads back in), so the
                panel's card shadows are not cut at its sides and it scrolls up to the very top. */}
            <div className="absolute overflow-hidden" style={{ top: -inset, bottom: 0, left: -inset, right: -inset }}>
              <motion.div
                className="h-full"
                initial={reduce ? { opacity: 0 } : { y: '-100%' }}
                animate={reduce ? { opacity: 1 } : { y: 0, transition: { ...SPRING.smooth, delay: MOTION.drawer.contentDelay } }}
                exit={reduce ? { opacity: 0 } : { y: '-100%', transition: MOTION.drawer.contentOut }}
              >
                <ScrollContainer
                  surface="none"
                  radius="none"
                  padding="none"
                  className="h-full"
                  style={{ ['--cd-top' as string]: `${inset + headHeight + GAP}px`, ['--cd-side' as string]: `${inset}px` }}
                  contentClassName="pt-[var(--cd-top)] px-[var(--cd-side)] pb-[calc(var(--cd-side)+var(--ds-panel-action-clearance))]"
                >
                  <LayerScope layer={layer}>{children}</LayerScope>
                </ScrollContainer>
              </motion.div>
              {footer && <PanelActionSpace className="absolute inset-x-0 bottom-0" style={{ paddingInline: inset }}>{footer}</PanelActionSpace>}
            </div>
            {/* The header: the card on the blur band, which reaches up to the container's edge. */}
            <div
              className="header-backdrop-blur absolute rounded-t-[inherit]"
              style={{ zIndex: Z.band, top: -inset, left: -inset, right: -inset, paddingTop: inset, paddingInline: inset, paddingBottom: GAP * 2 }}
            >
              <div ref={headRef} className="relative">
                {head}
              </div>
            </div>
          </motion.div>
        </>
      )}
    </div>
  );
}
