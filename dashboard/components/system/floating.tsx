'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useLayer } from './Layers/LayerStack';
export type Side = 'top' | 'bottom' | 'left' | 'right';
export type Align = 'start' | 'center' | 'end';
export function FloatingPortal({ children, container }: {
    children: ReactNode;
    container?: HTMLElement | null;
}) {
    const [mounted, setMounted] = useState(false);
    useEffect(() => setMounted(true), []);
    if (!mounted)
        return null;
    return createPortal(<div data-nested-modal="true">{children}</div>, container ?? document.body);
}
function fixedOrigin(node: HTMLElement): {
    x: number;
    y: number;
} {
    for (let el = node.parentElement; el && el !== document.documentElement; el = el.parentElement) {
        const cs = getComputedStyle(el);
        if (cs.transform !== 'none' || cs.translate !== 'none' || cs.scale !== 'none' || cs.rotate !== 'none' ||
            cs.filter !== 'none' || cs.perspective !== 'none' || cs.backdropFilter !== 'none' ||
            /paint|layout|strict|content/.test(cs.contain) || /transform|filter|perspective/.test(cs.willChange)) {
            const r = el.getBoundingClientRect();
            return { x: r.left, y: r.top };
        }
    }
    return { x: 0, y: 0 };
}
export function useFloating(anchorRef: RefObject<HTMLElement | null>, open: boolean, { side = 'bottom', align = 'start', offset = 6, matchWidth = false }: {
    side?: Side;
    align?: Align;
    offset?: number;
    matchWidth?: boolean;
} = {}) {
    const floatingRef = useRef<HTMLDivElement | null>(null);
    const [el, setEl] = useState<HTMLDivElement | null>(null);
    const setFloating = useCallback((n: HTMLDivElement | null) => {
        floatingRef.current = n;
        setEl(n);
    }, []);
    const [style, setStyle] = useState<React.CSSProperties>({ position: 'fixed', top: -9999, left: -9999 });
    const [placement, setPlacement] = useState<Side>(side);
    const update = useCallback(() => {
        const a = anchorRef.current?.getBoundingClientRect();
        const f = floatingRef.current;
        if (!a || !f)
            return;
        const fw = f.offsetWidth;
        const fh = f.offsetHeight;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        let s = side;
        if (s === 'bottom' && a.bottom + offset + fh > vh && a.top - offset - fh > 0)
            s = 'top';
        else if (s === 'top' && a.top - offset - fh < 0 && a.bottom + offset + fh < vh)
            s = 'bottom';
        let top = 0;
        let left = 0;
        if (s === 'bottom' || s === 'top') {
            top = s === 'bottom' ? a.bottom + offset : a.top - offset - fh;
            left = align === 'start' ? a.left : align === 'end' ? a.right - fw : a.left + a.width / 2 - fw / 2;
        }
        else {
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
        if (!open || !el)
            return;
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
export function useDismiss(open: boolean, onClose: () => void, refs: RefObject<HTMLElement | null>[], options: {
    onEscape?: () => boolean;
} = {}) {
    return useLayer({ open, kind: 'popover', refs, onDismiss: () => onClose(), onEscape: options.onEscape });
}
export function useFocusTrap(ref: RefObject<HTMLElement | null>, active: boolean) {
    useEffect(() => {
        if (!active)
            return;
        const previous = document.activeElement as HTMLElement | null;
        const el = ref.current;
        const focusables = () => Array.from(el?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])') ?? []);
        (focusables()[0] ?? el)?.focus();
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Tab' || !el)
                return;
            const list = focusables();
            if (!list.length)
                return;
            const first = list[0];
            const last = list[list.length - 1];
            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            }
            else if (!e.shiftKey && document.activeElement === last) {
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
