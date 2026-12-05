'use client';
import { isValidElement, useCallback } from 'react';
import type { ReactNode, Ref, RefCallback, RefObject } from 'react';
import { affordance, isSensitiveField, readStringArg, redactText, useAiRegion } from '@/lib/ai';
import type { Affordance, AffordanceEffect, AffordanceHandler, AiHint } from '@/lib/ai';
type AnyRef<T> = Ref<T> | undefined;
function assign<T>(ref: AnyRef<T>, node: T | null): (() => void) | void {
    if (typeof ref === 'function')
        return ref(node) as (() => void) | void;
    if (ref)
        (ref as RefObject<T | null>).current = node;
}
export function useMergedRef<T>(first: AnyRef<T>, second: AnyRef<T>): RefCallback<T> {
    return useCallback((node: T | null) => {
        const firstCleanup = assign(first, node);
        const secondCleanup = assign(second, node);
        return () => {
            if (typeof firstCleanup === 'function')
                firstCleanup();
            else
                assign(first, null);
            if (typeof secondCleanup === 'function')
                secondCleanup();
            else
                assign(second, null);
        };
    }, [first, second]);
}
export function aiRef<E extends HTMLElement>(binding: {
    active: boolean;
    ref: RefCallback<E>;
}): RefCallback<E> | undefined {
    return binding.active ? binding.ref : undefined;
}
export function aiAnchor(props: Record<string, unknown>): Record<string, unknown> {
    if (!('onFocus' in props))
        return props;
    const anchor: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(props))
        if (key !== 'onFocus')
            anchor[key] = value;
    return anchor;
}
export function withAiFocus<A extends unknown[]>(own: ((...args: A) => void) | undefined, props: Record<string, unknown>): ((...args: A) => void) | undefined {
    const report = props.onFocus as (() => void) | undefined;
    if (!report)
        return own;
    return (...args: A) => {
        own?.(...args);
        report();
    };
}
export function hintUnlessOwnId(ai: AiHint | undefined, ownId: string | undefined): AiHint | undefined {
    return ownId ? false : ai;
}
export function withHintDefaults(ai: AiHint | undefined, defaults: {
    invoke?: string;
    effect?: AffordanceEffect;
}): AiHint {
    if (ai === false)
        return false;
    return { ...defaults, ...(ai ?? {}) };
}
export function selectAffordance(options: string[], ai: AiHint | undefined, name = 'select', description = 'Pick an option'): Affordance {
    const hint = ai || {};
    return affordance({
        name,
        kind: 'invoke',
        effect: hint.effect ?? 'view',
        description: hint.description ?? description,
        params: {
            type: 'object',
            properties: { value: { type: 'string', ...(options.length > 0 ? { enum: options } : {}) } },
            required: ['value'],
        },
    });
}
export function selectHandler<O>(options: readonly O[], read: (option: O) => {
    label: string;
    value?: string | number;
}, pick: (option: O) => void, rest?: AffordanceHandler, name = 'select'): AffordanceHandler {
    return (affordanceName, args) => {
        if (affordanceName !== name)
            return rest?.(affordanceName, args);
        const wanted = readStringArg(args, 'value');
        if (wanted === null)
            return;
        const option = options.find(o => read(o).label === wanted) ??
            options.find(o => String(read(o).value) === wanted) ??
            options.find(o => read(o).label.toLowerCase() === wanted.toLowerCase());
        if (option !== undefined)
            pick(option);
    };
}
export function nodeText(node: ReactNode): string {
    if (node === null || node === undefined || typeof node === 'boolean')
        return '';
    if (typeof node === 'string' || typeof node === 'number')
        return String(node);
    if (Array.isArray(node))
        return node.map(nodeText).join(' ');
    if (isValidElement<{
        children?: ReactNode;
    }>(node))
        return nodeText(node.props.children);
    return '';
}
export function shownText(node: ReactNode): string | undefined {
    const text = redactText(nodeText(node).replace(/\s+/g, ' ').trim());
    return text ? text.slice(0, 240) : undefined;
}
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
export function readDayArg(args: Record<string, unknown> | undefined, key: string): string | null {
    const raw = readStringArg(args, key)?.slice(0, 10) ?? null;
    if (!raw || !ISO_DAY.test(raw))
        return null;
    const [year, month, day] = raw.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? raw : null;
}
export const DAY_PARAM = { type: 'string', format: 'date', description: 'YYYY-MM-DD' } as const;
export function useFieldSealed(ai: AiHint | undefined, facts: {
    label?: string;
    placeholder?: string;
    name?: string;
}): boolean {
    const region = useAiRegion();
    return (ai !== false &&
        isSensitiveField({
            ...facts,
            marked: ai?.sensitive === true,
            markedNotSensitive: ai?.sensitive === false,
            inSensitiveRegion: region?.sensitive === true,
        }));
}
export function sealedHint(ai: AiHint | undefined, sealed: boolean, extra?: Exclude<AiHint, false>): AiHint {
    if (ai === false)
        return false;
    return { ...(extra ?? {}), ...(ai ?? {}), ...(sealed ? { sensitive: true } : {}) };
}
