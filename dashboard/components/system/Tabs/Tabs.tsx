'use client';

import '../tokens/tokens.css';
import './Tabs.css';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, Ref } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { SPRING } from '../motion';
import { cn } from '@/lib/utils/tailwindMerge';
import {
  booleanValue,
  intent,
  intentResultValue,
  intentSegment,
  readStringArg,
  regionQualifier,
  slugify,
  tabsIntentSpecs,
  useAiApp,
  useAiAppId,
  useAiComponent,
  useAiPrimitive,
  useAiRegion,
} from '@/lib/ai';
import type { DefaultIntentOverrides, IntentResult, TabsVerb } from '@/lib/ai';
import { aiAnchor, aiRef, useMergedRef, withAiFocus } from '@/components/ui/aiPrimitiveProps';
import { useOverflowsX } from '../responsive';
import type { Minimize } from '../Button/Button';

/**
 * design system Tabs (Figma: design system > Tabs > Horizontal tabs + Option): a grey track holding options,
 * the selected one raised on a white chip that slides between them. `shape="square" | "pill"`,
 * `size="sm"` (32px options) or `"md"` (36px). `fullWidth` stretches the options to share the width
 * (Figma "Amount=2"); otherwise each option hugs its label.
 *
 * Assistant: every option is a tab she can select; a labelled control (`ai.label` or `aria-label`) also
 * declares `<app>[.<region>].show {view}`, exactly as the previous TabsControl did.
 * `data-preview="hover"` on an item pins its hover look for the preview page.
 *
 * `variant="segmented"`: the house segmented control (the connectors-modal Tables / Jobs / Settings
 * track, agents-3d SegmentedTabs): a full-width translucent track with a hairline, equal segments,
 * and a white indicator that moves between them as one object. For a choice among a few views of
 * the same thing inside a panel or dialog body.
 */
export interface TabItem {
  value: string;
  label?: ReactNode;
  icon?: ReactNode;
  /** A count after the label, in the tertiary ink. */
  count?: number;
  /** Shown after the label in its own colour (a bonus, a badge). */
  trailing?: ReactNode;
  disabled?: boolean;
  /** Why a disabled tab is disabled; shown as its title. */
  disabledReason?: string;
  /** Name for Assistant and screen readers when the label is not plain text or the tab is icon-only. */
  ariaLabel?: string;
  /** Preview page only: pin the hover look. */
  'data-preview'?: 'hover';
}

export interface TabsProps {
  items: TabItem[];
  value: string;
  onValueChange: (value: string) => void;
  /** `tabs` (default): the Figma track. `segmented`: the full-width segmented control. */
  variant?: 'tabs' | 'segmented';
  /**
   * Option height (`tabs` only): xs 28, sm 32, md 36. Segmented options are 36. `xs` is the header size:
   * its 32px track lines up with every other control in an app header (ViewIsland uses it).
   */
  size?: 'xs' | 'sm' | 'md';
  /** Sets the track, buttons and moving indicator together. Inside an Island, all three use pill. */
  shape?: 'square' | 'pill';
  fullWidth?: boolean;
  /** `floating`: a mostly opaque track for tabs over content (a canvas, a photo, a column's floating head). */
  track?: 'default' | 'floating';
  /** Tabs with an icon show only the icon: `phone` below 768px, `always`, `never` (default). */
  minimize?: Minimize;
  /** Names the control for Assistant and screen readers. */
  'aria-label'?: string;
  ai?: false | { id?: string; label?: string; intents?: DefaultIntentOverrides<TabsVerb> };
  className?: string;
  ref?: Ref<HTMLDivElement>;
}

export function Tabs(props: TabsProps) {
  return props.variant === 'segmented' ? <SegmentedTabs {...props} /> : <TrackTabs {...props} />;
}

function TrackTabs({ items, value, onValueChange, size = 'md', shape = 'square', fullWidth = false, minimize = 'never', track = 'default', ai, className, ref, variant: _variant, ...rest }: TabsProps) {
  const inner = useRef<HTMLDivElement>(null);
  const aiBinding = useTabsShowIntent(ai, rest['aria-label'], items, value, onValueChange);
  const [overflowRef, overflows] = useOverflowsX<HTMLDivElement>();
  const listRef = useMergedRef(useMergedRef(useMergedRef(ref, inner), aiRef(aiBinding)), overflowRef);
  const [chip, setChip] = useState<{ left: number; width: number } | null>(null);
  const [animate, setAnimate] = useState(false);

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const measure = () => {
      const active = el.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      setChip(active ? { left: active.offsetLeft, width: active.offsetWidth } : null);
      // Too narrow for every tab: keep the selected one in view inside the track.
      if (active && el.scrollWidth > el.clientWidth) {
        const start = active.offsetLeft - 4;
        const end = active.offsetLeft + active.offsetWidth + 4;
        if (start < el.scrollLeft) el.scrollLeft = start;
        else if (end > el.scrollLeft + el.clientWidth) el.scrollLeft = end - el.clientWidth;
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value, items.length, size, fullWidth]);
  useEffect(() => {
    if (chip && !animate) requestAnimationFrame(() => setAnimate(true));
  }, [chip, animate]);

  const tabStop = items.find(item => item.value === value && !item.disabled) ?? items.find(item => !item.disabled);

  return (
    <div
      ref={listRef}
      {...aiBinding.anchorProps}
      role="tablist"
      aria-label={rest['aria-label']}
      data-ds-component="Tabs"
      data-tabs-shape={shape}
      onKeyDown={event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > [role="tab"]:not(:disabled)'));
        const current = buttons.indexOf(event.target as HTMLButtonElement);
        if (current < 0) return;
        event.preventDefault();
        const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
        const offset = (event.key === 'ArrowRight') !== rtl ? 1 : -1;
        const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + offset + buttons.length) % buttons.length;
        buttons[index].focus();
        buttons[index].click();
      }}
      className={cn(
        'relative inline-flex max-w-full items-center p-0.5',
        // Floating over content (a canvas, a photo): mostly the surface, so it reads, never fully solid.
        track === 'floating' ? 'bg-[color-mix(in_srgb,var(--ds-bg-surface-default-1)_85%,transparent)]' : 'bg-[var(--ds-bg-surface-gray-fill-tertiary)]',
        // Only when the tabs don't fit: scroll sideways (no bar), so focus rings aren't clipped otherwise.
        overflows && 'overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        fullWidth && 'flex w-full',
        className
      )}
    >
      {chip && (
        <span
          aria-hidden
          data-tabs-indicator
          className={cn(
            'absolute bottom-0.5 top-0.5 border border-[color:var(--ds-stroke-default-accent-tertiary)] bg-[var(--ds-bg-misc-tabs-option-active)] [box-shadow:var(--sys-shadow-card)]',
            animate && 'motion-safe:transition-[left,width] motion-safe:duration-300 ease-out'
          )}
          style={{ left: chip.left, width: chip.width }}
        />
      )}
      {items.map((item, index) => (
        <TabButton
          key={item.value}
          item={item}
          index={index}
          tabbable={item === tabStop}
          selected={item.value === value}
          size={size}
          fullWidth={fullWidth}
          minimize={minimize}
          onSelect={() => onValueChange(item.value)}
        />
      ))}
    </div>
  );
}

function TabButton({
  item,
  index,
  tabbable,
  selected,
  size,
  fullWidth,
  minimize,
  onSelect,
}: {
  item: TabItem;
  index: number;
  tabbable: boolean;
  selected: boolean;
  size: 'xs' | 'sm' | 'md';
  fullWidth: boolean;
  minimize: Minimize;
  onSelect: () => void;
}) {
  const labelText = typeof item.label === 'string' ? item.label : undefined;
  const aiBinding = useAiPrimitive<HTMLButtonElement>({
    primitive: 'choice',
    type: 'tab',
    ariaLabel: item.ariaLabel,
    label: labelText,
    selected,
    disabled: item.disabled,
  });
  const iconOnly = item.label === undefined;
  const minimizable = minimize !== 'never' && !iconOnly && item.icon !== undefined;
  return (
    <button
      ref={aiRef(aiBinding)}
      {...aiAnchor(aiBinding.props)}
      onFocus={withAiFocus(undefined, aiBinding.props)}
      type="button"
      role="tab"
      tabIndex={tabbable ? 0 : -1}
      aria-selected={selected}
      aria-label={item.ariaLabel}
      data-key={`tab-${index}`}
      data-minimize={minimizable ? minimize : undefined}
      title={item.disabled && item.disabledReason ? item.disabledReason : minimizable && labelText ? labelText : undefined}
      data-preview={item['data-preview']}
      disabled={item.disabled}
      onClick={item.disabled ? undefined : onSelect}
      className={cn(
        'relative z-[1] inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap outline-none transition-colors duration-150',
        size === 'xs' ? 'h-7 py-1 [&_svg]:size-4' : size === 'sm' ? 'h-8 py-1.5 [&_svg]:size-5' : 'h-9 py-2 [&_svg]:size-5',
        iconOnly ? (size === 'xs' ? 'w-7' : size === 'sm' ? 'w-8' : 'w-9') : size === 'xs' ? 'px-3' : 'px-4',
        fullWidth && 'flex-1',
        selected
          ? 'ds-text-p-sm font-semibold text-[var(--ds-text-default-primary)]'
          : 'ds-text-p-sm font-medium text-[var(--ds-text-default-secondary)] hover:text-[var(--ds-text-default-primary)] data-[preview=hover]:text-[var(--ds-text-default-primary)]',
        'focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]',
        item.disabled && 'cursor-not-allowed text-[var(--ds-text-default-quaternary)] hover:text-[var(--ds-text-default-quaternary)]'
      )}
    >
      {item.icon && <span className="flex shrink-0">{item.icon}</span>}
      {item.label !== undefined && <span data-ds-label="">{item.label}</span>}
      {item.count != null && <span className="tabular-nums text-[var(--ds-text-default-tertiary)]">{item.count}</span>}
      {item.trailing && <span className="shrink-0 tabular-nums">{item.trailing}</span>}
    </button>
  );
}

/* ─────────────────────────────── segmented ─────────────────────────────── */


/** The next enabled index walking `step` from `from`, wrapping once; null when there is none. */
function nextEnabled(disabled: readonly boolean[], from: number, step: 1 | -1): number | null {
  const length = disabled.length;
  for (let offset = 1; offset <= length; offset++) {
    const index = (((from + step * offset) % length) + length) % length;
    if (index !== from && !disabled[index]) return index;
  }
  return null;
}

function edgeEnabled(disabled: readonly boolean[], edge: 'first' | 'last'): number | null {
  const order = disabled.map((_, i) => i);
  if (edge === 'last') order.reverse();
  return order.find(i => !disabled[i]) ?? null;
}

function SegmentedTabs({ items, value, onValueChange, shape = 'square', track = 'default', ai, className, ref, ...rest }: TabsProps) {
  const indicator = `${useId()}-segmented-indicator`;
  const reduced = useReducedMotion();
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const aiBinding = useTabsShowIntent(ai, rest['aria-label'], items, value, onValueChange);
  const listRef = useMergedRef(ref, aiRef(aiBinding));
  const activeIndex = Math.max(
    0,
    items.findIndex(item => item.value === value)
  );
  const disabled = items.map(item => !!item.disabled);
  const select = (index: number | null) => {
    const item = index == null ? undefined : items[index];
    if (!item) return;
    onValueChange(item.value);
    buttons.current.get(item.value)?.focus();
  };
  return (
    <div
      ref={listRef}
      {...aiBinding.anchorProps}
      role="tablist"
      aria-label={rest['aria-label']}
      data-ds-component="Tabs"
      data-tabs-variant="segmented"
      data-tabs-shape={shape}
      onKeyDown={event => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') select(nextEnabled(disabled, activeIndex, 1));
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') select(nextEnabled(disabled, activeIndex, -1));
        else if (event.key === 'Home') select(edgeEnabled(disabled, 'first'));
        else if (event.key === 'End') select(edgeEnabled(disabled, 'last'));
        else return;
        event.preventDefault();
      }}
      className={cn(
        'relative flex w-full select-none border border-stroke-secondary p-1',
        'bg-bg-opacity-base-tertiary',
        // Floating over content (a column's floating head): the same fill laid twice, about 87% opaque in
        // both themes, so it reads over what scrolls under it, never fully solid.
        track === 'floating' && '[background-image:linear-gradient(var(--bg-opacity-base-tertiary),var(--bg-opacity-base-tertiary))]',
        className
      )}
    >
      {items.map((item, index) => (
        <SegmentButton
          key={item.value}
          item={item}
          index={index}
          selected={item.value === value}
          framed={index === activeIndex}
          pill={shape === 'pill'}
          indicator={indicator}
          reduced={!!reduced}
          register={element => {
            if (element) buttons.current.set(item.value, element);
            else buttons.current.delete(item.value);
          }}
          onSelect={() => onValueChange(item.value)}
        />
      ))}
    </div>
  );
}

function SegmentButton({
  item,
  index,
  selected,
  framed,
  pill,
  indicator,
  reduced,
  register,
  onSelect,
}: {
  item: TabItem;
  index: number;
  selected: boolean;
  /** The indicator follows the active index, so a value outside the strip still frames the first. */
  framed: boolean;
  /** A pill control: the moving segment is a pill (half its 36px height) too. */
  pill: boolean;
  indicator: string;
  reduced: boolean;
  register: (element: HTMLButtonElement | null) => void;
  onSelect: () => void;
}) {
  const aiBinding = useAiPrimitive<HTMLButtonElement>({
    primitive: 'choice',
    type: 'tab',
    ariaLabel: item.ariaLabel,
    label: typeof item.label === 'string' ? item.label : undefined,
    selected,
    disabled: item.disabled,
  });
  const buttonRef = useMergedRef<HTMLButtonElement>(register, aiRef(aiBinding));
  return (
    <button
      ref={buttonRef}
      {...aiAnchor(aiBinding.props)}
      onFocus={withAiFocus(undefined, aiBinding.props)}
      type="button"
      role="tab"
      aria-selected={selected}
      aria-label={item.ariaLabel}
      data-key={`tab-${index}`}
      disabled={item.disabled}
      tabIndex={selected ? 0 : -1}
      title={item.disabled ? item.disabledReason : undefined}
      onClick={onSelect}
      className={cn(
        'relative z-10 flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 text-[13px] font-medium transition-colors duration-200',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-shades-base',
        item.disabled ? 'cursor-not-allowed text-text-tertiary opacity-50' : selected ? 'text-text-primary' : 'text-text-tertiary hover:text-text-secondary'
      )}
    >
      {framed && (
        <motion.span
          layoutId={indicator}
          aria-hidden
          // borderRadius in style so the shared-element move interpolates it undistorted.
          style={{ borderRadius: pill ? 18 : 10 }}
          className="absolute inset-0 -z-10 border border-stroke-tertiary bg-bg-solid-primary drop-[box-shadow:var(--sys-shadow-raised)]"
          transition={reduced ? { duration: 0 } : SPRING.indicator}
        />
      )}
      {item.icon}
      <span className="truncate">{item.label}</span>
      {item.count != null && <span className="tabular-nums text-text-tertiary">{item.count}</span>}
      {item.trailing && <span className="shrink-0 tabular-nums">{item.trailing}</span>}
    </button>
  );
}

/** The `show {view}` default intent of a labelled tab bar (same contract as ui-v2 TabsControl). */
function useTabsShowIntent(
  ai: TabsProps['ai'],
  ariaLabel: string | undefined,
  items: TabItem[],
  value: string,
  onValueChange: (value: string) => void
) {
  const region = useAiRegion();
  const app = useAiAppId();
  const declaredNames = useAiApp()?.declaredNames;
  const reactId = useId();
  const label = (ai ? ai.label : undefined) ?? ariaLabel;

  const views = (() => {
    if (ai === false || !region || region.sensitive || !label) return null;
    const list: { slug: string; enabled: boolean; selected: boolean; value: string }[] = [];
    for (const it of items) {
      const text = it.ariaLabel ?? (typeof it.label === 'string' ? it.label : undefined);
      const slug = text ? intentSegment(text) : null;
      if (!slug || list.some(v => v.slug === slug)) return null;
      list.push({ slug, enabled: !it.disabled, selected: it.value === value, value: it.value });
    }
    return list;
  })();
  const enabledSlugs = views ? views.filter(v => v.enabled).map(v => v.slug) : [];
  const specs = (
    views && label ? tabsIntentSpecs(app, regionQualifier(app, region?.path), label, enabledSlugs, ai ? ai.intents : undefined) : []
  ).filter(s => !declaredNames?.has(s.name));
  const selected = views?.find(v => v.selected)?.slug ?? null;

  const [report, setReport] = useState<IntentResult | null>(null);
  const [pending, setPending] = useState<{ name: string; view: string } | null>(null);
  const viewsRef = useRef(views);
  viewsRef.current = views;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const changeRef = useRef(onValueChange);
  changeRef.current = onValueChange;

  const onInvoke = useCallback((name: string, args: Record<string, unknown> | undefined) => {
    const raw = readStringArg(args, 'view')?.trim() ?? '';
    const view = raw.toLowerCase();
    const target = viewsRef.current?.find(v => v.slug === view && v.enabled);
    if (!target) {
      const known = (viewsRef.current ?? []).filter(v => v.enabled).map(v => v.slug);
      setPending(null);
      setReport({ intent: name, for: { view: raw }, status: 'not_found', error: `Views: ${known.join(', ')}` });
      return;
    }
    if (selectedRef.current === view) {
      setPending(null);
      setReport({ intent: name, for: { view }, status: 'done', view });
      return;
    }
    setReport({ intent: name, for: { view }, status: 'running' });
    setPending({ name, view });
    changeRef.current(target.value);
  }, []);

  useEffect(() => {
    if (!pending || selected !== pending.view) return;
    setPending(null);
    setReport({ intent: pending.name, for: { view: pending.view }, status: 'done', view: pending.view });
  }, [pending, selected]);

  const componentSpec =
    specs.length > 0 && region && label
      ? {
          id: (ai ? ai.id : undefined) ?? `${region.path}:${slugify(label)}-tabs:${reactId}`,
          type: 'tabs',
          role: 'container' as const,
          label,
          ...(region.path ? { region: region.path } : {}),
          state: { ...(pending ? { busy: booleanValue(true) } : {}), ...(report ? intentResultValue(report) : {}) },
          affordances: specs.map(s => intent(s)),
        }
      : null;
  return useAiComponent<HTMLDivElement>(componentSpec, onInvoke);
}
