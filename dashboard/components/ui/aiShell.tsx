'use client';
import { isValidElement, useCallback, useMemo, useRef } from 'react';
import type { FocusEvent, FocusEventHandler, ReactNode, Ref, RefCallback } from 'react';
import { AiRegion, affordance, useAiComponent, useAiPrimitive, useAiRegion } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
export function nodeText(node: ReactNode): string {
    if (node === null || node === undefined || typeof node === 'boolean')
        return '';
    if (typeof node === 'string' || typeof node === 'number')
        return String(node);
    if (Array.isArray(node))
        return node.map(nodeText).join('');
    if (isValidElement<{
        children?: ReactNode;
    }>(node))
        return nodeText(node.props.children);
    return '';
}
function cleanLabel(text: string | undefined): string | undefined {
    const trimmed = text?.replace(/\s+/g, ' ').trim();
    return trimmed ? trimmed.slice(0, 240) : undefined;
}
export function useMergedRef<E>(...refs: Array<Ref<E> | undefined>): RefCallback<E> {
    return useCallback((element: E | null) => {
        for (const ref of refs) {
            if (!ref)
                continue;
            if (typeof ref === 'function')
                ref(element);
            else
                (ref as {
                    current: E | null;
                }).current = element;
        }
    }, refs);
}
export interface AiButtonOptions<E extends HTMLElement> {
    ai?: AiHint;
    ariaLabel?: string;
    title?: string;
    children?: ReactNode;
    disabled?: boolean;
    busy?: boolean;
    onFocus?: FocusEventHandler<E>;
}
export interface AiButtonBinding<E extends HTMLElement> {
    ref: RefCallback<E> | undefined;
    props: Record<string, unknown>;
}
export function useAiButton<E extends HTMLElement = HTMLButtonElement>({ ai, ariaLabel, title, children, disabled, busy, onFocus, }: AiButtonOptions<E>): AiButtonBinding<E> {
    const binding = useAiPrimitive<E>({ primitive: 'button', ariaLabel, title, children, disabled, busy }, ai);
    const reportFocus = binding.props.onFocus as (() => void) | undefined;
    const hintLabel = ai ? cleanLabel(ai.label) : undefined;
    const iconOnly = !ariaLabel && !cleanLabel(nodeText(children));
    const props = useMemo<Record<string, unknown>>(() => {
        if (!binding.active)
            return binding.props;
        return {
            ...binding.props,
            onFocus: (event: FocusEvent<E>) => {
                onFocus?.(event);
                reportFocus?.();
            },
            ...(iconOnly && hintLabel ? { 'aria-label': hintLabel } : {}),
        };
    }, [binding.active, binding.props, onFocus, reportFocus, iconOnly, hintLabel]);
    return { ref: binding.active ? binding.ref : undefined, props };
}
export interface AiShellOptions {
    region?: string;
    title?: ReactNode;
    label?: string;
    onClose?: () => void;
    type?: string;
}
export interface AiShellBinding<E extends HTMLElement> {
    active: boolean;
    ref: RefCallback<E> | undefined;
    props: Record<string, string>;
    wrap: (children: ReactNode) => ReactNode;
}
const NO_PROPS: Record<string, string> = Object.freeze({}) as Record<string, string>;
export function useAiShell<E extends HTMLElement = HTMLDivElement>({ region, title, label, onClose, type = 'modal', }: AiShellOptions): AiShellBinding<E> {
    const parent = useAiRegion();
    const path = region ? (parent ? `${parent.path}/${region}` : region) : null;
    const name = cleanLabel(label) ?? cleanLabel(nodeText(title)) ?? region;
    const canClose = onClose !== undefined;
    const spec = path
        ? {
            id: `${path}:main`,
            type,
            role: 'container' as const,
            label: name,
            region: path,
            state: {},
            affordances: canClose
                ? [affordance({ name: 'close', kind: 'invoke', effect: 'view', description: 'Close' })]
                : [],
        }
        : null;
    const closeRef = useRef(onClose);
    closeRef.current = onClose;
    const binding = useAiComponent<E>(spec, name => {
        if (name === 'close')
            closeRef.current?.();
    });
    const props = useMemo<Record<string, string>>(() => (binding.active ? { ...binding.anchorProps, role: 'main' } : NO_PROPS), [binding.active, binding.anchorProps]);
    const regionLabel = name;
    const wrap = useCallback((children: ReactNode) => region ? (<AiRegion id={region} label={regionLabel}>
          {children}
        </AiRegion>) : (children), [region, regionLabel]);
    return { active: binding.active, ref: binding.active ? binding.ref : undefined, props, wrap };
}
