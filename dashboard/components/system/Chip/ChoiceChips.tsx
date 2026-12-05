'use client';

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../Button/Button';
import { Island } from '../Layer/Layer';
import { cn } from '@/lib/utils/tailwindMerge';
import type { AiHint } from '@/lib/ai';
import type { Tone } from '../vocabulary';
import { Chip } from './Chip';
import type { ChipTone } from './Chip';

/*
  ChoiceChips: a few options as chips, one picked (or several with `multiple`). The canonical chip
  group: it replaces the products ChoiceChips (round answers whose picked chip takes a status tone),
  the Filters ChipOptions (outline chips, one or many) and any hand-built radio-chip row.

    variant="choice"   round answers, hairline when off, the tone's fill when picked (default)
    variant="outline"  white chips with a hairline, indigo border + tint when picked (filters)

  For a choice among two to five views of the same thing (a table, a cadence) use Tabs, not chips.
*/

export interface ChoiceChipOption {
  value: string;
  /** The chip's text. Defaults to `value`. */
  label?: ReactNode;
  icon?: ReactNode;
  /** A count after the label, in the tertiary ink. */
  count?: number;
  disabled?: boolean;
  /** The chip's accessible name where its text alone is not enough ("Looks right: Colour"). */
  'aria-label'?: string;
  /** This chip's tone when picked (overrides the group's `tone`). */
  tone?: Tone | ChipTone;
}

interface ChoiceChipsBase {
  /** Plain strings, or options with a label, icon, count, tone. */
  options: readonly (string | ChoiceChipOption)[];
  variant?: 'choice' | 'outline';
  /** `sm` (default) or `md`: larger chips (32px choice chips, 28px outline ones). */
  size?: 'sm' | 'md';
  /** The picked chip's tone (variant `choice`). Default `accent`. */
  tone?: Tone | ChipTone;
  disabled?: boolean;
  /** The group's accessible name (the row or card around it shows the visible one). */
  'aria-label': string;
  /** Assistant hint for each chip. Picking a chip is a `view` unless the pick saves. */
  ai?: AiHint;
  /**
   * `wrap` (default): chips wrap onto more lines. `island`: one row on an island, the height of a
   * header control (32px chips); wider than its room, it scrolls sideways with previous / next buttons.
   */
  layout?: 'wrap' | 'island';
  /** Layout-only classes. */
  className?: string;
}

export interface ChoiceChipsSingleProps extends ChoiceChipsBase {
  multiple?: false;
  value: string | null;
  onValueChange: (value: string | null) => void;
  /** Pressing the picked chip again clears the choice (`null`). */
  deselectable?: boolean;
}

export interface ChoiceChipsMultipleProps extends ChoiceChipsBase {
  multiple: true;
  value: readonly string[];
  onValueChange: (value: string[]) => void;
  deselectable?: never;
}

export type ChoiceChipsProps = ChoiceChipsSingleProps | ChoiceChipsMultipleProps;

function normalize(option: string | ChoiceChipOption): ChoiceChipOption {
  return typeof option === 'string' ? { value: option } : option;
}

export function ChoiceChips(props: ChoiceChipsProps) {
  const { options, variant = 'choice', tone = 'accent', disabled, ai, className, layout = 'wrap' } = props;
  const size = layout === 'island' ? 'md' : (props.size ?? 'sm');
  const picked = (v: string) => (props.multiple ? props.value.includes(v) : props.value === v);
  const press = (v: string) => {
    if (props.multiple) {
      const on = props.value.includes(v);
      props.onValueChange(on ? props.value.filter(x => x !== v) : [...props.value, v]);
    } else if (props.value === v) {
      if (props.deselectable) props.onValueChange(null);
      else props.onValueChange(v);
    } else props.onValueChange(v);
  };
  const group = (
    <div
      role={props.multiple ? 'group' : 'radiogroup'}
      aria-label={props['aria-label']}
      data-ds-component="ChoiceChips"
      className={cn('flex', layout === 'island' ? 'gap-1' : 'flex-wrap', layout !== 'island' && (variant === 'outline' ? 'min-w-0 gap-1.5' : 'gap-2'), layout !== 'island' && className)}
    >
      {options.map(normalize).map(option => {
        const on = picked(option.value);
        return (
          <Chip
            key={option.value}
            variant={variant}
            size={size}
            tone={option.tone ?? tone}
            selected={on}
            disabled={disabled || option.disabled}
            role={props.multiple ? undefined : 'radio'}
            aria-checked={props.multiple ? undefined : on}
            aria-pressed={props.multiple ? on : undefined}
            aria-label={option['aria-label']}
            ai={ai}
            onClick={() => press(option.value)}
            icon={option.icon}
          >
            {option.count != null ? (
              // The count reads as its own word after the label.
              <span className="inline-flex items-baseline gap-1.5">
                <span>{option.label ?? option.value}</span>
                <span className="tabular-nums text-text-tertiary">{option.count}</span>
              </span>
            ) : (option.label ?? option.value)}
          </Chip>
        );
      })}
    </div>
  );
  return layout === 'island' ? <ChipIsland className={className}>{group}</ChipIsland> : group;
}

const STEP = 0.8;

/** One row of chips on an island; scrolls sideways (buttons at the ends) when it is wider than its room. */
function ChipIsland({ className, children }: { className?: string; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const measure = useCallback(() => {
    const el = row.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEdges({ start: el.scrollLeft > 1, end: el.scrollLeft < max - 1 });
  }, []);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [measure]);
  const go = (dir: -1 | 1) => row.current?.scrollBy({ left: dir * row.current.clientWidth * STEP, behavior: 'smooth' });
  const arrow = (dir: -1 | 1) => (
    <Button intent="white" shape="pill" size="sm" iconSize={12} aria-label={dir < 0 ? 'Scroll back' : 'Scroll on'} title={dir < 0 ? 'Previous' : 'Next'}
      onClick={() => go(dir)} ai={false}
      icon={<svg viewBox="0 0 16 16" fill="none" aria-hidden><path d={dir < 0 ? 'M10 3.5 5.5 8 10 12.5' : 'M6 3.5 10.5 8 6 12.5'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>} />
  );
  return (
    <Island size="auto" pad="xs" gap="xs" className={cn('min-w-0 max-w-full self-start', className)} data-ds-component="ChipIsland">
      {edges.start && arrow(-1)}
      <div ref={row} onScroll={measure}
        // A mouse wheel turned up or down moves the row sideways too.
        onWheel={e => { const el = row.current; if (el && Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) el.scrollLeft += e.deltaY; }}
        className="flex min-w-0 snap-x overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*>*]:snap-start">
        {children}
      </div>
      {edges.end && arrow(1)}
    </Island>
  );
}
