'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useLayer } from './Layers/LayerStack';

/**
 * Shared plumbing for things that float over the page (Menu, Popover, Select list, Tooltip).
 * Positioned with `position: fixed` from the trigger's rect, flipped when it would leave the
 * viewport, and portalled to <body>. The portal root carries `data-widgera-nested-modal="true"` so
 * clicking inside it never reads as "outside" to an open WidgeraModal (which would close the app).
 * Built in-house for now; it is the one place to swap in Radix later without touching callers.
 */
export type Side = 'top' | 'bottom' | 'left' | 'right';
export type Align = 'start' | 'center' | 'end';

/**
 * `container`: portal into this element instead of <body> (a list opened inside a panel that keeps
 * focus within itself; positions stay viewport-fixed, so the container must not be transformed).
 */
export function FloatingPortal({ children, container }: { children: ReactNode; container?: HTMLElement | null }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(<div data-widgera-nested-modal="true">{children}</div>, container ?? document.body);
}

/**
 * Where `position: fixed` measures from for this element: the viewport, unless an ancestor makes
 * itself the containing block (a transform, filter, perspective, `contain`, `will-change` of those,
 * or a backdrop filter). A list portalled into a panel that slid in (its layer keeps a transform)
 * would otherwise open lower by exactly that panel's offset.
 */
function fixedOrigin(node: HTMLElement): { x: number; y: number } {
  for (let el = node.parentElement; el && el !== document.documentElement; el = el.parentElement) {
    const cs = getComputedStyle(el);
    if (
      cs.transform !== 'none' || cs.translate !== 'none' || cs.scale !== 'none' || cs.rotate !== 'none' ||
      cs.filter !== 'none' || cs.perspective !== 'none' || cs.backdropFilter !== 'none' ||
      /paint|layout|strict|content/.test(cs.contain) || /transform|filter|perspective/.test(cs.willChange)
    ) {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top };
    }
  }
  return { x: 0, y: 0 };
}

export function useFloating(
  anchorRef: RefObject<HTMLElement | null>,
  open: boolean,
  { side = 'bottom', align = 'start', offset = 6, matchWidth = false }: { side?: Side; align?: Align; offset?: number; matchWidth?: boolean } = {}
) {
  const floatingRef = useRef<HTMLDivElement | null>(null);
  // The panel mounts a render after `open` flips (it is portalled), so position it when it attaches.
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const setFloating = useCallback((n: HTMLDivElement | null) => {
    floatingRef.current = n;
    setEl(n);
  }, []);
  const [style, setStyle] = useState<React.CSSProperties>({ position: 'fixed', top: -9999, left: -9999 });
  /** The side it actually opened on (it flips when there is no room), for the motion's origin. */
  const [placement, setPlacement] = useState<Side>(side);

  const update = useCallback(() => {
    const a = anchorRef.current?.getBoundingClientRect();
    const f = floatingRef.current;
    if (!a || !f) return;
    const fw = f.offsetWidth;
    const fh = f.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let s = side;
    if (s === 'bottom' && a.bottom + offset + fh > vh && a.top - offset - fh > 0) s = 'top';
    else if (s === 'top' && a.top - offset - fh < 0 && a.bottom + offset + fh < vh) s = 'bottom';
    let top = 0;
    let left = 0;
    if (s === 'bottom' || s === 'top') {
      top = s === 'bottom' ? a.bottom + offset : a.top - offset - fh;
      left = align === 'start' ? a.left : align === 'end' ? a.right - fw : a.left + a.width / 2 - fw / 2;
    } else {
      left = s === 'right' ? a.right + offset : a.left - offset - fw;
      top = align === 'start' ? a.top : align === 'end' ? a.bottom - fh : a.top + a.height / 2 - fh / 2;
    }
    left = Math.max(8, Math.min(left, vw - fw - 8));
    top = Math.max(8, Math.min(top, vh - fh - 8));
    const origin = fixedOrigin(f);
    setStyle({ position: 'fixed', top: top - origin.y, left: left - origin.x, ...(matchWidth ? { minWidth: a.width } : {}) });
    setPlacement(s);
  }, [anchorRef, side, align, offset, matchWidth]);

  useLayoutEffect(() => {
    if (!open || !el) return;
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, el, update]);

  return { floatingRef, setFloating, style, update, placement };
}

/**
 * Closes on Escape and on a pointer press outside both the trigger and the floating element, through
 * the layer stack (Layers/LayerStack): only the top layer closes, a field that used the Escape keeps
 * it, and a press inside a list opened from this one is not outside. Returns the layer (its
 * `zIndex` above whatever it was opened from; wrap its content in `LayerScope` to nest).
 */
export function useDismiss(open: boolean, onClose: () => void, refs: RefObject<HTMLElement | null>[], options: { onEscape?: () => boolean } = {}) {
  return useLayer({ open, kind: 'popover', refs, onDismiss: () => onClose(), onEscape: options.onEscape });
}

/**
 * Keeps Tab inside `ref` while active and returns focus to where it was on close.
 * @deprecated The layer stack does this (`useLayer({ trapFocus: true, initialFocus: 'first' })`).
 */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const previous = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const focusables = () =>
      Array.from(el?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])') ?? []);
    (focusables()[0] ?? el)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !el) return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [ref, active]);
}
