'use client';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { Button } from '../Button/Button';
import { Chip } from '../Chip/Chip';
import { ChoiceChips } from '../Chip/ChoiceChips';
import { deprecated } from '../vocabulary';
import { Panel } from '../Panel/Panel';
export interface FilterPanelProps {
    open: boolean;
    onClose: () => void;
    anchor?: () => HTMLElement | null;
    count: number;
    onReset: () => void;
    resultCount?: number;
    title?: string;
    children: ReactNode;
    container?: HTMLElement | null;
    layout?: 'auto' | 'desktop' | 'tablet' | 'phone';
}
export function FilterPanel({ open, onClose, anchor, count, onReset, resultCount, title = 'Filters', children, container, layout }: FilterPanelProps) {
    return (<Panel open={open} onClose={onClose} title={title} subtitle={count ? `${count} applied` : undefined} form={anchor ? 'anchored' : 'dialog'} anchor={anchor} size="sm" container={container} layout={layout} footer={<>
          {count > 0 && (<Button intent="white" shape="pill" size="sm" ai={{ label: 'Reset filters', effect: 'view' }} onClick={onReset}>
              Reset
            </Button>)}
          <Button shape="pill" size="sm" ai={{ label: 'Show results', effect: 'view' }} onClick={onClose}>
            {resultCount == null ? 'Done' : `Show ${resultCount} ${resultCount === 1 ? 'result' : 'results'}`}
          </Button>
        </>}>
      {children}
    </Panel>);
}
export function FilterSection({ title, action, children }: {
    title: ReactNode;
    action?: ReactNode;
    children: ReactNode;
}) {
    return (<section data-ds-component="FilterSection" className="flex min-w-0 flex-col gap-3 rounded-4xl relative ds-ring bg-bg-solid-primary p-4 [box-shadow:var(--sys-shadow-raised)] dark:shadow-none">
      <div className="flex items-center gap-2">
        <h4 className="ds-text-p-sm flex-1 font-semibold text-text-primary">{title}</h4>
        {action}
      </div>
      {children}
    </section>);
}
export interface ChipOption {
    value: string;
    label: string;
    icon?: ReactNode;
    count?: number;
}
export function ChipOptions({ options, value, onValueChange, onChange, multiple = true, label, 'aria-label': ariaLabel, }: {
    options: ChipOption[];
    value: string[];
    onValueChange?: (next: string[]) => void;
    onChange?: (next: string[]) => void;
    multiple?: boolean;
    'aria-label'?: string;
    label?: string;
}) {
    if (onChange !== undefined)
        deprecated('ChipOptions', 'onChange', 'onValueChange');
    const change = onValueChange ?? onChange ?? (() => { });
    const name = ariaLabel ?? label ?? '';
    if (multiple)
        return <ChoiceChips multiple variant="outline" aria-label={name} options={options} value={value} onValueChange={change}/>;
    return <ChoiceChips variant="outline" deselectable aria-label={name} options={options} value={value[0] ?? null} onValueChange={next => change(next === null ? [] : [next])}/>;
}
export interface AppliedFilter {
    key: string;
    label: ReactNode;
    onRemove: () => void;
}
export function AppliedFilters({ filters, onClearAll, className }: {
    filters: AppliedFilter[];
    onClearAll: () => void;
    className?: string;
}) {
    if (!filters.length)
        return null;
    return (<div data-ds-component="AppliedFilters" className={cn('flex min-w-0 flex-wrap items-center gap-1.5', className)}>
      {filters.map(f => (<Chip key={f.key} variant="soft" tone="accent" onRemove={f.onRemove} removeLabel={`Remove ${typeof f.label === 'string' ? f.label : 'filter'}`}>
          {f.label}
        </Chip>))}
      {filters.length > 1 && (<Button intent="link" size="sm" ai={{ label: 'Clear all filters', effect: 'view' }} onClick={onClearAll}>
          Clear all
        </Button>)}
    </div>);
}
