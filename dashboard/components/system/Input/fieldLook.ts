import '../tokens/tokens.css';
import type { AiPrimitiveSpec } from '@/lib/ai';
export const BARE_FIELD_CLASS = 'ds-text-p-sm font-normal [--ds-text-p-sm-tracking:0.1px] w-full rounded-xl border border-stroke-secondary bg-bg-solid-primary px-3 py-2 text-text-primary outline-none placeholder:text-text-quaternary focus:border-primary-shades-base disabled:cursor-not-allowed disabled:opacity-60';
export const BARE_FIELD_ERROR_CLASS = 'border-red-shades-base';
export function fieldAiSpec(props: {
    'aria-label'?: string;
    placeholder?: string;
    name?: string;
    autoComplete?: string;
    disabled?: boolean;
    id?: string;
    value?: unknown;
    defaultValue?: unknown;
    title?: string;
}, options: {
    label?: string;
    saves?: boolean;
    inputType?: string;
}): AiPrimitiveSpec {
    const value = props.value ?? props.defaultValue;
    return {
        primitive: options.saves ? 'editable' : 'input',
        anchorBy: props.id ? 'attribute' : undefined,
        ariaLabel: props['aria-label'],
        title: props.title,
        label: options.label ?? props.placeholder,
        placeholder: props.placeholder,
        inputType: options.inputType,
        name: props.name,
        autoComplete: props.autoComplete,
        elementId: props.id,
        disabled: !!props.disabled,
        filled: value !== undefined && value !== null && String(value) !== '',
    };
}
