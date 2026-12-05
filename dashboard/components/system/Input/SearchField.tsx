'use client';

import '../tokens/tokens.css';
import '../tokens/semantic.css';
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { InputHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { Presence, SPRING } from '../motion';
import { useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { aiAnchor, aiRef, useMergedRef, withAiFocus } from '@/components/ui/aiPrimitiveProps';
import { BottomBarContext } from '../responsive';
import { Island } from '../Layer/Layer';
import { useInIsland } from '../Layer/islandContext';
import { deprecated } from '../vocabulary';

/* ─────────────────────────────── SearchField ─────────────────────────────── */

export interface SearchFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'onChange' | 'value'> {
  value: string;
  onValueChange?: (value: string) => void;
  /** @deprecated Use `onValueChange` (it receives the text, not an event). */
  onChange?: (value: string) => void;
  /** Names what is searched; also the accessible name unless `aria-label` is given. */
  placeholder: string;
  /** The field's accessible name when the placeholder is not enough (a search never shows a label). */
  'aria-label'?: string;
  /** @deprecated Use `aria-label`: a search field's name is never shown. */
  label?: string;
  size?: 'sm' | 'md';
  /** Trailing content: a result count, a shortcut hint. */
  trailing?: ReactNode;
  /** The indigo border and focus ring while typing. Off by default: the search field stays plain. */
  focusRing?: boolean;
  ai?: AiHint;
  /** The input element (merged with the field's own and Assistant's). */
  ref?: Ref<HTMLInputElement>;
  /**
   * The minimized variant: a round search button that expands into the field when pressed (focused,
   * ready to type) and folds back into the button on a press anywhere outside it or on Escape. The
   * query is kept while folded, and the button shows a dot when one is active. Use this in app
   * toolbars; search fields in page content can stay open.
   */
  collapsible?: boolean;
  /** The open width of a collapsible field, px (default 280), or `fill` (all the room there is; the default inside a bottom bar). */
  expandedWidth?: number | 'fill';
  /** Starts open (collapsible only). */
  defaultExpanded?: boolean;
  /** Lets a narrow toolbar set aside secondary actions while the search is expanded. */
  onExpandedChange?: (expanded: boolean) => void;
  /** Keep the search open while a grouped control or its popup is used. */
  keepExpandedOnPointerDown?: (target: Node) => boolean;
}

const SearchGlyph = ({ size }: { size: 'sm' | 'md' }) => (
  <svg viewBox="0 0 20 20" fill="none" aria-hidden className={cn('shrink-0 text-[var(--sys-ink-subtle)]', size === 'md' ? 'size-5' : 'size-4')}>
    <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.6" />
    <path d="M13.2 13.2 16.5 16.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

/**
 * A pill input with a leading search icon and a clear button. Replaces layers SearchField and the
 * 52 hand-built search inputs. The placeholder scopes the search ("Search customers").
 * `collapsible` gives the minimized variant (a button that expands into the field).
 */
export function SearchField({ value, onValueChange: onValueChangeProp, onChange, placeholder, label: labelProp, size: sizeProp = 'md', trailing, ai, className, ref: outerRef, collapsible: collapsibleProp = false, expandedWidth = 280, defaultExpanded = false, onExpandedChange, keepExpandedOnPointerDown, focusRing = false, ...rest }: SearchFieldProps) {
  if (onChange !== undefined) deprecated('SearchField', 'onChange', 'onValueChange');
  if (labelProp !== undefined) deprecated('SearchField', 'label', 'aria-label');
  const onValueChange = onValueChangeProp ?? onChange ?? (() => {});
  const label = rest['aria-label'] ?? labelProp;
  const id = useId();
  const local = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreTrigger = useRef(false);
  // In a phone/tablet bottom bar the search is never minimized: it stands open across the bar's free
  // width (owner, 2026-12-01), the bar's other buttons after it.
  const bar = useContext(BottomBarContext);
  const collapsible = collapsibleProp && !bar;
  // The minimized search lives in app headers: 32px closed and open, like every header control,
  // on its own island unless it already sits in one.
  const size = collapsible ? 'sm' : sizeProp;
  const inIsland = useInIsland();
  const reduced = useReducedMotion() ?? false;
  const [expanded, setExpanded] = useState(!collapsible || defaultExpanded);
  const open = !collapsible || expanded;
  const aiBinding = useAiPrimitive<HTMLInputElement>({ primitive: 'input', type: 'search', label: label ?? placeholder, placeholder, filled: value !== '' }, ai);
  const inner = useMergedRef(local, aiRef(aiBinding));
  const ref = useMergedRef(inner, outerRef);
  const box = size === 'md' ? 40 : 32;
  const fill = collapsible && expandedWidth === 'fill';
  const changed = useRef(onExpandedChange);
  changed.current = onExpandedChange;

  // Folds back on a press anywhere outside it.
  useEffect(() => {
    if (!collapsible || !expanded) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target;
      if (target instanceof Node && !root.current?.contains(target) && !keepExpandedOnPointerDown?.(target)) {
        setExpanded(false);
        onExpandedChange?.(false);
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [collapsible, expanded, onExpandedChange, keepExpandedOnPointerDown]);

  useLayoutEffect(() => {
    if (!open && restoreTrigger.current) {
      restoreTrigger.current = false;
      trigger.current?.focus({ preventScroll: true });
    }
  }, [open]);

  const expand = () => {
    setExpanded(true);
    onExpandedChange?.(true);
    requestAnimationFrame(() => local.current?.focus({ preventScroll: true }));
  };

  const field = (
    <motion.div
      ref={root}
      data-ds-component="SearchField"
      data-collapsed={collapsible ? !open : undefined}
      className={cn(
        'group/search relative flex items-center overflow-hidden rounded-full border bg-[var(--sys-surface)] transition-[border-color,box-shadow] duration-150',
        collapsible ? 'shrink-0' : 'w-full',
        open ? 'gap-2 pl-3 pr-1.5' : 'justify-center gap-0 px-0',
        size === 'md' ? 'h-10' : 'h-8',
        'border-[color:var(--sys-border-control)] [&:hover:not(:focus-within)]:border-[color:var(--sys-border)] [&:hover:not(:focus-within)]:[box-shadow:var(--sys-shadow-card)]',
        focusRing && 'focus-within:border-[color:var(--ds-stroke-indigo-solid-primary)] focus-within:[box-shadow:var(--ds-shadow-focus-primary)]',
        className
      )}
      initial={false}
      animate={collapsible ? { width: open ? (fill ? '100%' : expandedWidth) : box } : undefined}
      transition={reduced ? { duration: 0 } : SPRING.smooth}
    >
      <label htmlFor={id} className="sr-only">
        {label ?? placeholder}
      </label>
      <SearchGlyph size={size} />
      <input
        id={id}
        type="search"
        ref={ref}
        value={value}
        onChange={e => onValueChange(e.target.value)}
        placeholder={placeholder}
        tabIndex={open ? rest.tabIndex : -1}
        aria-hidden={open ? undefined : true}
        {...rest}
        {...aiAnchor(aiBinding.props)}
        onFocus={withAiFocus(rest.onFocus, aiBinding.props)}
        onKeyDown={e => {
          rest.onKeyDown?.(e);
          if (collapsible && e.key === 'Escape' && !e.defaultPrevented) {
            e.preventDefault();
            e.stopPropagation();
            restoreTrigger.current = true;
            setExpanded(false);
            onExpandedChange?.(false);
          }
        }}
        className={cn(
          'ds-text-p-sm h-full min-w-0 flex-1 bg-transparent text-[var(--sys-ink)] outline-none transition-opacity duration-150 placeholder:text-[var(--sys-ink-subtle)] [&::-webkit-search-cancel-button]:hidden',
          !open && 'pointer-events-none w-0 flex-none opacity-0'
        )}
      />
      {open && trailing && <span className="ds-text-p-xs shrink-0 text-[var(--sys-ink-subtle)]">{trailing}</span>}
      <Presence show={open && !!value} preset="grow" className="flex shrink-0">
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onValueChange('');
            local.current?.focus();
          }}
          className={cn('flex shrink-0 items-center justify-center rounded-full text-[var(--sys-ink-subtle)] hover:bg-[var(--ds-bg-states-gray-accent-default)] hover:text-[var(--sys-ink)]', size === 'md' ? 'size-7' : 'size-6')}
        >
          <svg viewBox="0 0 12 12" fill="none" aria-hidden className="size-3">
            <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </Presence>
      {/* Folded: the whole pill is the button that opens it; a dot says a query is still applied. */}
      {!open && (
        <button
          type="button"
          ref={trigger}
          aria-controls={id}
          disabled={rest.disabled}
          aria-label={value ? `${label ?? placeholder} (filtered: ${value})` : label ?? placeholder}
          aria-expanded={false}
          onClick={expand}
          className="absolute inset-0 rounded-full outline-none focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]"
        />
      )}
      <Presence show={!open && !!value} preset="grow" className="pointer-events-none absolute right-1.5 top-1.5">
        <span className="block size-2 rounded-full border border-[var(--sys-surface)] bg-[var(--sys-accent)]" />
      </Presence>
    </motion.div>
  );
  // A header's minimized search, and the search in a phone/tablet bottom bar, stand on their own island
  // (like every other control there) unless they already sit in one.
  return (collapsible || bar) && !inIsland ? <Island size="auto" pad="xs">{field}</Island> : field;
}

/* ─────────────────────────────── Slider ─────────────────────────────── */

export interface SliderProps {
  /** The visible name above the track. A hidden name is `aria-label` (the row around it says it). */
  label?: string;
  'aria-label'?: string;
  value: number;
  onValueChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** What each end means ("Precise", "Creative"). */
  minLabel?: string;
  maxLabel?: string;
  format?: (v: number) => string;
  disabled?: boolean;
  /** @deprecated Pass the name as `aria-label` instead of `label`; the value still shows. */
  hideLabel?: boolean;
  /** `md` (default) or `sm`: a thinner track and a smaller handle (a slider inside a picker). */
  size?: 'md' | 'sm';
  ai?: AiHint;
}

/** Sets a value within a range when the position matters more than the exact number. */
export function Slider({ label: labelProp, 'aria-label': ariaLabel, value, onValueChange, min = 0, max = 100, step = 1, minLabel, maxLabel, format = v => String(v), disabled, hideLabel: hideLabelProp, size = 'md', ai }: SliderProps) {
  if (hideLabelProp !== undefined) deprecated('Slider', 'hideLabel', 'aria-label');
  const label = labelProp ?? ariaLabel ?? '';
  const hideLabel = hideLabelProp ?? labelProp === undefined;
  const id = useId();
  const aiBinding = useAiPrimitive<HTMLInputElement>({ primitive: 'input', type: 'slider', label, disabled, filled: true }, ai);
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div data-ds-component="Slider" data-size={size} className={cn('flex w-full flex-col', size === 'sm' ? 'gap-1' : 'gap-2', disabled && 'opacity-50')}>
      <div className={cn('flex items-baseline', size === 'sm' ? 'ds-text-p-xs' : 'ds-text-p-sm', hideLabel ? 'justify-end' : 'justify-between')}>
        <label htmlFor={id} className={cn('font-medium text-[var(--sys-ink)]', hideLabel && 'sr-only')}>
          {label}
        </label>
        <span className="font-semibold tabular-nums text-[var(--sys-accent-text)]">{format(value)}</span>
      </div>
      <input
        id={id}
        type="range"
        ref={aiRef(aiBinding)}
        {...aiAnchor(aiBinding.props)}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={e => onValueChange(Number(e.target.value))}
        className={cn(
          'w-full cursor-pointer appearance-none bg-transparent outline-none disabled:cursor-not-allowed',
          // The handle: the accent itself with a white ring and a shadow, so it stands out on any track or surface.
          size === 'sm'
            ? 'h-4 [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-thumb]:-mt-[6px] [&::-webkit-slider-thumb]:size-4'
            : 'h-5 [&::-webkit-slider-runnable-track]:h-1.5 [&::-webkit-slider-thumb]:-mt-[7px] [&::-webkit-slider-thumb]:size-5',
          '[&::-webkit-slider-runnable-track]:rounded-full',
          '[&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[color:var(--generic-white)] [&::-webkit-slider-thumb]:bg-[var(--sys-accent)] [&::-webkit-slider-thumb]:[box-shadow:var(--sys-shadow-control)]',
          'focus-visible:[&::-webkit-slider-thumb]:[box-shadow:var(--ds-shadow-focus-primary)]',
          '[&::-moz-range-track]:h-1.5 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-[var(--ds-bg-surface-gray-fill-tertiary)] [&::-moz-range-progress]:h-1.5 [&::-moz-range-progress]:rounded-full [&::-moz-range-progress]:bg-[var(--sys-accent)]',
          '[&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-[color:var(--generic-white)] [&::-moz-range-thumb]:bg-[var(--sys-accent)] [&::-moz-range-thumb]:[box-shadow:var(--sys-shadow-control)]'
        )}
        style={{ ['--fill' as string]: `${pct}%` } as React.CSSProperties}
      />
      <style>{`[data-ds-component="Slider"] input[type=range]::-webkit-slider-runnable-track{background:linear-gradient(to right,var(--sys-accent) var(--fill),var(--ds-bg-surface-gray-fill-tertiary) var(--fill))}`}</style>
      {(minLabel || maxLabel) && (
        <div className="ds-text-p-xs flex justify-between text-[var(--sys-ink-subtle)]">
          <span>{minLabel}</span>
          <span>{maxLabel}</span>
        </div>
      )}
    </div>
  );
}
