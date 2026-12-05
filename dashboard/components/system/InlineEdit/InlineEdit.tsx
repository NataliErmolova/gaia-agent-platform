'use client';
import '../tokens/tokens.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { applyEdit, applyListShorthand, listEditOnEnter } from '@/lib/utils/plainTextLists';
import { affordance, booleanValue, fillAffordance, readStringArg, textValue, useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { aiAnchor, aiRef, sealedHint, useFieldSealed, useMergedRef, withAiFocus } from '@/components/ui/aiPrimitiveProps';
import { Collapse, DURATION, Presence } from '../motion';
import { deprecated } from '../vocabulary';
export function autoSizeTextarea(el: HTMLTextAreaElement | null): void {
    if (!el)
        return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + (el.offsetHeight - el.clientHeight)}px`;
}
export interface InlineEditProps {
    value: string;
    onCommit: (next: string) => void;
    'aria-label'?: string;
    label?: string;
    multiline?: boolean;
    required?: boolean;
    requiredMessage?: string;
    maxLength?: number;
    placeholder?: string;
    emptyText?: string;
    readTitle?: string;
    readClassName?: string;
    fieldClassName?: string;
    heading?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
    headingClassName?: string;
    listShorthand?: boolean;
    editing?: boolean;
    onEditingChange?: (editing: boolean) => void;
    variant?: 'field' | 'bare';
    bare?: boolean;
    saving?: boolean;
    error?: ReactNode;
    disabled?: boolean;
    className?: string;
    ai?: AiHint;
}
export function InlineEdit({ value, onCommit, 'aria-label': ariaLabel, label: labelProp, multiline = false, required = false, requiredMessage, maxLength, placeholder, emptyText, readTitle, readClassName, fieldClassName, heading, headingClassName, listShorthand = false, editing, onEditingChange, variant, bare: bareProp, saving = false, error, disabled = false, className, ai, }: InlineEditProps) {
    if (labelProp !== undefined)
        deprecated('InlineEdit', 'label', 'aria-label');
    if (bareProp !== undefined)
        deprecated('InlineEdit', 'bare', 'variant="bare"');
    const label = ariaLabel ?? labelProp ?? '';
    const bare = variant ? variant === 'bare' : !!bareProp;
    const reduced = useReducedMotion() ?? false;
    const [ownEditing, setOwnEditing] = useState(false);
    const open = (editing ?? ownEditing) && !disabled;
    const openRef = useRef(open);
    openRef.current = open;
    const setOpen = (next: boolean) => {
        if (editing === undefined)
            setOwnEditing(next);
        onEditingChange?.(next);
    };
    const [draft, setDraft] = useState(value);
    const [invalid, setInvalid] = useState(false);
    const abandonedRef = useRef(false);
    const refocusRef = useRef(false);
    const [seeded, setSeeded] = useState(false);
    const [typedOnOpen, setTypedOnOpen] = useState<string | null>(null);
    if (open !== seeded) {
        setSeeded(open);
        if (open) {
            setDraft(typedOnOpen ?? value);
            setTypedOnOpen(null);
            setInvalid(false);
        }
    }
    const handledRef = useRef(false);
    const savedOpenRef = useRef<{
        over: string;
        text: string;
    } | null>(null);
    const alreadySaved = (next: string) => savedOpenRef.current !== null && savedOpenRef.current.over === value && savedOpenRef.current.text === next;
    const wasOpenRef = useRef(open);
    const openedOnRef = useRef(value);
    useEffect(() => {
        const wasOpen = wasOpenRef.current;
        wasOpenRef.current = open;
        if (open && !wasOpen) {
            handledRef.current = false;
            abandonedRef.current = false;
            openedOnRef.current = value;
            savedOpenRef.current = null;
            return;
        }
        if (open || !wasOpen || handledRef.current || abandonedRef.current)
            return;
        handledRef.current = true;
        if (value !== openedOnRef.current)
            return;
        const next = draft.trim();
        if (next && next !== value && !alreadySaved(next))
            onCommit(next);
    }, [open, draft, value, onCommit]);
    const openField = (typed?: string) => {
        if (disabled)
            return;
        abandonedRef.current = false;
        if (typed !== undefined)
            setTypedOnOpen(maxLength ? typed.slice(0, maxLength) : typed);
        setOpen(true);
    };
    const abandon = () => {
        refocusRef.current = true;
        abandonedRef.current = true;
        handledRef.current = true;
        setInvalid(false);
        setOpen(false);
    };
    const commit = (explicit = false) => {
        if (abandonedRef.current || !openRef.current)
            return;
        const next = draft.trim();
        if (!next && required) {
            if (explicit) {
                refocusRef.current = false;
                setInvalid(true);
                return;
            }
            handledRef.current = true;
            setInvalid(false);
            setOpen(false);
            return;
        }
        handledRef.current = true;
        setInvalid(false);
        setOpen(false);
        if (next !== value && !alreadySaved(next))
            onCommit(next);
    };
    const onNativeChangeRef = useRef<(el: HTMLInputElement | HTMLTextAreaElement) => void>(() => { });
    onNativeChangeRef.current = el => {
        if (abandonedRef.current || handledRef.current)
            return;
        const next = (maxLength ? el.value.slice(0, maxLength) : el.value).trim();
        if (!next || next === value || alreadySaved(next))
            return;
        savedOpenRef.current = { over: value, text: next };
        onCommit(next);
    };
    const nativeChangeRef = useCallback((el: HTMLInputElement | HTMLTextAreaElement | null) => {
        if (!el)
            return;
        const onChange = () => onNativeChangeRef.current(el);
        el.addEventListener('change', onChange);
        return () => el.removeEventListener('change', onChange);
    }, []);
    const sealed = useFieldSealed(ai, { label, placeholder });
    const aiBinding = useAiPrimitive<HTMLElement>(open
        ? {
            primitive: 'editable',
            type: 'inline-editable-text',
            label,
            placeholder,
            filled: draft !== '',
            state: {
                saved: booleanValue(draft.trim() === value.trim()),
                draft: booleanValue(true),
                dirty: booleanValue(draft.trim() !== value.trim()),
                ...(value ? { saved_value: textValue(value.slice(0, 240)) } : {}),
            },
            onSave: () => commit(true),
        }
        : {
            primitive: 'button',
            type: 'inline-editable-text',
            label,
            disabled,
            busy: saving,
            ...(value ? { state: { text: textValue(value.slice(0, 240)) } } : {}),
            affordances: disabled
                ? []
                : [
                    ...(sealed ? [] : [fillAffordance('Type into this field (it opens with the text typed), then save', 'update')]),
                    affordance({
                        name: 'edit',
                        kind: 'invoke',
                        effect: 'update',
                        description: 'Open this field for typing; pass value to open it with that text typed, then save',
                        params: {
                            type: 'object',
                            properties: { value: { type: 'string', description: 'optional: the text to type into the opened field' } },
                        },
                    }),
                ],
            onInvoke: (name, args) => {
                if (disabled || (name === 'fill' && sealed))
                    return;
                const typed = readStringArg(args, 'value') ?? undefined;
                if ((name === 'fill' || name === 'edit') && typed !== undefined && !sealed) {
                    const next = (maxLength ? typed.slice(0, maxLength) : typed).trim();
                    if (next && next !== value)
                        onCommit(next);
                }
                openField(typed);
            },
        }, open ? sealedHint(ai, sealed) : sealedHint(ai === false ? false : { ...ai, invoke: 'edit', effect: 'update' }, sealed));
    const bindRef = aiRef(aiBinding);
    const bindRefLatest = useRef(bindRef);
    bindRefLatest.current = bindRef;
    const readElRef = useRef<HTMLButtonElement | null>(null);
    const readAiRef = useCallback((el: HTMLButtonElement | null) => {
        if (!el && openRef.current)
            return;
        readElRef.current = el;
        bindRefLatest.current?.(el);
    }, []);
    const fieldAiRef = useCallback((el: HTMLElement | null) => {
        if (!el && !openRef.current)
            return;
        bindRefLatest.current?.(el);
    }, []);
    useEffect(() => {
        if (open || !refocusRef.current)
            return;
        refocusRef.current = false;
        readElRef.current?.focus({ preventScroll: true });
    }, [open]);
    const textareaRef = useMergedRef<HTMLTextAreaElement>(autoSizeTextarea, fieldAiRef);
    const fieldRef = useMergedRef<HTMLTextAreaElement>(textareaRef, nativeChangeRef);
    const inputRef = useMergedRef<HTMLInputElement>(fieldAiRef, nativeChangeRef);
    const reportFocus = aiBinding.props.onFocus as (() => void) | undefined;
    const message = invalid && requiredMessage ? requiredMessage : error;
    const showError = invalid || !!error;
    const fade = reduced ? { duration: 0.1 } : { duration: DURATION.fade, ease: 'easeOut' as const };
    const layer = {
        initial: { opacity: 0 },
        animate: { opacity: 1, transition: fade },
        exit: { opacity: 0, transition: { duration: DURATION.out } },
    };
    const readButton = (<button ref={readAiRef} {...(open ? {} : aiAnchor(aiBinding.props))} onFocus={open ? undefined : withAiFocus(undefined, aiBinding.props)} type="button" tabIndex={open ? -1 : undefined} disabled={disabled} aria-busy={saving || undefined} onClick={() => openField()} title={readTitle} className={cn('block w-full min-w-0 text-left outline-none [overflow-wrap:anywhere]', disabled ? 'cursor-default' : 'cursor-text', !value && 'text-text-tertiary', readClassName)}>
      {value || emptyText}
    </button>);
    const Heading = heading;
    const fieldBase = 'block w-full min-w-0 bg-transparent p-0 outline-none placeholder:text-text-tertiary';
    const field = multiline ? (<textarea autoFocus value={draft} maxLength={maxLength} rows={1} ref={fieldRef} {...aiAnchor(aiBinding.props)} data-editing="true" onFocus={() => {
            abandonedRef.current = false;
            reportFocus?.();
        }} onChange={e => {
            const shorthand = listShorthand ? applyListShorthand(e.target.value, e.target.selectionStart) : null;
            if (shorthand)
                applyEdit(e.target, shorthand, setDraft);
            else
                setDraft(e.target.value);
            if (e.target.value.trim())
                setInvalid(false);
        }} onInput={e => autoSizeTextarea(e.currentTarget)} onBlur={() => commit()} aria-required={required || undefined} aria-invalid={showError || undefined} onKeyDown={e => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                refocusRef.current = true;
                commit(true);
                return;
            }
            if (listShorthand && e.key === 'Enter' && !e.shiftKey) {
                const el = e.currentTarget;
                const edit = listEditOnEnter(el.value, el.selectionStart, el.selectionEnd);
                if (edit) {
                    e.preventDefault();
                    applyEdit(el, edit, setDraft);
                    autoSizeTextarea(el);
                    return;
                }
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                abandon();
            }
        }} aria-label={label} placeholder={placeholder} className={cn(fieldBase, 'resize-none overflow-hidden', fieldClassName)}/>) : (<input autoFocus value={draft} maxLength={maxLength} ref={inputRef} {...aiAnchor(aiBinding.props)} data-editing="true" onFocus={e => {
            abandonedRef.current = false;
            e.currentTarget.select();
            reportFocus?.();
        }} onChange={e => {
            setDraft(e.target.value);
            if (e.target.value.trim())
                setInvalid(false);
        }} onBlur={() => commit()} aria-required={required || undefined} aria-invalid={showError || undefined} onKeyDown={e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                refocusRef.current = true;
                commit(true);
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                abandon();
            }
        }} aria-label={label} placeholder={placeholder} className={cn(fieldBase, fieldClassName)}/>);
    return (<div data-ds-component="InlineEdit" className={cn('flex min-w-0 flex-col', className)}>
      <div data-editing={open || undefined} data-bare={bare || undefined} className={cn('group/inline relative -mx-1.5 grid w-[calc(100%+12px)] rounded-[10px] border border-transparent px-1.5 py-0.5', 'transition-[border-color,box-shadow,background-color] duration-150 ease-out', !bare && [
            !disabled && 'hover:border-[color:var(--ds-stroke-default-accent-tertiary)] hover:[box-shadow:var(--sys-shadow-card)]',
            'data-[editing=true]:border-[color:var(--ds-stroke-default-accent-primary)] data-[editing=true]:bg-[var(--sys-surface-sunken)] data-[editing=true]:[box-shadow:inset_0_1px_3px_rgb(0_0_0/0.07)] dark:data-[editing=true]:[box-shadow:inset_0_1px_3px_rgb(0_0_0/0.35)]',
            'focus-within:data-[editing=true]:border-[color:var(--ds-stroke-indigo-solid-primary)] focus-within:data-[editing=true]:[box-shadow:var(--ds-shadow-focus-primary)]',
        ], 'has-[button:focus-visible]:[box-shadow:var(--ds-shadow-focus-primary)]', showError && '!border-[color:var(--ds-stroke-error-solid-primary)] ![box-shadow:var(--ds-shadow-focus-error)]', saving && 'pr-7')}>
        <AnimatePresence initial={false}>
          {!open && (<motion.div key="read" {...layer} className="min-w-0 [grid-area:1/1]">
              {Heading ? <Heading className={headingClassName}>{readButton}</Heading> : readButton}
            </motion.div>)}
          {open && (<motion.div key="field" {...layer} className="min-w-0 [grid-area:1/1]">
              {field}
            </motion.div>)}
        </AnimatePresence>
        <Presence show={saving} preset="grow" className="pointer-events-none absolute right-1.5 top-1/2 -mt-2 flex size-4 items-center justify-center" aria-hidden>
          <span className="block size-3.5 animate-spin rounded-full border-2 border-[color:var(--sys-indigo)] border-r-transparent motion-reduce:animate-none"/>
        </Presence>
      </div>
      <Collapse open={!!message}>
        <p role="alert" className="ds-text-p-xs pt-1 text-[var(--ds-text-error-tertiary)]">
          {message}
        </p>
      </Collapse>
    </div>);
}
