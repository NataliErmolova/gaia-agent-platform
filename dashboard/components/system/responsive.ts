'use client';
import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from 'react';
export function useOverflowsX<T extends HTMLElement>() {
    const [node, setNode] = useState<T | null>(null);
    const [overflows, setOverflows] = useState(false);
    useLayoutEffect(() => {
        if (!node)
            return;
        const measure = () => setOverflows(node.scrollWidth > node.clientWidth + 1);
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(node);
        for (const child of Array.from(node.children))
            ro.observe(child);
        return () => ro.disconnect();
    }, [node]);
    return [setNode, overflows] as const;
}
export function useCompactWhenNarrow<T extends HTMLElement>(enabled = true) {
    const [node, setNode] = useState<T | null>(null);
    const [compact, setCompact] = useState(false);
    const needed = useRef<number | null>(null);
    const measure = useCallback(() => {
        if (!node)
            return;
        setCompact(current => {
            if (!current) {
                if (node.scrollWidth <= node.clientWidth + 1)
                    return false;
                needed.current = node.scrollWidth;
                return true;
            }
            return needed.current === null || node.clientWidth < needed.current;
        });
    }, [node]);
    useLayoutEffect(() => {
        if (!node || !enabled)
            return;
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(node);
        return () => ro.disconnect();
    }, [node, enabled, measure]);
    return [setNode, enabled && compact] as const;
}
export const PHONE_MAX_WIDTH = 767;
export function useIsPhone() {
    const [phone, setPhone] = useState(false);
    useLayoutEffect(() => {
        const query = window.matchMedia(`(max-width: ${PHONE_MAX_WIDTH}px)`);
        const update = () => setPhone(query.matches);
        update();
        query.addEventListener('change', update);
        return () => query.removeEventListener('change', update);
    }, []);
    return phone;
}
export type ScreenLayout = 'desktop' | 'tablet' | 'phone';
export const AppLayoutContext = createContext<ScreenLayout | null>(null);
export function useScreenLayout(): ScreenLayout {
    const [layout, setLayout] = useState<ScreenLayout>('desktop');
    useLayoutEffect(() => {
        const phone = window.matchMedia(`(max-width: ${PHONE_MAX_WIDTH}px)`);
        const tablet = window.matchMedia('(max-width: 1151px), (pointer: coarse) and (max-width: 1400px)');
        const update = () => setLayout(phone.matches ? 'phone' : tablet.matches ? 'tablet' : 'desktop');
        update();
        phone.addEventListener('change', update);
        tablet.addEventListener('change', update);
        return () => {
            phone.removeEventListener('change', update);
            tablet.removeEventListener('change', update);
        };
    }, []);
    return layout;
}
export function useAppLayout(): ScreenLayout {
    const region = useContext(AppLayoutContext);
    const screen = useScreenLayout();
    return region ?? screen;
}
export const BottomBarContext = createContext<{
    setSearching: (searching: boolean) => void;
    registerSearch: (collapse: () => void) => () => void;
} | null>(null);
