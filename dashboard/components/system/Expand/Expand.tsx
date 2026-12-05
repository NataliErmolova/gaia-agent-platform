'use client';
import { useLayoutEffect, useRef, type HTMLAttributes, type ReactNode, type Ref, type RefObject } from 'react';
import { animate, usePresence, useReducedMotion, type Transition } from 'framer-motion';
import { buildOutBlocks } from '@/components/layers/BuildOut';
import { morphFromBox, visibleBox, type MorphHandle, type ViewportBox } from '@/components/layers/boxMorph';
import { REDUCED_FADE, SLOT_OUT, SLOT_TRAVEL_PX, SPRING, slotDelay } from '@/components/layers/motion';
export interface ExpandOptions {
    origin: () => HTMLElement | null;
    hideOrigin?: boolean;
    buildOut?: boolean;
    contentSelector?: string;
    spring?: Transition;
}
export function useExpand(ref: RefObject<HTMLElement | null>, { origin, hideOrigin = true, buildOut = true, contentSelector, spring = SPRING.smooth }: ExpandOptions) {
    const reduced = useReducedMotion() ?? false;
    const [isPresent, safeToRemove] = usePresence();
    const handle = useRef<MorphHandle | null>(null);
    const originNode = useRef<HTMLElement | null>(null);
    const findOrigin = useRef(origin);
    useLayoutEffect(() => {
        findOrigin.current = origin;
    });
    const blocks = (node: HTMLElement) => (buildOut ? buildOutBlocks(contentSelector ? node.querySelector(contentSelector) : node) : []);
    const showOrigin = () => {
        if (originNode.current)
            originNode.current.style.visibility = '';
    };
    useLayoutEffect(() => {
        const node = ref.current;
        if (!node)
            return;
        const from = findOrigin.current();
        originNode.current = from;
        if (reduced || !from || !from.isConnected) {
            node.style.opacity = '0';
            const fade = animate(node, { opacity: 1 }, REDUCED_FADE);
            return () => fade.stop();
        }
        const box: ViewportBox = visibleBox(from);
        handle.current = morphFromBox(node, box, { spring, fadeIn: true, radius: parseFloat(getComputedStyle(node).borderTopLeftRadius) || undefined });
        if (hideOrigin)
            from.style.visibility = 'hidden';
        const items = blocks(node);
        items.forEach(el => {
            el.style.opacity = '0';
            el.style.transform = `translateY(${SLOT_TRAVEL_PX}px)`;
        });
        const runs = items.map((el, i) => animate(el, { opacity: [0, 1], y: [SLOT_TRAVEL_PX, 0] }, { ...SPRING.smooth, delay: slotDelay(i) }));
        return () => {
            runs.forEach(r => r.stop());
            handle.current?.stop();
            showOrigin();
        };
    }, []);
    useLayoutEffect(() => {
        if (isPresent)
            return;
        const node = ref.current;
        const done = () => {
            showOrigin();
            safeToRemove?.();
        };
        if (!node)
            return done();
        const now = findOrigin.current() ?? originNode.current;
        if (now !== originNode.current) {
            showOrigin();
            originNode.current = now;
            if (now && hideOrigin)
                now.style.visibility = 'hidden';
        }
        if (reduced || !now || !now.isConnected) {
            const fade = animate(node, { opacity: 0 }, REDUCED_FADE);
            void fade.then(done);
            return () => fade.stop();
        }
        blocks(node).forEach(el => void animate(el, { opacity: 0, y: SLOT_TRAVEL_PX }, SLOT_OUT));
        handle.current = morphFromBox(node, visibleBox(now), { spring: SPRING.settle, fadeIn: true, reverse: true, radius: parseFloat(getComputedStyle(node).borderTopLeftRadius) || undefined, onDone: done });
        if (!handle.current)
            done();
    }, [isPresent]);
}
export interface ExpandProps extends HTMLAttributes<HTMLDivElement>, ExpandOptions {
    children: ReactNode;
    ref?: Ref<HTMLDivElement>;
}
export function Expand({ origin, hideOrigin, buildOut, contentSelector, spring, children, ref, ...rest }: ExpandProps) {
    const own = useRef<HTMLDivElement>(null);
    useExpand(own, { origin, hideOrigin, buildOut, contentSelector, spring });
    return (<div ref={node => {
            own.current = node;
            if (typeof ref === 'function')
                ref(node);
            else if (ref)
                (ref as {
                    current: HTMLDivElement | null;
                }).current = node;
        }} data-ds-component="Expand" {...rest}>
      {children}
    </div>);
}
export function ExpandDriver({ target, ...options }: ExpandOptions & {
    target: RefObject<HTMLElement | null>;
}) {
    useExpand(target, options);
    return null;
}
