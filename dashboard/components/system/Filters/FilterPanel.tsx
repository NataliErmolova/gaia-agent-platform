'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { Button } from '../Button/Button';
import { Chip } from '../Chip/Chip';
import { ChoiceChips } from '../Chip/ChoiceChips';
import { deprecated } from '../vocabulary';
import { Panel } from '../Panel/Panel';

/*
  FilterPanel: what the FilterIsland's Filters button opens. Main has three FiltersModals of
  1000–1600 lines each that differ only in their sections; here the sections are data-light
  building blocks and the panel is a Panel (at the button on desktop and tablet, a bottom sheet on
  phones), with Reset and "Show N results" on its footer.

    FilterSection   a titled group (Status, Channel, Assignee, Date)
    ChipOptions     options as chips, one or many (deprecated: ChoiceChips variant="outline")
    AppliedFilters  the tray of what's applied, each removable, Clear all
*/

export interface FilterPanelProps {
  open: boolean;
  onClose: () => void;
  /** The Filters button: the panel opens there on desktop and tablet. */
  anchor?: () => HTMLElement | null;
  /** Applied filters: the Reset button shows from 1. */
  count: number;
  onReset: () => void;
  /** Filters apply as they change; the primary closes with the result count when known. */
  resultCount?: number;
  title?: string;
  children: ReactNode;
  container?: HTMLElement | null;
  layout?: 'auto' | 'desktop' | 'tablet' | 'phone';
}

export function FilterPanel({ open, onClose, anchor, count, onReset, resultCount, title = 'Filters', children, container, layout }: FilterPanelProps) {
  return (
    <Panel
      open={open}
      onClose={onClose}
      title={title}
      subtitle={count ? `${count} applied` : undefined}
      form={anchor ? 'anchored' : 'dialog'}
      anchor={anchor}
      size="sm"
      container={container}
      layout={layout}
      footer={
        <>
          {count > 0 && (
            <Button intent="white" shape="pill" size="sm" ai={{ label: 'Reset filters', effect: 'view' }} onClick={onReset}>
              Reset
            </Button>
          )}
          <Button shape="pill" size="sm" ai={{ label: 'Show results', effect: 'view' }} onClick={onClose}>
            {resultCount == null ? 'Done' : `Show ${resultCount} ${resultCount === 1 ? 'result' : 'results'}`}
          </Button>
        </>
      }
    >
      {children}
    </Panel>
  );
}

/** A titled group of options inside the panel, on the white card. */
export function FilterSection({ title, action, children }: { title: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section data-ds-component="FilterSection" className="flex min-w-0 flex-col gap-3 rounded-4xl relative ds-ring bg-bg-solid-primary p-4 [box-shadow:var(--sys-shadow-raised)] dark:shadow-none">
      <div className="flex items-center gap-2">
        <h4 className="ds-text-p-sm flex-1 font-semibold text-text-primary">{title}</h4>
        {action}
      </div>
      {children}
    </section>
  );
}

export interface ChipOption {
  value: string;
  label: string;
  icon?: ReactNode;
  count?: number;
}

/**
 * @deprecated Use `ChoiceChips variant="outline"` (`multiple` for many; one at a time with
 * `deselectable`). Kept as a thin wrapper: same chips, same row.
 */
export function ChipOptions({
  options,
  value,
  onValueChange,
  onChange,
  multiple = true,
  label,
  'aria-label': ariaLabel,
}: {
  options: ChipOption[];
  value: string[];
  onValueChange?: (next: string[]) => void;
  /** @deprecated Use `onValueChange`. */
  onChange?: (next: string[]) => void;
  multiple?: boolean;
  'aria-label'?: string;
  /** @deprecated Use `aria-label` (the group's name is not shown). */
  label?: string;
}) {
  if (onChange !== undefined) deprecated('ChipOptions', 'onChange', 'onValueChange');
  const change = onValueChange ?? onChange ?? (() => {});
  const name = ariaLabel ?? label ?? '';
  if (multiple) return <ChoiceChips multiple variant="outline" aria-label={name} options={options} value={value} onValueChange={change} />;
  return <ChoiceChips variant="outline" deselectable aria-label={name} options={options} value={value[0] ?? null} onValueChange={next => change(next === null ? [] : [next])} />;
}

export interface AppliedFilter {
  key: string;
  /** "Status: Open". */
  label: ReactNode;
  onRemove: () => void;
}

/** What's applied, as removable chips, with Clear all. Sits on the DataView's summary line. */
export function AppliedFilters({ filters, onClearAll, className }: { filters: AppliedFilter[]; onClearAll: () => void; className?: string }) {
  if (!filters.length) return null;
  return (
    <div data-ds-component="AppliedFilters" className={cn('flex min-w-0 flex-wrap items-center gap-1.5', className)}>
      {filters.map(f => (
        <Chip key={f.key} variant="soft" tone="accent" onRemove={f.onRemove} removeLabel={`Remove ${typeof f.label === 'string' ? f.label : 'filter'}`}>
          {f.label}
        </Chip>
      ))}
      {filters.length > 1 && (
        <Button intent="link" size="sm" ai={{ label: 'Clear all filters', effect: 'view' }} onClick={onClearAll}>
          Clear all
        </Button>
      )}
    </div>
  );
}
