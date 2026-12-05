'use client';
import { useLayoutEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
function place(mirror: HTMLElement, box: HTMLElement) {
    const r = box.getBoundingClientRect();
    const w = box.offsetWidth || r.width;
    const h = box.offsetHeight || r.height;
    const k = w ? r.width / w : 1;
    Object.assign(mirror.style, {
        left: `${r.left}px`,
        top: `${r.top}px`,
        width: `${w}px`,
        height: `${h}px`,
        transform: k !== 1 ? `scale(${k})` : '',
    });
}
export function useLayerMirror(box: HTMLElement | null, zIndex: number): HTMLElement | null {
    const [mirror, setMirror] = useState<HTMLElement | null>(null);
    useLayoutEffect(() => {
        if (!box)
            return;
        const el = document.createElement('div');
        el.setAttribute('data-layer-mirror', '');
        el.setAttribute('data-nested-modal', 'true');
        Object.assign(el.style, { position: 'fixed', pointerEvents: 'none', transformOrigin: '0 0' });
        document.body.appendChild(el);
        const update = () => place(el, box);
        update();
        window.addEventListener('resize', update);
        window.addEventListener('scroll', update, true);
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
        ro?.observe(box);
        setMirror(el);
        return () => {
            window.removeEventListener('resize', update);
            window.removeEventListener('scroll', update, true);
            ro?.disconnect();
            el.remove();
            setMirror(null);
        };
    }, [box]);
    useLayoutEffect(() => {
        if (mirror)
            mirror.style.zIndex = String(zIndex);
    }, [mirror, zIndex]);
    return mirror;
}
export function LayerMirror({ box, zIndex, children }: {
    box: HTMLElement | null;
    zIndex: number;
    children: ReactNode;
}) {
    const mirror = useLayerMirror(box, zIndex);
    return mirror ? createPortal(children, mirror) : null;
}
