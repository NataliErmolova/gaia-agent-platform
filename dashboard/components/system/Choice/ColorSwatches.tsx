'use client';
import '../tokens/tokens.css';
import { useId, useState, type KeyboardEvent } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck, faPlus } from '@/components/system/icons';
import { cn } from '@/lib/utils/tailwindMerge';
import type { AiHint } from '@/lib/ai';
import { ScrollContainer } from '../ScrollContainer/ScrollContainer';
import { Collapse } from '../motion';
import { ColorPicker } from './ColorPicker';
export interface ColorSwatchesProps {
    value: string;
    onValueChange: (color: string) => void;
    colors: readonly string[];
    label: string;
    customLabel?: string;
    disabled?: boolean;
    ai?: AiHint;
    className?: string;
}
const SWATCH = 'relative grid size-9 shrink-0 place-items-center rounded-full outline-none transition-transform duration-150 motion-safe:active:scale-95 focus-visible:[box-shadow:var(--ds-shadow-focus-primary)] disabled:opacity-50 [@media(pointer:coarse)]:size-11';
export function ColorSwatches({ value, onValueChange, colors, label, customLabel = 'Custom color', disabled = false, className }: ColorSwatchesProps) {
    const [picking, setPicking] = useState(false);
    const pickerId = useId();
    const current = value.toLowerCase();
    const presets = colors.map(color => color.toLowerCase());
    const custom = current && !presets.includes(current) ? current : null;
    const move = (event: KeyboardEvent<HTMLDivElement>) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key))
            return;
        const radios = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]:not(:disabled)'));
        const at = radios.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? radios.length - 1 : at + (event.key === 'ArrowRight' ? 1 : -1);
        const target = radios[(next + radios.length) % radios.length];
        if (!target)
            return;
        event.preventDefault();
        target.focus();
        target.click();
    };
    return (<div className={cn('flex min-w-0 flex-col gap-3', className)}>
    <ScrollContainer direction="horizontal" surface="none" radius="none" padding="xs" gap="sm" className="min-w-0">
      <div data-ds-component="ColorSwatches" role="radiogroup" aria-label={label} className="flex items-center gap-2" onKeyDown={move}>
        <span className="relative flex shrink-0">
          <button type="button" role="radio" aria-checked={!!custom} aria-label={customLabel} aria-controls={pickerId} tabIndex={custom ? 0 : -1} disabled={disabled} onClick={() => setPicking(open => !open)} className={cn(SWATCH, 'ds-ring', custom ? '' : 'bg-bg-solid-primary text-text-secondary')} style={custom ? { background: custom } : undefined}>
            <FontAwesomeIcon icon={custom ? faCheck : faPlus} className={cn('size-3', custom && 'text-generic-white drop-shadow')}/>
          </button>
        </span>
        {presets.map((color, index) => {
            const on = color === current;
            return (<button key={color} type="button" role="radio" aria-checked={on} aria-label={color.toUpperCase()} tabIndex={on || (!current && index === 0) ? 0 : -1} disabled={disabled} onClick={() => onValueChange(color)} className={cn(SWATCH, on && 'ring-2 ring-offset-2 ring-offset-bg-solid-base ring-[var(--ds-stroke-default-accent-primary)]')} style={{ background: color }}>
              {on && <FontAwesomeIcon icon={faCheck} className="size-3 text-generic-white drop-shadow"/>}
            </button>);
        })}
      </div>
    </ScrollContainer>
    
    <Collapse open={picking} id={pickerId}>
      <ColorPicker label={customLabel} value={current || '#6366f1'} onValueChange={onValueChange} disabled={disabled} className="pb-1"/>
    </Collapse>
    </div>);
}
