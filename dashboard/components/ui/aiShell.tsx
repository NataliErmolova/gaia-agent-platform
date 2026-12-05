'use client';

import { isValidElement, useCallback, useMemo, useRef } from 'react';
import type { FocusEvent, FocusEventHandler, ReactNode, Ref, RefCallback } from 'react';
import { AiRegion, affordance, useAiComponent, useAiPrimitive, useAiRegion } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';

/**
 * What the shared shells (WidgeraModal, CompactModal, EditorPanel, ModalSurface, Sheet, Tray) and
 * buttons share to describe themselves to the assistant. Everything here is inert outside the AI
 * runtime: no props, no DOM, no registration.
 */

/** The text a ReactNode shows, for a label (icons and elements contribute their string children). */
export function nodeText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeText(node.props.children);
  return '';
}

function cleanLabel(text: string | undefined): string | undefined {
  const trimmed = text?.replace(/\s+/g, ' ').trim();
  return trimmed ? trimmed.slice(0, 240) : undefined;
}

/** One ref callback that feeds every given ref (object or callback); stable while they are. */
export function useMergedRef<E>(...refs: Array<Ref<E> | undefined>): RefCallback<E> {
  return useCallback(
    (element: E | null) => {
      for (const ref of refs) {
        if (!ref) continue;
        if (typeof ref === 'function') ref(element);
        else (ref as { current: E | null }).current = element;
      }
    },
    // A new ref identity re-attaches, as React does for a plain ref prop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    refs
  );
}

export interface AiButtonOptions<E extends HTMLElement> {
  ai?: AiHint;
  ariaLabel?: string;
  title?: string;
  /** The visible content; its text is a label source. */
  children?: ReactNode;
  disabled?: boolean;
  busy?: boolean;
  /** The caller's own focus handler, kept when the hint adds its focus reporter. */
  onFocus?: FocusEventHandler<E>;
}

export interface AiButtonBinding<E extends HTMLElement> {
  /** Merge with the button's own ref. Undefined while inactive, so an undescribed button keeps
   * exactly its own ref (no extra state update on mount). */
  ref: RefCallback<E> | undefined;
  /** Spread AFTER the caller's props: anchor id, discovery attribute, focus reporter, and an
   * `aria-label` for an icon-only button labelled by its hint. `{}` when inactive. */
  props: Record<string, unknown>;
}

/**
 * A shared button inside a hinted region: role action, affordance `press` (a real `click()` on the
 * button, the very path a member's click takes, so a disabled button does nothing), effect from
 * `ai.effect` (undeclared confirms), `disabled` declares `enabled: false`.
 */
export function useAiButton<E extends HTMLElement = HTMLButtonElement>({
  ai,
  ariaLabel,
  title,
  children,
  disabled,
  busy,
  onFocus,
}: AiButtonOptions<E>): AiButtonBinding<E> {
  const binding = useAiPrimitive<E>(
    { primitive: 'button', ariaLabel, title, children, disabled, busy },
    ai
  );
  const reportFocus = binding.props.onFocus as (() => void) | undefined;
  const hintLabel = ai ? cleanLabel(ai.label) : undefined;
  const iconOnly = !ariaLabel && !cleanLabel(nodeText(children));

  const props = useMemo<Record<string, unknown>>(() => {
    if (!binding.active) return binding.props;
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
  /** The shell's region id (`aiRegion`); nothing is described for the shell itself without it. */
  region?: string;
  /** The shell's title; its text is the container's label (else the region id). */
  title?: ReactNode;
  /** A plain-text label that wins over the title's text. */
  label?: string;
  /** Closes the surface: the container's `close` affordance (effect view). */
  onClose?: () => void;
  /** Component type, default "modal". */
  type?: string;
}

export interface AiShellBinding<E extends HTMLElement> {
  active: boolean;
  /** Merge onto the content wrapper. Undefined while inactive. */
  ref: RefCallback<E> | undefined;
  /** Spread on the content wrapper: the anchor and `role="main"`. `{}` when inactive. */
  props: Record<string, string>;
  /** Wraps the shell's content in its region (when `region` is set); renders no DOM. */
  wrap: (children: ReactNode) => ReactNode;
}

const NO_PROPS: Record<string, string> = Object.freeze({}) as Record<string, string>;

/**
 * A shell with `aiRegion` registers one container: label = its title, a `close` affordance when it
 * can be closed, anchored on the content wrapper, which then carries `role="main"` (the assistant
 * reads the open app surface as the page's main landmark). Its content becomes the region.
 */
export function useAiShell<E extends HTMLElement = HTMLDivElement>({
  region,
  title,
  label,
  onClose,
  type = 'modal',
}: AiShellOptions): AiShellBinding<E> {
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
    if (name === 'close') closeRef.current?.();
  });

  const props = useMemo<Record<string, string>>(
    () => (binding.active ? { ...binding.anchorProps, role: 'main' } : NO_PROPS),
    [binding.active, binding.anchorProps]
  );

  const regionLabel = name;
  const wrap = useCallback(
    (children: ReactNode) =>
      region ? (
        <AiRegion id={region} label={regionLabel}>
          {children}
        </AiRegion>
      ) : (
        children
      ),
    [region, regionLabel]
  );

  return { active: binding.active, ref: binding.active ? binding.ref : undefined, props, wrap };
}
