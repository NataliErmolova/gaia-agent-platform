'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { motionPreset } from '../motion';
import { LayerScope, useLayer } from '../Layers/LayerStack';
import { Z } from '../Layers/z';
import { clippingRect, computeFloatingPosition, type FloatingOptions, type FloatingPosition, type Rect, } from '@/components/ui-v2/Popover/computePosition';
import { useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { useMergedRef } from '@/components/ui/aiShell';
export const POPOVER_Z_INDEX = Z.popover;
export type PopoverBoundary = 'clipping-ancestors' | 'viewport' | RefObject<HTMLElement | null>;
export interface PopoverProps extends FloatingOptions {
    open: boolean;
    onClose: () => void;
    anchorRef: RefObject<HTMLElement | null>;
    children: ReactNode;
    boundary?: PopoverBoundary;
    width?: number | string;
    zIndex?: number;
    className?: string;
    restoreFocus?: boolean;
    onEscape?: () => boolean;
    onReady?: () => void;
    role?: string;
    ariaLabel?: string;
    ai?: AiHint;
}
function boundaryRect(anchor: HTMLElement, boundary: PopoverBoundary): Rect {
    if (boundary === 'viewport')
        return { top: 0, left: 0, right: window.innerWidth, bottom: window.innerHeight };
    if (boundary === 'clipping-ancestors')
        return clippingRect(anchor);
    const el = boundary.current;
    if (!el)
        return clippingRect(anchor);
    const r = el.getBoundingClientRect();
    return { top: r.top, left: r.left, right: r.right, bottom: r.bottom };
}
export function FloatingLayer({ open, onClose, anchorRef, children, boundary = 'clipping-ancestors', width, zIndex, className, restoreFocus = true, onEscape, onReady, role, ariaLabel, ai, ...options }: PopoverProps) {
    const layerRef = useRef<HTMLDivElement>(null);
    const aiLayer = useAiPrimitive<HTMLDivElement>({ primitive: 'container', type: 'popover', ariaLabel, onClose }, open ? ai : false);
    const { onFocus: _layerFocus, ...aiLayerAnchor } = aiLayer.props;
    void _layerFocus;
    const mergedLayerRef = useMergedRef(layerRef, aiLayer.active ? aiLayer.ref : undefined);
    const [pos, setPos] = useState<FloatingPosition | null>(null);
    const lockedSide = useRef<FloatingPosition['side'] | null>(null);
    const readyFired = useRef(false);
    const optionsKey = JSON.stringify(options);
    const measure = useCallback(() => {
        const anchor = anchorRef.current;
        const layer = layerRef.current;
        if (!anchor || !layer)
            return;
        const a = anchor.getBoundingClientRect();
        const scroller = layer.querySelector<HTMLElement>('[data-popover-scroll]');
        const height = scroller
            ? scroller.scrollHeight + (layer.offsetHeight - scroller.clientHeight)
            : layer.scrollHeight;
        const content = { width: layer.offsetWidth, height };
        const next = computeFloatingPosition(a, content, boundaryRect(anchor, boundary), lockedSide.current ? { ...options, side: lockedSide.current, flip: false } : options);
        lockedSide.current ??= next.side;
        setPos(next);
    }, [anchorRef, boundary, optionsKey]);
    useLayoutEffect(() => {
        if (!open) {
            lockedSide.current = null;
            readyFired.current = false;
            return;
        }
        measure();
        const onMove = () => measure();
        window.addEventListener('resize', onMove);
        window.addEventListener('scroll', onMove, true);
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onMove) : null;
        if (layerRef.current)
            ro?.observe(layerRef.current);
        if (anchorRef.current)
            ro?.observe(anchorRef.current);
        return () => {
            window.removeEventListener('resize', onMove);
            window.removeEventListener('scroll', onMove, true);
            ro?.disconnect();
        };
    }, [open, measure, anchorRef]);
    useEffect(() => {
        if (!open || !pos || pos.hidden || readyFired.current)
            return;
        readyFired.current = true;
        onReady?.();
    }, [open, pos, onReady]);
    const layer = useLayer({
        open,
        kind: 'popover',
        refs: [layerRef, anchorRef],
        onEscape,
        onDismiss: () => onClose(),
        returnFocus: restoreFocus ? () => anchorRef.current?.querySelector<HTMLElement>('button, [tabindex]') ?? anchorRef.current : false,
    });
    const reduced = useReducedMotion() ?? false;
    if (typeof document === 'undefined')
        return null;
    const side = pos?.side === 'top' ? 'top' : 'bottom';
    const m = motionPreset('pop', { side, reduced });
    return createPortal(<AnimatePresence onExitComplete={() => setPos(null)}>
      {open && (<motion.div key="layer" ref={mergedLayerRef} data-portal-dropdown="true" {...layer.layerProps} role={role} aria-label={ariaLabel} {...aiLayerAnchor} onClick={e => e.stopPropagation()} className={cn('fixed flex flex-col', className)} initial={m.initial} animate={m.animate} exit={m.exit} style={{
                ...m.style,
                zIndex: zIndex ?? layer.zIndex,
                top: pos?.top ?? -9999,
                left: pos?.left ?? -9999,
                width,
                maxHeight: pos?.maxHeight,
                visibility: !pos || pos.hidden ? 'hidden' : 'visible',
            }}>
          <LayerScope layer={layer}>{children}</LayerScope>
        </motion.div>)}
    </AnimatePresence>, document.body);
}
export default FloatingLayer;
