'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { motionPreset } from '../motion';
import { LayerScope, useLayer } from '../Layers/LayerStack';
import { Z } from '../Layers/z';
import {
  clippingRect,
  computeFloatingPosition,
  type FloatingOptions,
  type FloatingPosition,
  type Rect,
} from '@/components/ui-v2/Popover/computePosition';
import { useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { useMergedRef } from '@/components/ui/aiShell';

/**
 * Kept for callers that name it. The layer's z now comes from the layer stack (above whatever it was
 * opened from); passing `zIndex` still overrides it.
 */
export const POPOVER_Z_INDEX = Z.popover;

export type PopoverBoundary = 'clipping-ancestors' | 'viewport' | RefObject<HTMLElement | null>;

export interface PopoverProps extends FloatingOptions {
  open: boolean;
  onClose: () => void;
  anchorRef: RefObject<HTMLElement | null>;
  children: ReactNode;
  /**
   * The area the layer must stay inside. Default: everything that visibly clips the anchor (the
   * modal body, a scroll pane) intersected with the viewport.
   */
  boundary?: PopoverBoundary;
  width?: number | string;
  zIndex?: number;
  className?: string;
  /** Return focus to the anchor's first focusable element when closing via Escape. */
  restoreFocus?: boolean;
  /** Let the content consume Escape first (e.g. clear a search); return true when handled. */
  onEscape?: () => boolean;
  /** Called once per opening, when the layer is positioned and visible (safe to move focus in). */
  onReady?: () => void;
  role?: string;
  ariaLabel?: string;
  /**
   * How the open layer describes itself to the assistant inside a hinted region (inert elsewhere):
   * a container labelled `ai.label` or `ariaLabel`, with a close action. Its items describe
   * themselves. `false` opts out.
   */
  ai?: AiHint;
}

function boundaryRect(anchor: HTMLElement, boundary: PopoverBoundary): Rect {
  if (boundary === 'viewport') return { top: 0, left: 0, right: window.innerWidth, bottom: window.innerHeight };
  if (boundary === 'clipping-ancestors') return clippingRect(anchor);
  const el = boundary.current;
  if (!el) return clippingRect(anchor);
  const r = el.getBoundingClientRect();
  return { top: r.top, left: r.left, right: r.right, bottom: r.bottom };
}

/**
 * A floating layer anchored to an element, rendered in a portal (never clipped by, and never
 * lengthening, the scroll container it was opened from). Repositions on scroll/resize, flips and
 * shrinks to fit its boundary, closes on outside press and Escape.
 */
/**
 * The system's floating layer (ui-v2 Popover, restyled): placed against its anchor inside a boundary,
 * flips when there's no room, stacks (Escape closes the top one), and opens AND closes with the
 * system's pop motion from the side it opened on (the old one vanished on close).
 */
export function FloatingLayer({
  open,
  onClose,
  anchorRef,
  children,
  boundary = 'clipping-ancestors',
  width,
  zIndex,
  className,
  restoreFocus = true,
  onEscape,
  onReady,
  role,
  ariaLabel,
  ai,
  ...options
}: PopoverProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const aiLayer = useAiPrimitive<HTMLDivElement>(
    { primitive: 'container', type: 'popover', ariaLabel, onClose },
    open ? ai : false
  );
  // Anchor only: focus inside the layer is its items' to report.
  const { onFocus: _layerFocus, ...aiLayerAnchor } = aiLayer.props;
  void _layerFocus;
  const mergedLayerRef = useMergedRef(layerRef, aiLayer.active ? aiLayer.ref : undefined);
  const [pos, setPos] = useState<FloatingPosition | null>(null);
  // The side chosen when the layer opened; content changes afterwards (drill-down levels, filtering)
  // keep it there instead of jumping above/below the anchor.
  const lockedSide = useRef<FloatingPosition['side'] | null>(null);
  const readyFired = useRef(false);
  const optionsKey = JSON.stringify(options);

  const measure = useCallback(() => {
    const anchor = anchorRef.current;
    const layer = layerRef.current;
    if (!anchor || !layer) return;
    const a = anchor.getBoundingClientRect();
    // Natural size, independent of the max-height already applied: an inner scroll area marked
    // data-popover-scroll reports its full content height, plus whatever chrome surrounds it.
    const scroller = layer.querySelector<HTMLElement>('[data-popover-scroll]');
    const height = scroller
      ? scroller.scrollHeight + (layer.offsetHeight - scroller.clientHeight)
      : layer.scrollHeight;
    const content = { width: layer.offsetWidth, height };
    const next = computeFloatingPosition(
      a,
      content,
      boundaryRect(anchor, boundary),
      lockedSide.current ? { ...options, side: lockedSide.current, flip: false } : options
    );
    lockedSide.current ??= next.side;
    setPos(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorRef, boundary, optionsKey]);

  useLayoutEffect(() => {
    if (!open) {
      // The position is kept while the layer leaves, so it animates out where it was.
      lockedSide.current = null;
      readyFired.current = false;
      return;
    }
    measure();
    const onMove = () => measure();
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onMove) : null;
    if (layerRef.current) ro?.observe(layerRef.current);
    if (anchorRef.current) ro?.observe(anchorRef.current);
    return () => {
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
      ro?.disconnect();
    };
  }, [open, measure, anchorRef]);

  // Focus can only move into the layer once it is visible (browsers refuse to focus hidden elements).
  useEffect(() => {
    if (!open || !pos || pos.hidden || readyFired.current) return;
    readyFired.current = true;
    onReady?.();
  }, [open, pos, onReady]);

  // Escape (top layer only; `onEscape` first) and a press outside the layer and its anchor close
  // it, through the layer stack. Presses on the anchor are left to the trigger's own toggle.
  const layer = useLayer({
    open,
    kind: 'popover',
    refs: [layerRef, anchorRef],
    onEscape,
    onDismiss: () => onClose(),
    returnFocus: restoreFocus ? () => anchorRef.current?.querySelector<HTMLElement>('button, [tabindex]') ?? anchorRef.current : false,
  });

  const reduced = useReducedMotion() ?? false;
  if (typeof document === 'undefined') return null;
  const side = pos?.side === 'top' ? 'top' : 'bottom';
  const m = motionPreset('pop', { side, reduced });

  return createPortal(
    <AnimatePresence onExitComplete={() => setPos(null)}>
      {open && (
        <motion.div
          key="layer"
          ref={mergedLayerRef}
          // App-wide contract: modals ignore outside-clicks that land in a portal-dropdown, so picking
          // from this layer never dismisses the modal it was opened from.
          data-portal-dropdown="true"
          {...layer.layerProps}
          role={role}
          aria-label={ariaLabel}
          {...aiLayerAnchor}
          onClick={e => e.stopPropagation()}
          className={cn('fixed flex flex-col', className)}
          initial={m.initial}
          animate={m.animate}
          exit={m.exit}
          style={{
            ...m.style,
            zIndex: zIndex ?? layer.zIndex,
            top: pos?.top ?? -9999,
            left: pos?.left ?? -9999,
            width,
            maxHeight: pos?.maxHeight,
            visibility: !pos || pos.hidden ? 'hidden' : 'visible',
          }}
        >
          <LayerScope layer={layer}>{children}</LayerScope>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export default FloatingLayer;
