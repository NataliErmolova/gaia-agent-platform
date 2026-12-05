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
const INSET = 8;
const GAP = 8;
export interface CardDrawerProps {
    head: ReactNode;
    from: () => HTMLElement | null;
    area: () => HTMLElement | null;
    footer?: ReactNode;
    framed?: boolean;
    onClose?: () => void;
    className?: string;
    children: ReactNode;
}
type Box = {
    top: number;
    left: number;
    width: number;
    height: number;
    rise: number;
};
export function CardDrawer({ head, from, area, footer, framed = false, onClose, className, children }: CardDrawerProps) {
    const reduce = useReducedMotion();
    const ref = useRef<HTMLDivElement>(null);
    const present = useIsPresent();
    const layer = useLayer({ open: present && !!onClose, kind: 'inline', refs: [ref], onDismiss: () => onClose?.(), dismissOnOutside: false, returnFocus: false });
    const [box, setBox] = useState<Box | null>(null);
    const inset = framed ? INSET : 0;
    useLayoutEffect(() => {
        const host = ref.current?.offsetParent as HTMLElement | null;
        const a = area();
        if (!host || !a)
            return;
        const h = host.getBoundingClientRect();
        const r = a.getBoundingClientRect();
        const row = from()?.getBoundingClientRect();
        setBox({ top: r.top - h.top, left: r.left - h.left, width: r.width, height: r.height, rise: row ? Math.max(0, row.top - r.top - inset) : 0 });
        const back = from();
        return () => back?.focus({ preventScroll: true });
    }, []);
    const headRef = useRef<HTMLDivElement>(null);
    const [headHeight, setHeadHeight] = useState(72);
    useLayoutEffect(() => {
        const el = headRef.current;
        if (!el)
            return;
        const measure = () => setHeadHeight(el.offsetHeight);
        measure();
        if (typeof ResizeObserver === 'undefined')
            return;
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, [box]);
    const shown = !!box;
    useLayoutEffect(() => {
        if (shown)
            ref.current?.focus({ preventScroll: true });
    }, [shown]);
    return (<div ref={ref} data-ds-component="CardDrawer" {...layer.layerProps} tabIndex={-1} className={cn('absolute overflow-hidden outline-none', framed && 'gradient-ring-over isolate rounded-[32px] border-gradient-v2', !box && 'invisible', className)} style={box ? { top: box.top, left: box.left, width: box.width, height: box.height } : undefined}>
      
      {box && (<>
          
          <motion.div aria-hidden className="absolute inset-0 bg-bg-solid-base" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: MOTION.drawer.fade }} exit={{ opacity: 0, transition: { ...MOTION.drawer.fade, delay: reduce ? 0 : MOTION.drawer.fadeOutDelay } }}/>
          
          <motion.div className="absolute" style={{ top: inset, left: inset, right: inset, bottom: 0 }} initial={reduce ? { opacity: 0 } : { y: box.rise }} animate={reduce ? { opacity: 1 } : { y: 0, transition: SPRING.smooth }} exit={reduce ? { opacity: 0 } : { y: box.rise, transition: { ...SPRING.smooth, delay: MOTION.drawer.sinkDelay } }}>
            
            <div className="absolute overflow-hidden" style={{ top: -inset, bottom: 0, left: -inset, right: -inset }}>
              <motion.div className="h-full" initial={reduce ? { opacity: 0 } : { y: '-100%' }} animate={reduce ? { opacity: 1 } : { y: 0, transition: { ...SPRING.smooth, delay: MOTION.drawer.contentDelay } }} exit={reduce ? { opacity: 0 } : { y: '-100%', transition: MOTION.drawer.contentOut }}>
                <ScrollContainer surface="none" radius="none" padding="none" className="h-full" style={{ ['--cd-top' as string]: `${inset + headHeight + GAP}px`, ['--cd-side' as string]: `${inset}px` }} contentClassName="pt-[var(--cd-top)] px-[var(--cd-side)] pb-[calc(var(--cd-side)+var(--ds-panel-action-clearance))]">
                  <LayerScope layer={layer}>{children}</LayerScope>
                </ScrollContainer>
              </motion.div>
              {footer && <PanelActionSpace className="absolute inset-x-0 bottom-0" style={{ paddingInline: inset }}>{footer}</PanelActionSpace>}
            </div>
            
            <div className="header-backdrop-blur absolute rounded-t-[inherit]" style={{ zIndex: Z.band, top: -inset, left: -inset, right: -inset, paddingTop: inset, paddingInline: inset, paddingBottom: GAP * 2 }}>
              <div ref={headRef} className="relative">
                {head}
              </div>
            </div>
          </motion.div>
        </>)}
    </div>);
}
