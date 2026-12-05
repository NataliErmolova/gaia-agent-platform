'use client';
import { useInFieldEditor } from '../foundations/fieldEditor';
import '../tokens/tokens.css';
import '../tokens/semantic.css';
import { cloneElement, isValidElement, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactElement, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { useAiButton } from '@/components/ui/aiShell';
import { aiAnchor, aiRef, useMergedRef } from '@/components/ui/aiPrimitiveProps';
import { FloatingPortal, useDismiss, useFloating } from '../floating';
import { Collapse, Presence } from '../motion';
import { LayerScope } from '../Layers/LayerStack';
import { Z } from '../Layers/z';
import { SearchField } from '../Input/SearchField';
import { BARE_FIELD_CLASS, BARE_FIELD_ERROR_CLASS } from '../Input/fieldLook';
import { deprecated } from '../vocabulary';
import type { Align, Side } from '../floating';
const PANEL = 'rounded-[var(--ds-radius-6xl)] border border-[color:var(--sys-border)] bg-[var(--sys-surface)] p-1.5 [box-shadow:var(--ds-shadow-drop-lg)] outline-none';
export interface MenuItem {
    value: string;
    label: string;
    icon?: ReactNode;
    description?: string;
    shortcut?: string;
    checked?: boolean;
    danger?: boolean;
    disabled?: boolean;
    ai?: AiHint;
}
export interface MenuGroup {
    label?: string;
    items: MenuItem[];
}
export interface MenuProps {
    trigger: ReactElement<Record<string, unknown>>;
    items?: MenuItem[];
    groups?: MenuGroup[];
    onSelect: (value: string) => void;
    side?: Side;
    align?: Align;
    width?: number;
    keepOpen?: boolean;
}
export function Menu({ trigger, items, groups, onSelect, side = 'bottom', align = 'start', width = 240, keepOpen = false }: MenuProps) {
    const [open, setOpen] = useState(false);
    const anchor = useRef<HTMLElement>(null);
    const { floatingRef, setFloating, style, placement } = useFloating(anchor, open, { side, align });
    const close = useCallback(() => setOpen(false), []);
    const layer = useDismiss(open, close, useMemo(() => [anchor, floatingRef], [floatingRef]));
    const menuId = useId();
    const all: MenuGroup[] = groups ?? [{ items: (items ?? []).filter(i => !i.danger) }, { items: (items ?? []).filter(i => i.danger) }];
    const onKeyDown = (e: React.KeyboardEvent) => {
        const list = Array.from(floatingRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? []);
        const i = list.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            list[(i + 1) % list.length]?.focus();
        }
        else if (e.key === 'ArrowUp') {
            e.preventDefault();
            list[(i - 1 + list.length) % list.length]?.focus();
        }
    };
    const triggerEl = isValidElement(trigger)
        ? cloneElement(trigger, {
            ref: (n: HTMLElement | null) => {
                anchor.current = n;
            },
            onClick: () => setOpen(o => !o),
            'aria-haspopup': 'menu',
            'aria-expanded': open,
            'aria-controls': menuId,
        })
        : trigger;
    return (<>
      {triggerEl}
      <FloatingPortal>
        <Presence show={open} preset="pop" side={placement} ref={setFloating} id={menuId} role="menu" data-ds-component="Menu" {...layer.layerProps} className={PANEL} style={{ ...style, width, zIndex: layer.zIndex }} onKeyDown={onKeyDown}>
          <LayerScope layer={layer}>
            {all
            .filter(g => g.items.length)
            .map((g, gi) => (<div key={gi} className={cn(gi > 0 && 'mt-1.5 border-t border-[color:var(--sys-border)] pt-1.5')}>
                  {g.label && <div className="ds-text-p-xs px-3 pb-1 pt-1.5 font-semibold text-[var(--sys-ink-subtle)]">{g.label}</div>}
                  {g.items.map(it => (<MenuRow key={it.value} item={it} onPick={() => {
                    onSelect(it.value);
                    if (!keepOpen)
                        setOpen(false);
                }}/>))}
                </div>))}
          </LayerScope>
        </Presence>
      </FloatingPortal>
    </>);
}
function MenuRow({ item, onPick }: {
    item: MenuItem;
    onPick: () => void;
}) {
    const ai = useAiButton<HTMLButtonElement>({ ai: item.ai ?? { effect: item.danger ? 'remove' : 'view' }, children: item.label, disabled: item.disabled });
    return (<button type="button" role="menuitem" ref={ai.ref} {...ai.props} disabled={item.disabled} onClick={onPick} className={cn('flex min-h-10 w-full items-center gap-3 rounded-[var(--ds-radius-lg)] px-3 py-2 text-left outline-none transition-colors duration-100 [&_svg]:size-4', 'hover:bg-[var(--ds-bg-states-gray-accent-default)] focus-visible:bg-[var(--ds-bg-states-gray-accent-hover)]', item.danger ? 'text-[var(--ds-text-error-tertiary)]' : 'text-[var(--sys-ink)]', item.disabled && 'cursor-not-allowed text-[var(--sys-ink-faint)] hover:bg-transparent')}>
      {item.icon && <span className={cn('flex shrink-0', !item.danger && 'text-[var(--sys-ink-muted)]')}>{item.icon}</span>}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="ds-text-p-sm truncate font-medium">{item.label}</span>
        {item.description && <span className="ds-text-p-xs truncate text-[var(--sys-ink-subtle)]">{item.description}</span>}
      </span>
      {item.shortcut && <span className="ds-text-p-xs text-[var(--sys-ink-subtle)]">{item.shortcut}</span>}
      {item.checked && (<svg viewBox="0 0 16 16" fill="none" aria-hidden className="text-[var(--sys-accent-text)]">
          <path d="M3 8.5 6.5 12 13 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>)}
    </button>);
}
export interface PopoverProps {
    trigger: ReactElement<Record<string, unknown>>;
    children: ReactNode | ((close: () => void) => ReactNode);
    title?: ReactNode;
    side?: Side;
    align?: Align;
    width?: number;
}
export function Popover({ trigger, children, title, side = 'bottom', align = 'start', width = 320 }: PopoverProps) {
    const [open, setOpen] = useState(false);
    const anchor = useRef<HTMLElement>(null);
    const { floatingRef, setFloating, style, placement } = useFloating(anchor, open, { side, align });
    const close = useCallback(() => setOpen(false), []);
    const layer = useDismiss(open, close, useMemo(() => [anchor, floatingRef], [floatingRef]));
    const triggerEl = cloneElement(trigger, {
        ref: (n: HTMLElement | null) => {
            anchor.current = n;
        },
        onClick: () => setOpen(o => !o),
        'aria-haspopup': 'dialog',
        'aria-expanded': open,
    });
    return (<>
      {triggerEl}
      <FloatingPortal>
        <Presence show={open} preset="pop" side={placement} ref={setFloating} role="dialog" data-ds-component="Popover" {...layer.layerProps} className={cn(PANEL, 'p-0')} style={{ ...style, width, zIndex: layer.zIndex }}>
          <LayerScope layer={layer}>
            {title && <div className="ds-text-p-md px-4 pb-1 pt-3.5 font-semibold text-[var(--sys-ink)]">{title}</div>}
            <div className="p-2">{typeof children === 'function' ? children(close) : children}</div>
          </LayerScope>
        </Presence>
      </FloatingPortal>
    </>);
}
export interface SelectOption {
    value: string;
    label: string;
    icon?: ReactNode;
    description?: string;
    disabled?: boolean;
}
interface SelectBaseProps {
    label?: string;
    'aria-label'?: string;
    options: SelectOption[];
    placeholder?: string;
    description?: ReactNode;
    helperText?: ReactNode;
    error?: boolean | ReactNode;
    disabled?: boolean;
    layout?: 'default' | 'labelInside' | 'pill';
    variant?: 'field' | 'bare';
    background?: 'primary' | 'base';
    searchable?: boolean;
    searchPlaceholder?: string;
    size?: 'field' | 'compact';
    defaultOpen?: boolean;
    portalContainer?: HTMLElement | null;
    saves?: boolean;
    onClear?: () => void;
    clearLabel?: string;
    id?: string;
    className?: string;
    ai?: AiHint;
    ref?: Ref<HTMLButtonElement>;
}
export interface SelectSingleProps extends SelectBaseProps {
    multiple?: false;
    value: string | null;
    onValueChange: (value: string) => void;
}
export interface SelectMultipleProps extends SelectBaseProps {
    multiple: true;
    value: string[];
    onValueChange: (value: string[]) => void;
}
export type SelectProps = SelectSingleProps | SelectMultipleProps;
const SelectCheck = (<svg viewBox="0 0 16 16" fill="none" aria-hidden>
    <path d="M3 8.5 6.5 12 13 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>);
export function Select(props: SelectProps) {
    const { label, 'aria-label': ariaLabel, options, placeholder = 'Select', description, helperText, error, disabled, layout = 'default', variant: variantProp, background = 'primary', searchable = false, searchPlaceholder = 'Search', size = 'field', defaultOpen = false, portalContainer, saves = false, onClear, clearLabel = 'Clear', id, className, ai, ref, } = props;
    const inFieldEditor = useInFieldEditor();
    const variant = variantProp ?? (inFieldEditor ? 'bare' : 'field');
    if (helperText !== undefined)
        deprecated('Select', 'helperText', 'description');
    const multiple = props.multiple === true;
    const values: string[] = props.multiple ? props.value : props.value === null || props.value === undefined ? [] : [props.value];
    const isOn = (v: string) => values.includes(v);
    const [open, setOpen] = useState(defaultOpen);
    const compact = size === 'compact';
    const bare = variant === 'bare' && !compact;
    const [query, setQuery] = useState('');
    useEffect(() => {
        if (!open)
            setQuery('');
        else if (searchable) {
            const frame = requestAnimationFrame(() => {
                if (anchor.current?.getAttribute('aria-expanded') === 'true')
                    floatingRef.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
            });
            return () => cancelAnimationFrame(frame);
        }
    }, [open, searchable]);
    const shown = searchable && query ? options.filter(o => o.label.toLowerCase().includes(query.toLowerCase())) : options;
    const anchor = useRef<HTMLButtonElement>(null);
    const { floatingRef, setFloating, style, placement } = useFloating(anchor, open, { matchWidth: !compact });
    const keyboardFocusFrame = useRef(0);
    const close = useCallback(() => {
        cancelAnimationFrame(keyboardFocusFrame.current);
        setOpen(false);
    }, []);
    const onEscape = useCallback(() => {
        anchor.current?.focus({ preventScroll: true });
        close();
        return true;
    }, [close]);
    const layer = useDismiss(open, close, useMemo(() => [anchor, floatingRef], [floatingRef]), { onEscape });
    const picked = options.filter(o => isOn(o.value));
    const chosen = picked[0] ?? null;
    const display = picked.length ? picked.map(o => o.label).join(', ') : null;
    const name = label ?? ariaLabel ?? placeholder;
    const listId = useId();
    const helpId = useId();
    const aiBinding = useAiPrimitive<HTMLButtonElement>({ primitive: saves ? 'editable' : 'select', label: name, disabled, ...(display ? { children: display } : {}) } as Parameters<typeof useAiPrimitive>[0], ai);
    const btnRef = useMergedRef(useMergedRef(ref, anchor), aiRef(aiBinding));
    const inside = layout === 'labelInside' && !compact && !bare;
    const pill = layout === 'pill' && !compact && !bare;
    const invalid = !!error;
    const errText = typeof error === 'string' || (error && typeof error === 'object') ? error : null;
    const helper = errText ?? description ?? helperText;
    const clearable = !!onClear && picked.length > 0 && !disabled;
    const pick = (o: SelectOption) => {
        if (props.multiple) {
            props.onValueChange(isOn(o.value) ? values.filter(v => v !== o.value) : [...values, o.value]);
            return;
        }
        props.onValueChange(o.value);
        setOpen(false);
        anchor.current?.focus();
    };
    const onKeyDown = (e: React.KeyboardEvent) => {
        if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            setOpen(true);
            cancelAnimationFrame(keyboardFocusFrame.current);
            keyboardFocusFrame.current = requestAnimationFrame(() => {
                if (anchor.current?.getAttribute('aria-expanded') === 'true') {
                    floatingRef.current?.querySelector<HTMLButtonElement>('[aria-selected="true"], [role="option"]')?.focus();
                }
            });
        }
    };
    const onListKey = (e: React.KeyboardEvent) => {
        const list = Array.from(floatingRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]:not([disabled])') ?? []);
        const i = list.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            list[(i + 1) % list.length]?.focus();
        }
        else if (e.key === 'ArrowUp') {
            e.preventDefault();
            list[(i - 1 + list.length) % list.length]?.focus();
        }
    };
    const look = bare
        ? cn(BARE_FIELD_CLASS, 'flex items-center gap-2 text-left', open && 'border-primary-shades-base', invalid && BARE_FIELD_ERROR_CLASS)
        : cn('flex w-full items-center gap-2 border text-left outline-none transition-[border-color,box-shadow] duration-150', compact ? 'h-8 w-auto max-w-full rounded-full pl-3 pr-2' : inside ? 'h-14 rounded-[var(--ds-radius-3xl)] px-4' : pill ? 'h-10 rounded-full pl-4 pr-3' : 'h-10 rounded-[var(--ds-radius-md)] px-3', background === 'primary' ? 'bg-[var(--sys-surface)] border-[color:var(--sys-border-control)]' : 'bg-[var(--sys-surface-sunken)] border-[color:var(--sys-border)]', 'hover:border-[color:var(--sys-border)] hover:[box-shadow:var(--sys-shadow-card)]', (open || undefined) && '!border-[color:var(--ds-stroke-indigo-solid-primary)] ![box-shadow:var(--ds-shadow-focus-primary)]', 'focus-visible:border-[color:var(--ds-stroke-indigo-solid-primary)] focus-visible:[box-shadow:var(--ds-shadow-focus-primary)]', invalid && '!border-[color:var(--ds-stroke-error-solid-primary)] ![box-shadow:var(--ds-shadow-focus-error)]', disabled && 'cursor-not-allowed !border-[color:var(--sys-border-strong)] !bg-transparent !shadow-none');
    return (<div data-ds-component="Select" data-variant={bare ? 'bare' : undefined} className={cn('flex min-w-0 flex-col', className)}>
      <div className={cn('flex min-w-0 flex-col gap-1', compact && 'items-start')}>
        {label !== undefined && !inside && !compact && !pill && <span className="ds-text-p-sm font-medium text-[var(--sys-ink)]">{label}</span>}
        <div className={cn('relative flex min-w-0', compact ? 'max-w-full' : 'w-full')}>
          <button type="button" id={id} ref={btnRef} {...aiAnchor(aiBinding.props)} disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} aria-label={inside ? undefined : name} aria-invalid={invalid || undefined} aria-describedby={helper ? helpId : undefined} onClick={() => setOpen(o => !o)} onKeyDown={onKeyDown} className={cn(look, clearable && (compact ? 'pr-14' : 'pr-16'))}>
            {!multiple && chosen?.icon && <span className="flex shrink-0 text-[var(--sys-ink-subtle)] [&_svg]:size-5">{chosen.icon}</span>}
            <span className="flex min-w-0 flex-1 flex-col">
              {inside && <span className="ds-text-p-xs text-[var(--sys-ink-subtle)]">{label}</span>}
              <span className={cn('truncate', inside ? 'ds-text-p-md' : compact ? 'ds-text-p-xs font-medium' : 'ds-text-p-sm', display ? (disabled ? 'text-[var(--sys-ink-faint)]' : 'text-[var(--sys-ink)]') : bare ? 'text-text-quaternary' : 'text-[var(--sys-ink-subtle)]')}>
                {display ?? placeholder}
              </span>
            </span>
            <svg viewBox="0 0 20 20" fill="none" aria-hidden className={cn('shrink-0 text-[var(--sys-ink-subtle)] transition-transform duration-150', compact ? 'size-4' : 'size-5', open && 'rotate-180')}>
              <path d="M6 8l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
          {onClear && (<Presence show={clearable} preset="grow" className={cn('absolute top-1/2 flex -translate-y-1/2', compact ? 'right-7' : 'right-9')}>
              <button type="button" aria-label={clearLabel} onClick={() => {
                onClear();
                anchor.current?.focus();
            }} className="flex size-6 shrink-0 items-center justify-center rounded-full text-[var(--ds-text-default-tertiary)] outline-none hover:bg-[var(--ds-bg-states-gray-accent-default)] hover:text-[var(--ds-text-default-primary)] focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]">
                <svg viewBox="0 0 12 12" fill="none" aria-hidden className="size-3">
                  <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
                </svg>
              </button>
            </Presence>)}
        </div>
      </div>
      <Collapse open={!!helper}>
        <p id={helpId} className={cn('pt-2 transition-colors duration-150', inside ? 'ds-text-p-xs' : 'ds-text-p-sm', invalid ? 'text-[var(--ds-text-error-tertiary)]' : 'text-[var(--sys-ink-subtle)]')}>
          {helper}
        </p>
      </Collapse>
      <FloatingPortal container={portalContainer}>
        <Presence show={open} preset="pop" side={placement} ref={setFloating} id={listId} role="listbox" aria-label={name} aria-multiselectable={multiple || undefined} {...layer.layerProps} className={cn(PANEL, 'max-h-[320px] overflow-y-auto', compact && 'min-w-48')} style={{ ...style, zIndex: layer.zIndex }} onKeyDown={onListKey}>
            {searchable && (<div className="sticky top-0 z-[1] -mx-1 -mt-1 mb-1 bg-inherit p-1">
                <SearchField size="sm" placeholder={searchPlaceholder} value={query} onValueChange={setQuery} ai={false}/>
              </div>)}
            {searchable && shown.length === 0 && <p className="ds-text-p-sm px-3 py-2 text-[var(--sys-ink-subtle)]">No matches</p>}
            {shown.map(o => (<button key={o.value} type="button" role="option" aria-selected={isOn(o.value)} disabled={o.disabled} onClick={() => pick(o)} className={cn('flex min-h-10 w-full items-center gap-3 rounded-[var(--ds-radius-lg)] px-3 py-2 text-left outline-none [&_svg]:size-4', 'hover:bg-[var(--ds-bg-states-gray-accent-default)] focus-visible:bg-[var(--ds-bg-states-gray-accent-hover)]', isOn(o.value) ? 'text-[var(--sys-accent-text)]' : 'text-[var(--sys-ink)]', o.disabled && 'cursor-not-allowed text-[var(--sys-ink-faint)]')}>
                {o.icon && <span className="flex shrink-0">{o.icon}</span>}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="ds-text-p-sm truncate font-medium">{o.label}</span>
                  {o.description && <span className="ds-text-p-xs truncate text-[var(--sys-ink-subtle)]">{o.description}</span>}
                </span>
                {isOn(o.value) && SelectCheck}
              </button>))}
        </Presence>
      </FloatingPortal>
    </div>);
}
export interface TooltipProps {
    content: ReactNode;
    shortcut?: string;
    side?: Side;
    children: ReactElement<Record<string, unknown>>;
    forceOpen?: boolean;
}
export function Tooltip({ content, shortcut, side = 'top', children, forceOpen }: TooltipProps) {
    const [open, setOpen] = useState(false);
    const [hasOpened, setHasOpened] = useState(false);
    const anchor = useRef<HTMLElement>(null);
    const timer = useRef<number | undefined>(undefined);
    const shown = forceOpen || open;
    useEffect(() => () => window.clearTimeout(timer.current), []);
    const { floatingRef, setFloating, style, placement } = useFloating(anchor, shown, { side, align: 'center', offset: 8 });
    const id = useId();
    const show = (delay: number) => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => { setHasOpened(true); setOpen(true); }, delay);
    };
    const hide = () => {
        window.clearTimeout(timer.current);
        setOpen(false);
    };
    const child = cloneElement(children, {
        ref: (n: HTMLElement | null) => {
            anchor.current = n;
        },
        onPointerEnter: () => show(350),
        onPointerLeave: hide,
        onFocus: () => show(0),
        onBlur: hide,
        'aria-describedby': id,
    });
    return (<>
      {child}
      {(hasOpened || forceOpen) && <FloatingPortal>
        <Presence show={shown} preset="hint" side={placement} ref={setFloating} id={id} role="tooltip" data-ds-component="Tooltip" className="ds-text-p-xs pointer-events-none flex w-max max-w-[min(280px,calc(100vw-24px))] items-start gap-2 rounded-[var(--ds-radius-sm)] bg-[var(--sys-inverse)] px-2.5 py-1.5 font-medium text-[var(--sys-on-inverse)] [box-shadow:var(--ds-shadow-drop-md)]" style={{ ...style, zIndex: Z.tooltip }}>
          
          <span className="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{content}</span>
          {shortcut && <span className="shrink-0 opacity-60">{shortcut}</span>}
        </Presence>
      </FloatingPortal>}
    </>);
}
