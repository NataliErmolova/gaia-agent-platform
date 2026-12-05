'use client';
import { FieldEditorContext } from '../foundations/fieldEditor';
import '../tokens/tokens.css';
import { Children, cloneElement, createContext, Fragment, isValidElement, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { HTMLAttributes, ReactElement, ReactNode, Ref } from 'react';
import { AnimatePresence, isMotionComponent, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { textValue, useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { aiAnchor, aiRef, sealedHint, shownText, useFieldSealed, useMergedRef } from '@/components/ui/aiPrimitiveProps';
import { Button } from '../Button/Button';
import { AutoHeight, DURATION, SPRING, Swap } from '../motion';
import { Help } from '../Help/Help';
import { InlineEdit } from '../InlineEdit/InlineEdit';
import { Toggle } from '../Choice/Choice';
import { SURFACE_CLASS } from '../foundations/surface';
import { useScrollOwner } from '../foundations/scroll';
import { deprecated } from '../vocabulary';
const PEN = (<svg viewBox="0 0 16 16" fill="none" aria-hidden>
    <path d="M10.6 2.9a1.5 1.5 0 0 1 2.1 0l.4.4a1.5 1.5 0 0 1 0 2.1L6 12.5l-3 .5.5-3 7.1-7.1Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"/>
  </svg>);
const CHECK = (<svg viewBox="0 0 16 16" fill="none" aria-hidden>
    <path d="M3 8.5 6.5 12 13 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>);
export type FieldListVariant = 'lines' | 'pills' | 'plain' | 'spaced' | 'well';
export interface FieldListContextValue {
    variant: FieldListVariant;
    item: boolean;
}
export const FieldListContext = createContext<FieldListContextValue | null>(null);
const ITEM_CLASS: Record<FieldListVariant, string> = {
    lines: '',
    plain: '',
    well: '',
    pills: 'rounded-full bg-bg-solid-base',
    spaced: 'rounded-[18px] bg-bg-opacity-base-tertiary py-1',
};
const LIST_CLASS: Record<FieldListVariant, string> = {
    lines: SURFACE_CLASS.container,
    pills: 'relative rounded-[20px] ds-ring bg-bg-solid-primary [box-shadow:var(--sys-shadow-card)]',
    plain: '',
    spaced: '',
    well: 'rounded-3xl bg-bg-solid-base',
};
const ROWS_CLASS: Record<FieldListVariant, string> = {
    lines: 'divide-y divide-stroke-secondary px-1',
    pills: 'gap-1 p-1',
    plain: 'divide-y divide-stroke-secondary border-t border-stroke-secondary',
    spaced: 'gap-2',
    well: 'gap-1 p-1',
};
function itemsOf(variant: FieldListVariant, children: ReactNode, value: FieldListContextValue, itemValue: FieldListContextValue): ReactNode {
    const look = ITEM_CLASS[variant];
    if (!look)
        return children;
    return Children.map(children, child => {
        if (!isValidElement(child))
            return child;
        if (child.type === Fragment)
            return itemsOf(variant, (child as ReactElement<{
                children?: ReactNode;
            }>).props.children, value, itemValue);
        if (child.type === FieldRow)
            return <FieldListContext.Provider value={itemValue}>{child}</FieldListContext.Provider>;
        const element = child as ReactElement<{
            className?: string;
        }>;
        if (typeof element.type === 'string' || isMotionComponent(element.type as Parameters<typeof isMotionComponent>[0]))
            return cloneElement(element, { className: cn(element.props.className, look) });
        return (<div key={element.key ?? undefined} data-field-list-item="" className={cn('min-w-0', look)}>
        <FieldListContext.Provider value={value}>{element}</FieldListContext.Provider>
      </div>);
    });
}
export interface FieldListProps extends HTMLAttributes<HTMLDivElement> {
    variant?: FieldListVariant;
    radius?: 'default' | 'inset';
    maxHeight?: number;
    ref?: Ref<HTMLDivElement>;
}
export function FieldList({ variant = 'lines', radius = 'default', maxHeight, className, children, ref, ...rest }: FieldListProps) {
    const ownerScrolls = useScrollOwner();
    const value: FieldListContextValue = { variant, item: false };
    const itemValue: FieldListContextValue = { variant, item: true };
    const rows = cn('flex min-w-0 flex-col', ROWS_CLASS[variant]);
    const items = itemsOf(variant, children, value, itemValue);
    const body = (<FieldListContext.Provider value={value}>
      {variant === 'well' ? <FieldRowLayoutContext.Provider value="split">{items}</FieldRowLayoutContext.Provider> : items}
    </FieldListContext.Provider>);
    return (<div ref={ref} data-layer="field-list" data-ds-component="FieldList" data-variant={variant} className={cn('min-w-0', LIST_CLASS[variant], LIST_CLASS[variant] && radius === 'inset' && 'rounded-[var(--ds-radius-2xl)]', maxHeight === undefined && rows, maxHeight !== undefined && 'flex flex-col overflow-hidden', className)} {...rest}>
      {maxHeight === undefined ? (body) : ownerScrolls ? (<FoldedRows className={rows} maxHeight={maxHeight}>
          {body}
        </FoldedRows>) : (<div className={cn(rows, 'overflow-y-auto overscroll-contain')} style={{ maxHeight }}>
          {body}
        </div>)}
    </div>);
}
function FoldedRows({ className, maxHeight, children }: {
    className: string;
    maxHeight: number;
    children: ReactNode;
}) {
    const reduced = useReducedMotion() ?? false;
    const rowsRef = useRef<HTMLDivElement>(null);
    const [fold, setFold] = useState<{
        cut: number;
        full: number;
        shown: number;
        total: number;
    } | null>(null);
    const [expanded, setExpanded] = useState(false);
    useLayoutEffect(() => {
        const el = rowsRef.current;
        if (!el)
            return;
        const measure = () => {
            const items = Array.from(el.children) as HTMLElement[];
            const full = el.scrollHeight;
            if (full <= maxHeight || items.length < 2)
                return setFold(null);
            const padBottom = parseFloat(getComputedStyle(el).paddingBottom) || 0;
            let shown = 0;
            let bottom = 0;
            for (const item of items) {
                const end = item.offsetTop + item.offsetHeight;
                if (end + padBottom > maxHeight && shown > 0)
                    break;
                shown += 1;
                bottom = end;
            }
            setFold({ cut: Math.min(full, bottom + padBottom), full, shown, total: items.length });
        };
        measure();
        if (typeof ResizeObserver === 'undefined')
            return;
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, [maxHeight]);
    useEffect(() => {
        const el = rowsRef.current;
        if (!el)
            return;
        Array.from(el.children).forEach((item, i) => {
            (item as HTMLElement).inert = !!fold && !expanded && i >= fold.shown;
        });
    }, [fold, expanded]);
    return (<>
      <motion.div className="min-w-0 overflow-hidden" initial={false} animate={{ height: fold ? (expanded ? fold.full : fold.cut) : 'auto' }} transition={reduced ? { duration: 0 } : SPRING.smooth}>
        <div ref={rowsRef} className={cn('relative', className)}>
          {children}
        </div>
      </motion.div>
      {fold && (<div className="flex justify-center p-2">
          <Button intent="ghostPrimary" shape="pill" size="sm" aria-expanded={expanded} ai={{ label: expanded ? 'Show fewer' : `Show all ${fold.total}`, effect: 'view' }} onClick={() => setExpanded(open => !open)}>
            {expanded ? 'Show fewer' : `Show all ${fold.total}`}
          </Button>
        </div>)}
    </>);
}
export interface FieldActionProps {
    icon: ReactNode;
    label: string;
    onClick: () => void;
    disabled?: boolean;
    danger?: boolean;
    tooltip?: string;
    className?: string;
    ai?: AiHint;
    ref?: Ref<HTMLButtonElement>;
}
export function FieldAction({ icon, label, onClick, disabled, danger = false, tooltip, className, ai, ref }: FieldActionProps) {
    return (<Button ref={ref} intent="ghostGray" size="sm" shape="pill" aria-label={label} title={tooltip ?? label} disabled={disabled} onClick={onClick} ai={ai ?? false} icon={icon} iconSize={16} className={cn(danger && 'hover:text-[var(--ds-text-error-tertiary)] focus-visible:text-[var(--ds-text-error-tertiary)]', className)}/>);
}
export type FieldRowKind = 'display' | 'editable' | 'setting' | 'key-value' | 'toggle';
export type FieldRowLayout = 'stacked' | 'inline' | 'split';
export const FieldRowLayoutContext = createContext<FieldRowLayout | null>(null);
export interface FieldRowProps {
    label?: ReactNode;
    name?: string;
    value?: ReactNode;
    placeholder?: string;
    hint?: ReactNode;
    help?: ReactNode;
    icon?: ReactNode;
    layout?: FieldRowLayout;
    kind?: FieldRowKind;
    control?: ReactNode;
    checked?: boolean;
    onCheckedChange?: (checked: boolean) => void;
    onCommit?: (next: string) => void;
    editor?: (close: () => void) => ReactNode;
    editing?: boolean;
    onEditingChange?: (editing: boolean) => void;
    startEditing?: boolean;
    trailing?: ReactNode;
    trailingLast?: boolean;
    actions?: ReactNode;
    after?: ReactNode;
    actionsOnHover?: boolean;
    disabled?: boolean;
    readOnlyReason?: string;
    editLabel?: string;
    wrap?: boolean;
    className?: string;
    ai?: AiHint;
}
const labelText = (label: ReactNode) => (typeof label === 'string' ? label : typeof label === 'number' ? String(label) : '');
export function FieldRow({ label, name, value, placeholder, hint, help, icon, layout: ownLayout, kind: ownKind, control: ownControl, checked, onCheckedChange, onCommit, editor, editing: controlled, onEditingChange, startEditing = false, trailing: ownTrailing, trailingLast = false, actions, after, actionsOnHover = false, disabled = false, readOnlyReason, editLabel, wrap = false, className, ai, }: FieldRowProps) {
    const reduced = useReducedMotion() ?? false;
    const inherited = useContext(FieldRowLayoutContext);
    const list = useContext(FieldListContext);
    if (after !== undefined)
        deprecated('FieldRow', 'after', 'actions');
    const layout: FieldRowLayout = ownLayout ?? inherited ?? (ownKind && ownKind !== 'toggle' ? 'split' : 'stacked');
    const toggle = ownKind === 'toggle' ? (<span className="flex shrink-0">
        <Toggle checked={!!checked} onCheckedChange={onCheckedChange} disabled={disabled || !!readOnlyReason} aria-label={labelText(label) || name} ai={ai}/>
      </span>) : null;
    const kind: Exclude<FieldRowKind, 'toggle'> | undefined = ownKind === 'toggle' ? (layout === 'split' ? 'setting' : undefined) : ownKind;
    const control = ownKind === 'toggle' ? toggle : ownControl;
    const trailing = ownKind === 'toggle' && kind !== 'setting' ? (readOnlyReason ? <span className="ds-text-p-xs text-text-tertiary">{readOnlyReason}</span> : toggle) : ownTrailing;
    const readOnly = !!readOnlyReason;
    const editable = !!editor && !disabled && !readOnly;
    const [own, setOwn] = useState(startEditing && editable);
    const editing = editable && (controlled ?? own);
    const setEditing = (next: boolean) => {
        if (controlled === undefined)
            setOwn(next);
        onEditingChange?.(next);
    };
    const row = useRef<HTMLDivElement>(null);
    const labelId = useId();
    const text = labelText(label);
    const empty = value === undefined || value === null || value === '';
    const shownValue = empty ? undefined : shownText(value);
    const sealed = useFieldSealed(ai, { label: text });
    const aiBinding = useAiPrimitive<HTMLDivElement>(editor && !trailing
        ? {
            primitive: 'button',
            type: 'field-row',
            label: text,
            disabled,
            ...(shownValue ? { state: { value: textValue(shownValue) } } : {}),
            onInvoke: () => {
                if (editable)
                    setEditing(true);
            },
        }
        : { primitive: 'copyable', type: 'field-row', label: text, text: shownValue }, sealedHint(ai, sealed, editor && !trailing ? { invoke: 'edit', effect: 'view', description: `Edit ${text}` } : undefined));
    const rowRef = useMergedRef(row, aiRef(aiBinding));
    useEffect(() => {
        if (!editing)
            return;
        row.current
            ?.querySelector<HTMLElement>('[data-field-editor] input, [data-field-editor] textarea, [data-field-editor] button, [data-field-editor] [tabindex]')
            ?.focus({ preventScroll: true });
    }, [editing]);
    const close = () => setEditing(false);
    const ownedOpenPopup = (target: EventTarget | null) => {
        if (!(target instanceof Node) || !row.current)
            return false;
        return Array.from(row.current.querySelectorAll<HTMLElement>('[aria-expanded="true"][aria-haspopup][aria-controls]')).some(trigger => {
            const popup = document.getElementById(trigger.getAttribute('aria-controls') ?? '');
            return !!popup?.closest('[data-layer-id]') && (trigger.contains(target) || popup.contains(target));
        });
    };
    const listLook = list ? (list.item ? ITEM_CLASS[list.variant] : list.variant === 'spaced' ? 'bg-transparent' : '') : '';
    const plainList = list?.variant === 'plain';
    const swap = reduced
        ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0, transition: { duration: DURATION.out } } }
        : {
            initial: { opacity: 0, y: 4 },
            animate: { opacity: 1, y: 0, transition: { ...SPRING.snappy, opacity: { duration: DURATION.fade } } },
            exit: { opacity: 0, y: -4, transition: { duration: DURATION.out, ease: 'easeIn' as const } },
        };
    const nameBlock = (label || hint || help || icon) && (<div data-row-part="label" className={cn('flex min-w-0 items-center gap-2.5', layout === 'inline' && 'w-36 shrink-0 self-start pt-0.5', plainList && 'pb-1.5')}>
      {icon && <span className="flex size-4 shrink-0 items-center justify-center text-text-tertiary [&_svg]:size-4">{icon}</span>}
      <div className="flex min-w-0 flex-col">
        {(label || help) && (<span id={labelId} className={cn('flex min-w-0 items-center gap-1', layout === 'stacked' ? 'ds-text-p-xs text-[var(--ds-text-default-tertiary)]' : kind === 'setting' ? 'ds-text-p-sm font-medium text-text-primary' : 'ds-text-p-sm text-text-tertiary')}>
            <span className="min-w-0 break-words">{label}</span>
            {help && <Help topic={text || undefined}>{help}</Help>}
          </span>)}
        {hint && layout !== 'stacked' && <span className="ds-text-p-xs text-text-tertiary">{hint}</span>}
      </div>
    </div>);
    const valueText = cn(layout === 'stacked' ? 'ds-text-p-md' : 'ds-text-p-sm', 'block min-w-0', empty ? 'font-normal' : 'font-medium', wrap ? 'line-clamp-3 whitespace-pre-line break-words' : layout === 'split' ? 'break-words' : 'truncate', empty ? 'text-[var(--ds-text-default-tertiary)]' : disabled ? 'text-[var(--ds-text-default-secondary)]' : 'text-[var(--ds-text-default-primary)]');
    let valueBlock: ReactNode;
    if (kind === 'setting')
        valueBlock = null;
    else if (kind === 'editable' && onCommit && !readOnly)
        valueBlock = (<InlineEdit label={text || 'Value'} value={typeof value === 'string' ? value : ''} onCommit={onCommit} placeholder={placeholder} emptyText={placeholder} readClassName="ds-text-p-sm font-medium text-text-primary" fieldClassName="ds-text-p-sm font-medium"/>);
    else
        valueBlock = (<AutoHeight className="flex-1">
        <AnimatePresence mode="popLayout" initial={false}>
          {editing && editor ? (<motion.div key="editor" data-field-editor className="pt-1" {...swap}>
              <FieldEditorContext.Provider value>{editor(close)}</FieldEditorContext.Provider>
            </motion.div>) : (<motion.span key="value" {...swap} className={valueText}>
              {empty ? (placeholder ?? (layout === 'split' ? '—' : '')) : value}
            </motion.span>)}
        </AnimatePresence>
      </AutoHeight>);
    const more = actions ?? after;
    const pen = editable && !trailing && (<Button intent="ghostGray" size="sm" shape="pill" data-field-pen aria-label={editing ? `Done editing ${text}` : (editLabel ?? `Edit ${text}`)} aria-expanded={editing} onClick={() => setEditing(!editing)} ai={false} iconSize={16} className={cn(editing && 'text-[var(--ds-text-indigo-tertiary)]')} icon={<Swap id={editing ? 'done' : 'edit'} className="flex">
          {editing ? CHECK : PEN}
        </Swap>}/>);
    const right = (<>
      {kind === 'setting' ? (readOnly ? <span className="ds-text-p-xs text-text-tertiary">{readOnlyReason}</span> : control) : !trailingLast && trailing}
      
      {more && !editing && (<span data-row-part="actions" className={cn('flex shrink-0 items-center gap-0.5', actionsOnHover && 'opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover/row:opacity-100 [@media(hover:none)]:opacity-100')}>
          {more}
        </span>)}
      {pen}
      {kind !== 'setting' && trailingLast && trailing}
    </>);
    const shared = {
        ref: rowRef,
        ...aiAnchor(aiBinding.props),
        'data-layer': 'field-row',
        'data-ds-component': 'FieldRow',
        'data-layout': layout,
        'data-kind': kind,
        'data-key': name,
        'data-editing': editing || undefined,
        'data-disabled': disabled || undefined,
        'aria-labelledby': label ? labelId : undefined,
        title: readOnly ? readOnlyReason : undefined,
        onKeyDown: (event: React.KeyboardEvent) => {
            if (editing && event.key === 'Escape' && !event.defaultPrevented && !ownedOpenPopup(event.target)) {
                event.stopPropagation();
                close();
                row.current?.querySelector<HTMLElement>('[data-field-pen]')?.focus();
            }
        },
        onBlur: (event: React.FocusEvent) => {
            if (editing && controlled === undefined && !row.current?.contains(event.relatedTarget as Node | null) && !ownedOpenPopup(event.relatedTarget))
                close();
        },
    };
    if (layout === 'split')
        return (<div {...shared} data-kind={kind ?? 'display'} className={cn('ds-field-row group/row min-w-0', SURFACE_CLASS.row, kind === 'key-value' ? 'px-3 py-2' : 'px-4 py-3', plainList && 'pl-0', listLook, className)}>
        {nameBlock}
        <div data-row-part="value" className="flex min-w-0 items-center gap-2">
          {valueBlock && <div className="flex min-w-0 flex-1">{valueBlock}</div>}
          {right}
        </div>
      </div>);
    return (<div {...shared} className={cn('group/row flex min-w-0 items-center gap-3 py-2 pl-3 pr-1', layout === 'stacked' ? 'min-h-14' : 'min-h-12', 'transition-[box-shadow,background-color] duration-150', editing && 'items-start rounded-[16px] bg-bg-solid-primary', plainList && 'pl-0', listLook, className)}>
      {layout === 'stacked' ? (<div className="flex min-w-0 flex-1 flex-col">
          {nameBlock}
          {valueBlock}
          
          {hint && <span className="ds-text-p-xs pt-0.5 text-text-tertiary">{hint}</span>}
        </div>) : (<div className="flex min-w-0 flex-1 items-center gap-3">
          {nameBlock}
          <div className="flex min-w-0 flex-1">{valueBlock}</div>
        </div>)}
      {right}
    </div>);
}
