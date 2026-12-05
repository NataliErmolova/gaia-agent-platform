'use client';

import { isValidElement, useCallback } from 'react';
import type { ReactNode, Ref, RefCallback, RefObject } from 'react';
import { affordance, isSensitiveField, readStringArg, redactText, useAiRegion } from '@/lib/ai';
import type { Affordance, AffordanceEffect, AffordanceHandler, AiHint } from '@/lib/ai';

/**
 * Small glue the design-system primitives share to describe themselves through `useAiPrimitive`.
 * Every helper returns the primitive's own value untouched when the binding is inactive (outside an
 * `AiRegion`, `ai={false}`, runtime off), so the rendered DOM stays byte-identical.
 */

type AnyRef<T> = Ref<T> | undefined;

function assign<T>(ref: AnyRef<T>, node: T | null): (() => void) | void {
  if (typeof ref === 'function') return ref(node) as (() => void) | void;
  if (ref) (ref as RefObject<T | null>).current = node;
}

/**
 * One callback ref feeding every given ref. Stable while the refs are, so React does not detach
 * and re-attach it on each render. Honours React 19 ref cleanups.
 */
export function useMergedRef<T>(first: AnyRef<T>, second: AnyRef<T>): RefCallback<T> {
  return useCallback(
    (node: T | null) => {
      const firstCleanup = assign(first, node);
      const secondCleanup = assign(second, node);
      return () => {
        if (typeof firstCleanup === 'function') firstCleanup();
        else assign(first, null);
        if (typeof secondCleanup === 'function') secondCleanup();
        else assign(second, null);
      };
    },
    [first, second]
  );
}

/**
 * The binding's ref only while it is registered: an inactive primitive attaches nothing new, so it
 * does not even re-render on mount.
 */
export function aiRef<E extends HTMLElement>(binding: { active: boolean; ref: RefCallback<E> }): RefCallback<E> | undefined {
  return binding.active ? binding.ref : undefined;
}

/**
 * The anchor attributes of a binding, without its focus reporter (compose that with
 * `withAiFocus`). `{}` when inactive.
 */
export function aiAnchor(props: Record<string, unknown>): Record<string, unknown> {
  if (!('onFocus' in props)) return props;
  const anchor: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) if (key !== 'onFocus') anchor[key] = value;
  return anchor;
}

/** The element's own focus handler, followed by the binding's focus reporter when active. */
export function withAiFocus<A extends unknown[]>(
  own: ((...args: A) => void) | undefined,
  props: Record<string, unknown>
): ((...args: A) => void) | undefined {
  const report = props.onFocus as (() => void) | undefined;
  if (!report) return own;
  return (...args: A) => {
    own?.(...args);
    report();
  };
}

/**
 * A control whose `id` its caller owns (an external `<label htmlFor>`, `aria-describedby`) keeps
 * it: the anchor id would replace it and break that wiring. Such a control does not register until
 * the anchor can also be resolved by its discovery attribute.
 */
export function hintUnlessOwnId(ai: AiHint | undefined, ownId: string | undefined): AiHint | undefined {
  return ownId ? false : ai;
}

/** Fills an `ai` hint with a primitive's defaults; `false` (opt out) stays `false`. */
export function withHintDefaults(
  ai: AiHint | undefined,
  defaults: { invoke?: string; effect?: AffordanceEffect }
): AiHint {
  if (ai === false) return false;
  return { ...defaults, ...(ai ?? {}) };
}

/**
 * The `invoke select {value}` affordance of a custom (non-native) select: the value is one of the
 * option labels. Effect `view` unless the call site declares one (a pick that saves is `update`).
 */
export function selectAffordance(
  options: string[],
  ai: AiHint | undefined,
  name = 'select',
  description = 'Pick an option'
): Affordance {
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

/**
 * Runs a custom select's own handler for the option the operator named (by label, or by value),
 * ignoring names that are not options. Other affordance names fall through to `rest`.
 */
export function selectHandler<O>(
  options: readonly O[],
  read: (option: O) => { label: string; value?: string | number },
  pick: (option: O) => void,
  rest?: AffordanceHandler,
  name = 'select'
): AffordanceHandler {
  return (affordanceName, args) => {
    if (affordanceName !== name) return rest?.(affordanceName, args);
    const wanted = readStringArg(args, 'value');
    if (wanted === null) return;
    const option =
      options.find(o => read(o).label === wanted) ??
      options.find(o => String(read(o).value) === wanted) ??
      options.find(o => read(o).label.toLowerCase() === wanted.toLowerCase());
    if (option !== undefined) pick(option);
  };
}

/** The visible text of a React node (strings and numbers, through elements' children). */
export function nodeText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join(' ');
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeText(node.props.children);
  return '';
}

/**
 * `nodeText` as the assistant may read it: whitespace-collapsed, self-authorising URL parts and
 * tokens stripped (`redactText`), cut to the contract's field cap; undefined when empty.
 */
export function shownText(node: ReactNode): string | undefined {
  const text = redactText(nodeText(node).replace(/\s+/g, ' ').trim());
  return text ? text.slice(0, 240) : undefined;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day (`YYYY-MM-DD`) from operator args, or null ("2026-02-30" is refused). */
export function readDayArg(args: Record<string, unknown> | undefined, key: string): string | null {
  const raw = readStringArg(args, key)?.slice(0, 10) ?? null;
  if (!raw || !ISO_DAY.test(raw)) return null;
  const [year, month, day] = raw.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? raw : null;
}

/** A JSON-schema property for a calendar day. */
export const DAY_PARAM = { type: 'string', format: 'date', description: 'YYYY-MM-DD' } as const;

/**
 * Whether a field-like component that does NOT register as a field (a read button, a label/value
 * row) shows a secret: the same detection `useAiPrimitive` applies to fields (DESIGN 4.9). Pass the
 * result on as `sensitive: true` so its text never enters label or state.
 */
export function useFieldSealed(
  ai: AiHint | undefined,
  facts: { label?: string; placeholder?: string; name?: string }
): boolean {
  const region = useAiRegion();
  return (
    ai !== false &&
    isSensitiveField({
      ...facts,
      marked: ai?.sensitive === true,
      markedNotSensitive: ai?.sensitive === false,
      inSensitiveRegion: region?.sensitive === true,
    })
  );
}

/** `ai` with `sensitive: true` added when sealed, and any extra defaults; `false` stays `false`. */
export function sealedHint(ai: AiHint | undefined, sealed: boolean, extra?: Exclude<AiHint, false>): AiHint {
  if (ai === false) return false;
  return { ...(extra ?? {}), ...(ai ?? {}), ...(sealed ? { sensitive: true } : {}) };
}
