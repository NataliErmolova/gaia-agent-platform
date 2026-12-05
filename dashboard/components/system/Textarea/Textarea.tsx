'use client';
import { useInFieldEditor } from '../foundations/fieldEditor';
import '../tokens/tokens.css';
import { useId, useRef, useState } from 'react';
import type { ChangeEvent, ReactNode, Ref, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { aiAnchor, aiRef, useMergedRef, withAiFocus } from '@/components/ui/aiPrimitiveProps';
import { Field } from '../Field/Field';
import { chain, useCommitDraft } from '../Field/commitDraft';
import { Presence } from '../motion';
import { deprecated } from '../vocabulary';
import { BARE_FIELD_CLASS, BARE_FIELD_ERROR_CLASS } from '../Input/fieldLook';
export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
    variant?: 'field' | 'bare';
    layout?: 'default' | 'labelInside';
    shape?: 'default' | 'rounded';
    background?: 'primary' | 'base';
    label?: ReactNode;
    description?: ReactNode;
    helperText?: ReactNode;
    error?: boolean | ReactNode;
    containerClassName?: string;
    customHeight?: number;
    fill?: boolean;
    font?: 'sans' | 'mono';
    onClear?: () => void;
    clearLabel?: string;
    saves?: boolean;
    aiSaves?: boolean;
    ai?: AiHint;
    onCommit?: (next: string) => void;
    ref?: Ref<HTMLTextAreaElement>;
}
export function Textarea({ variant: variantProp, layout = 'default', shape = 'default', background = 'primary', label, description, helperText, error, containerClassName, customHeight, font = 'sans', fill = false, onClear, clearLabel = 'Clear', saves, aiSaves, className, ai, id, value: valueProp, defaultValue, onChange: onChangeProp, onCommit, disabled, placeholder, ref, style, ...restProps }: TextareaProps) {
    const commit = useCommitDraft(onCommit ? String(valueProp ?? '') : undefined, onCommit, true);
    const value = commit ? commit.value : valueProp;
    const onChange = commit ? commit.onChange : onChangeProp;
    const rest = commit
        ? { ...restProps, onFocus: chain(restProps.onFocus, commit.onFocus), onBlur: chain(restProps.onBlur, commit.onBlur), onKeyDown: chain(restProps.onKeyDown, commit.onKeyDown) }
        : restProps;
    const inFieldEditor = useInFieldEditor();
    const variant = variantProp ?? (inFieldEditor ? 'bare' : 'field');
    if (helperText !== undefined)
        deprecated('Textarea', 'helperText', 'description');
    if (aiSaves !== undefined)
        deprecated('Textarea', 'aiSaves', 'saves');
    const helper = description ?? helperText;
    const autosaves = saves ?? aiSaves ?? !!onCommit;
    const autoId = useId();
    const fieldId = id ?? `ds-textarea-${autoId}`;
    const helperId = `${fieldId}-help`;
    const [ownValue, setOwnValue] = useState(() => String(defaultValue ?? ''));
    const current = value !== undefined && value !== null ? String(value) : ownValue;
    const filled = current !== '';
    const aiBinding = useAiPrimitive<HTMLTextAreaElement>({
        primitive: autosaves ? 'editable' : 'input',
        type: 'text-area',
        label: (typeof label === 'string' ? label : undefined) || placeholder,
        ariaLabel: rest['aria-label'],
        placeholder,
        autoComplete: rest.autoComplete,
        name: rest.name,
        disabled,
        filled,
        anchorBy: id ? 'attribute' : undefined,
    }, ai);
    const local = useRef<HTMLTextAreaElement>(null);
    const fieldRef = useMergedRef(useMergedRef(ref, local), aiRef(aiBinding));
    const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
        if (value === undefined)
            setOwnValue(e.target.value);
        onChange?.(e);
    };
    const bare = variant === 'bare';
    const inside = !bare && layout === 'labelInside' && label !== undefined;
    const describedBy = helper || typeof error === 'string' ? helperId : undefined;
    const area = (<textarea id={fieldId} value={value} defaultValue={value === undefined ? defaultValue : undefined} onChange={handleChange} disabled={disabled} placeholder={placeholder} style={customHeight !== undefined ? { height: customHeight, ...style } : style} aria-invalid={error ? true : undefined} aria-describedby={describedBy} ref={fieldRef} data-ds-component="Textarea" data-variant={bare ? 'bare' : undefined} data-filled={filled || undefined} data-font={font === 'mono' ? 'mono' : undefined} spellCheck={font === 'mono' ? false : rest.spellCheck} {...rest} {...aiAnchor(aiBinding.props)} onFocus={withAiFocus(rest.onFocus, aiBinding.props)} className={bare
            ? cn(BARE_FIELD_CLASS, error && BARE_FIELD_ERROR_CLASS, onClear && 'pr-9', font === 'mono' && 'font-mono ds-text-p-xs', className)
            : cn('block w-full resize-none border outline-none transition-[border-color,box-shadow] duration-150', inside
                ? cn(fill ? 'h-full min-h-[120px]' : 'h-[120px]', 'rounded-[var(--ds-radius-2xl)] pb-4 pl-4 pr-10 pt-8 placeholder:opacity-0 focus:placeholder:opacity-100')
                : cn(fill ? 'h-full min-h-[104px]' : 'h-[104px]', 'rounded-[var(--ds-radius-md)] px-3 py-2.5'), font === 'mono' ? 'font-mono ds-text-p-xs' : inside ? 'ds-text-p-md' : 'ds-text-p-sm', shape === 'rounded' && 'rounded-[var(--ds-radius-5xl)]', fill && 'rounded-b-[var(--ds-foot-radius,var(--ds-radius-2xl))]', 'text-[var(--ds-text-default-primary)] placeholder:text-[var(--ds-text-default-tertiary)]', background === 'primary'
                ? 'bg-[var(--ds-bg-surface-default-1)] border-[color:var(--ds-stroke-default-accent-primary)]'
                : 'bg-[var(--ds-bg-surface-gray-fill-quaternary)] border-[color:var(--ds-stroke-default-accent-tertiary)]', '[&[data-filled=true]:not(:focus):not([data-preview=focus])]:[box-shadow:var(--sys-shadow-card)]', '[&:hover:not(:focus):not([data-preview=focus])]:border-[color:var(--ds-stroke-default-accent-tertiary)] [&:hover:not(:focus):not([data-preview=focus])]:[box-shadow:var(--sys-shadow-card)]', 'data-[preview=hover]:border-[color:var(--ds-stroke-default-accent-tertiary)] data-[preview=hover]:[box-shadow:var(--sys-shadow-card)]', 'focus:border-[color:var(--ds-stroke-indigo-solid-primary)] focus:[box-shadow:var(--ds-shadow-focus-primary)]', 'data-[preview=focus]:border-[color:var(--ds-stroke-indigo-solid-primary)] data-[preview=focus]:[box-shadow:var(--ds-shadow-focus-primary)]', error && '!border-[color:var(--ds-stroke-error-solid-primary)] ![box-shadow:var(--ds-shadow-focus-error)]', 'disabled:cursor-not-allowed disabled:!bg-transparent disabled:!border-[color:var(--ds-stroke-default-accent-secondary)] disabled:!shadow-none disabled:text-[var(--ds-text-default-quaternary)]', onClear && 'pr-9', className)}/>);
    const control = inside || onClear ? (<div className={cn('group/textarea relative min-w-0', fill && 'min-h-0 flex-1')}>
      {area}
      {inside && (<label htmlFor={fieldId} className={cn('pointer-events-none absolute left-4 right-10 truncate text-[var(--ds-text-default-tertiary)] transition-all duration-150', filled
                ? 'ds-text-p-xs top-2'
                : 'ds-text-p-md top-6 -translate-y-1/2 group-focus-within/textarea:top-2 group-focus-within/textarea:translate-y-0 group-focus-within/textarea:text-[length:var(--ds-text-p-xs-size)] group-focus-within/textarea:leading-[var(--ds-text-p-xs-line)]')}>
          {label}
        </label>)}
      {onClear && <Presence show={filled && !disabled} preset="grow" className="absolute right-2 top-2 flex">
        <button type="button" aria-label={clearLabel} onClick={() => {
                if (value === undefined) {
                    setOwnValue('');
                    if (local.current)
                        local.current.value = '';
                }
                onClear();
                local.current?.focus();
            }} className="flex size-6 shrink-0 items-center justify-center rounded-full text-[var(--ds-text-default-tertiary)] outline-none hover:bg-[var(--ds-bg-states-gray-accent-default)] hover:text-[var(--ds-text-default-primary)] focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]">
          <svg viewBox="0 0 12 12" fill="none" aria-hidden className="size-3">
            <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
          </svg>
        </button>
      </Presence>}
    </div>) : (area);
    if (bare && label === undefined && helper === undefined && typeof error !== 'string')
        return control;
    return (<Field label={inside ? undefined : label} htmlFor={fieldId} description={helper} error={error} helperId={helperId} fill={fill} className={containerClassName}>
      {control}
    </Field>);
}
