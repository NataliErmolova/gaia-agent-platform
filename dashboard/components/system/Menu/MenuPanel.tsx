'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { arrayValue, useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { aiAnchor, aiRef, selectAffordance, selectHandler } from '@/components/ui/aiPrimitiveProps';
import { useAppBackground } from '@/lib/hooks/useAppBackground';
import { cn } from '@/lib/utils/tailwindMerge';
import { Checkbox } from '../Choice/Choice';
import { Presence } from '../motion';

/*
  MenuPanel: a list of actions drawn in place, under the control that opened it (ui DropDown, 16
  files: a header's "More" menu, a row's actions). The same panel and rows as every system menu.
  Give it `open` and it pops in and out by itself (a parent that mounts it with {open && …} can't
  let it animate its close). Assistant sees it as a "select" over its labels, as before.
*/

export interface MenuPanelItem {
  value: string;
  label: string;
  icon?: ReactNode;
  /** Red, for destructive actions. */
  danger?: boolean;
  /** A chevron at the end: the item opens more choices. */
  more?: boolean;
  disabled?: boolean;
}

export interface MenuPanelProps {
  items: MenuPanelItem[];
  /** Each item carries a checkbox; onSelect gets its new state. */
  checkable?: boolean;
  onSelect?: (value: string, checked: boolean) => void;
  /** Shows it (pop in) or hides it (pop out). Left out: always shown. */
  open?: boolean;
  /** The side it opens from (where the trigger is). */
  side?: 'top' | 'bottom';
  width?: number | string;
  className?: string;
  /** How Assistant names the menu (it has no visible name): `{ label: 'Customer actions' }`. */
  ai?: AiHint;
}

export function MenuPanel({ items, checkable = false, onSelect, open = true, side = 'bottom', width = 280, className, ai }: MenuPanelProps) {
  const { hasBackground } = useAppBackground();
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const pick = (value: string) => {
    const next = { ...checked, [value]: !checked[value] };
    setChecked(next);
    onSelect?.(value, next[value]);
  };
  const labels = items.map(i => i.label);
  const binding = useAiPrimitive<HTMLDivElement>(
    {
      primitive: 'select',
      type: 'menu',
      value: null,
      options: labels,
      ...(checkable ? { state: { checked: arrayValue(items.filter(i => checked[i.value]).map(i => i.label), labels) } } : {}),
      affordances: [selectAffordance(labels, ai)],
      onInvoke: selectHandler(items, i => i, i => pick(i.value)),
    },
    open ? ai : false
  );
  return (
    <Presence show={open} preset="pop" side={side} className="relative z-[1]">
      <div
        ref={aiRef(binding)}
        {...aiAnchor(binding.props)}
        role="menu"
        data-ds-component="MenuPanel"
        className={cn(
          'flex flex-col gap-0.5 overflow-hidden rounded-[var(--ds-radius-6xl)] border border-[color:var(--sys-border)] p-1.5 [box-shadow:var(--ds-shadow-drop-lg)]',
          hasBackground ? 'bg-[rgba(var(--bg-solid-primary-rgb),0.92)] backdrop-blur-xl' : 'bg-[var(--sys-surface)]',
          className
        )}
        style={{ width }}
      >
        {items.map(item => (
          <button
            key={item.value}
            type="button"
            role={checkable ? 'menuitemcheckbox' : 'menuitem'}
            aria-checked={checkable ? !!checked[item.value] : undefined}
            disabled={item.disabled}
            onClick={e => {
              e.stopPropagation();
              pick(item.value);
            }}
            className={cn(
              'flex min-h-10 w-full items-center gap-3 rounded-[var(--ds-radius-lg)] px-3 py-2 text-left outline-none transition-colors duration-100 [&_svg]:size-4',
              'hover:bg-[var(--ds-bg-states-gray-accent-default)] focus-visible:bg-[var(--ds-bg-states-gray-accent-hover)]',
              item.danger ? 'text-[var(--ds-text-error-tertiary)]' : 'text-[var(--sys-ink)]',
              item.disabled && 'cursor-not-allowed opacity-50 hover:bg-transparent'
            )}
          >
            {checkable && <Checkbox size="sm" checked={!!checked[item.value]} readOnly tabIndex={-1} ai={false} className="pointer-events-none" />}
            {item.icon && <span className={cn('flex shrink-0', !item.danger && 'text-[var(--sys-ink-muted)]')}>{item.icon}</span>}
            <span className="ds-text-p-sm min-w-0 flex-1 truncate font-medium">{item.label}</span>
            {item.more && (
              <svg viewBox="0 0 20 20" fill="none" aria-hidden className="!size-3.5 shrink-0 text-[var(--sys-ink-subtle)]">
                <path d="M8 5l5 5-5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </button>
        ))}
      </div>
    </Presence>
  );
}
