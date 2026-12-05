'use client';
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../Button/Button';
import { Island } from '../Layer/Layer';
import { cn } from '@/lib/utils/tailwindMerge';
import type { AiHint } from '@/lib/ai';
import type { Tone } from '../vocabulary';
import { Chip } from './Chip';
import type { ChipTone } from './Chip';
export interface ChoiceChipOption {
    value: string;
    label?: ReactNode;
    icon?: ReactNode;
    count?: number;
    disabled?: boolean;
    'aria-label'?: string;
    tone?: Tone | ChipTone;
}
interface ChoiceChipsBase {
    options: readonly (string | ChoiceChipOption)[];
    variant?: 'choice' | 'outline';
    size?: 'sm' | 'md';
    tone?: Tone | ChipTone;
    disabled?: boolean;
    'aria-label': string;
    ai?: AiHint;
    layout?: 'wrap' | 'island';
    className?: string;
}
export interface ChoiceChipsSingleProps extends ChoiceChipsBase {
    multiple?: false;
    value: string | null;
    onValueChange: (value: string | null) => void;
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
        }
        else if (props.value === v) {
            if (props.deselectable)
                props.onValueChange(null);
            else
                props.onValueChange(v);
        }
        else
            props.onValueChange(v);
    };
    const group = (<div role={props.multiple ? 'group' : 'radiogroup'} aria-label={props['aria-label']} data-ds-component="ChoiceChips" className={cn('flex', layout === 'island' ? 'gap-1' : 'flex-wrap', layout !== 'island' && (variant === 'outline' ? 'min-w-0 gap-1.5' : 'gap-2'), layout !== 'island' && className)}>
      {options.map(normalize).map(option => {
            const on = picked(option.value);
            return (<Chip key={option.value} variant={variant} size={size} tone={option.tone ?? tone} selected={on} disabled={disabled || option.disabled} role={props.multiple ? undefined : 'radio'} aria-checked={props.multiple ? undefined : on} aria-pressed={props.multiple ? on : undefined} aria-label={option['aria-label']} ai={ai} onClick={() => press(option.value)} icon={option.icon}>
            {option.count != null ? (<span className="inline-flex items-baseline gap-1.5">
                <span>{option.label ?? option.value}</span>
                <span className="tabular-nums text-text-tertiary">{option.count}</span>
              </span>) : (option.label ?? option.value)}
          </Chip>);
        })}
    </div>);
    return layout === 'island' ? <ChipIsland className={className}>{group}</ChipIsland> : group;
}
const STEP = 0.8;
function ChipIsland({ className, children }: {
    className?: string;
    children: ReactNode;
}) {
    const row = useRef<HTMLDivElement>(null);
    const [edges, setEdges] = useState({ start: false, end: false });
    const measure = useCallback(() => {
        const el = row.current;
        if (!el)
            return;
        const max = el.scrollWidth - el.clientWidth;
        setEdges({ start: el.scrollLeft > 1, end: el.scrollLeft < max - 1 });
    }, []);
    useLayoutEffect(() => {
        const el = row.current;
        if (!el)
            return;
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        if (el.firstElementChild)
            observer.observe(el.firstElementChild);
        return () => observer.disconnect();
    }, [measure]);
    const go = (dir: -1 | 1) => row.current?.scrollBy({ left: dir * row.current.clientWidth * STEP, behavior: 'smooth' });
    const arrow = (dir: -1 | 1) => (<Button intent="white" shape="pill" size="sm" iconSize={12} aria-label={dir < 0 ? 'Scroll back' : 'Scroll on'} title={dir < 0 ? 'Previous' : 'Next'} onClick={() => go(dir)} ai={false} icon={<svg viewBox="0 0 16 16" fill="none" aria-hidden><path d={dir < 0 ? 'M10 3.5 5.5 8 10 12.5' : 'M6 3.5 10.5 8 6 12.5'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>}/>);
    return (<Island size="auto" pad="xs" gap="xs" className={cn('min-w-0 max-w-full self-start', className)} data-ds-component="ChipIsland">
      {edges.start && arrow(-1)}
      <div ref={row} onScroll={measure} onWheel={e => { const el = row.current; if (el && Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth)
        el.scrollLeft += e.deltaY; }} className="flex min-w-0 snap-x overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*>*]:snap-start">
        {children}
      </div>
      {edges.end && arrow(1)}
    </Island>);
}
