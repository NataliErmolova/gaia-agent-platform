'use client';
import '../tokens/tokens.css';
import { cva } from 'class-variance-authority';
import type { ButtonHTMLAttributes, CSSProperties, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { Presence } from '../motion';
import type { AiHint } from '@/lib/ai';
import { useAiButton, useMergedRef } from '@/components/ui/aiShell';
export type ButtonIntent = 'filledPrimary' | 'filledDark' | 'accentPrimary' | 'accentGray' | 'white' | 'surface' | 'ghostPrimary' | 'ghostGray' | 'link' | 'outline' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';
export type ButtonTone = 'neutral' | 'danger';
export type ButtonIconSize = 12 | 14 | 16 | 20 | 24 | 28;
export type ButtonShape = 'rectangle' | 'pill';
export type Minimize = 'never' | 'phone' | 'always';
const SURFACE_BUTTON = '[--b-bg:var(--ds-bg-surface-default-1)] [--b-border:var(--ds-stroke-default-accent-tertiary)] [--b-shadow:var(--sys-shadow-control)] [--b-shadow-hover:var(--sys-shadow-raised)] [--b-shadow-focus:var(--ds-shadow-focus-gray)] [--b-border-focus:transparent]';
const button = cva([
    'relative inline-flex shrink-0 items-center justify-center whitespace-nowrap border font-medium',
    'transition-[background-color,box-shadow,color,border-color,transform] duration-150 ease-out',
    'cursor-pointer select-none focus-visible:outline-none active:scale-[0.97]',
    'bg-[var(--b-bg,transparent)] text-[var(--b-fg)] border-[var(--b-border,transparent)] [box-shadow:var(--b-shadow,none)]',
    'hover:bg-[var(--b-bg-hover,var(--b-bg,transparent))] hover:text-[var(--b-fg-hover,var(--b-fg))] hover:[box-shadow:var(--b-shadow-hover,var(--b-shadow,none))]',
    'data-[preview=hover]:bg-[var(--b-bg-hover,var(--b-bg,transparent))] data-[preview=hover]:text-[var(--b-fg-hover,var(--b-fg))] data-[preview=hover]:[box-shadow:var(--b-shadow-hover,var(--b-shadow,none))]',
    'active:bg-[var(--b-bg-focus,var(--b-bg,transparent))] active:[box-shadow:var(--b-shadow-focus,var(--b-shadow,none))] active:border-[var(--b-border-focus,var(--b-border,transparent))]',
    'focus-visible:bg-[var(--b-bg-focus,var(--b-bg,transparent))] focus-visible:[box-shadow:var(--b-shadow-focus,var(--b-shadow,none))] focus-visible:border-[var(--b-border-focus,var(--b-border,transparent))]',
    'data-[preview=focus]:bg-[var(--b-bg-focus,var(--b-bg,transparent))] data-[preview=focus]:[box-shadow:var(--b-shadow-focus,var(--b-shadow,none))] data-[preview=focus]:border-[var(--b-border-focus,var(--b-border,transparent))]',
    '[--b-bg-disabled:var(--ds-bg-states-disabled-disabled)] [--b-border-disabled:var(--ds-stroke-default-accent-tertiary)] [--b-shadow-disabled:var(--ds-shadow-inset-black)]',
    'disabled:cursor-not-allowed disabled:active:scale-100 disabled:bg-[var(--b-bg-disabled)] disabled:border-[var(--b-border-disabled)] disabled:[box-shadow:var(--b-shadow-disabled)] disabled:text-[var(--ds-text-default-quaternary)]',
    'data-[loading=true]:cursor-progress data-[loading=true]:active:scale-100 data-[loading=true]:[box-shadow:var(--ds-shadow-inset-black)]',
], {
    variants: {
        intent: {
            filledPrimary: '[--b-bg:var(--ds-bg-states-indigo-solid-default)] [--b-bg-hover:var(--ds-bg-states-indigo-solid-hover)] [--b-bg-focus:var(--ds-bg-states-indigo-solid-focus)] [--b-fg:var(--ds-text-oncolor-primary)] [--b-shadow:var(--sys-shadow-control)] [--b-shadow-hover:var(--sys-shadow-raised)] [--b-shadow-focus:var(--ds-shadow-focus-primary)]',
            filledDark: '[--b-bg:var(--ds-bg-states-gray-solid-default)] [--b-bg-hover:var(--ds-bg-states-gray-solid-hover)] [--b-bg-focus:var(--ds-bg-states-gray-solid-focus)] [--b-fg:var(--ds-text-inverse-primary)] [--b-shadow:var(--sys-shadow-control)] [--b-shadow-hover:var(--sys-shadow-raised)] [--b-shadow-focus:var(--ds-shadow-focus-gray)]',
            accentPrimary: '[--b-bg:var(--ds-bg-states-indigo-accent-default)] [--b-bg-hover:var(--ds-bg-states-indigo-accent-hover)] [--b-bg-focus:var(--ds-bg-states-indigo-accent-focus)] [--b-fg:var(--ds-text-indigo-tertiary)]',
            accentGray: '[--b-bg:var(--ds-bg-states-gray-accent-default)] [--b-bg-hover:var(--ds-bg-states-gray-accent-hover)] [--b-bg-focus:var(--ds-bg-states-gray-accent-focus)] [--b-fg:var(--ds-text-default-secondary)]',
            white: [SURFACE_BUTTON, '[--b-fg:var(--ds-text-default-secondary)]'],
            surface: [SURFACE_BUTTON, '[--b-fg:var(--ds-text-ink-strong)]'],
            ghostPrimary: '[--b-fg:var(--ds-text-indigo-tertiary)] [--b-bg-hover:var(--ds-bg-states-indigo-accent-default)] [--b-bg-focus:var(--ds-bg-states-indigo-accent-focus)] [--b-bg-disabled:transparent] [--b-border-disabled:transparent] [--b-shadow-disabled:none]',
            ghostGray: '[--b-fg:var(--ds-text-default-secondary)] [--b-bg-hover:var(--ds-bg-states-gray-accent-default)] [--b-bg-focus:var(--ds-bg-states-gray-accent-focus)] [--b-bg-disabled:transparent] [--b-border-disabled:transparent] [--b-shadow-disabled:none]',
            link: [
                '[--b-fg:var(--ds-text-indigo-tertiary)] [--b-fg-hover:var(--ds-text-indigo-secondary)] [--b-bg-disabled:transparent] [--b-border-disabled:transparent] [--b-shadow-disabled:none]',
                '!h-auto !min-w-0 !p-0 !rounded-none active:scale-100 hover:underline focus-visible:underline data-[preview=hover]:underline data-[preview=focus]:underline disabled:no-underline',
            ],
            outline: '[--b-border:var(--ds-stroke-indigo-solid-secondary)] [--b-fg:var(--ds-text-indigo-tertiary)] [--b-bg-hover:var(--ds-bg-states-indigo-accent-default)] [--b-bg-focus:var(--ds-bg-states-indigo-accent-focus)] [--b-shadow-focus:var(--ds-shadow-focus-primary)]',
            destructive: '[--b-bg:var(--ds-bg-states-error-solid-default)] [--b-bg-hover:var(--ds-bg-states-error-solid-hover)] [--b-bg-focus:var(--ds-bg-states-error-solid-focus)] [--b-fg:var(--ds-text-oncolor-primary)] [--b-shadow:var(--sys-shadow-control)] [--b-shadow-hover:var(--sys-shadow-raised)] [--b-shadow-focus:var(--ds-shadow-focus-error)]',
        },
        size: {
            sm: 'h-8 min-w-8 px-3 gap-2 rounded-[var(--ds-radius-xs)] ds-text-p-sm [&_svg]:size-3.5',
            md: 'h-10 min-w-10 px-4 gap-2 rounded-[var(--ds-radius-md)] ds-text-p-sm [&_svg]:size-[18px]',
            lg: 'h-12 min-w-12 px-5 gap-3 rounded-[var(--ds-radius-xl)] ds-text-p-md [&_svg]:size-5',
            xl: 'h-14 min-w-14 px-7 gap-3 rounded-[var(--ds-radius-3xl)] ds-text-p-lg font-semibold [&_svg]:size-6',
        },
        shape: { rectangle: '', pill: '!rounded-full' },
        iconOnly: { true: '!px-0 aspect-square', false: '' },
    },
    defaultVariants: { intent: 'filledPrimary', size: 'md', shape: 'rectangle', iconOnly: false },
});
const DANGER: Partial<Record<ButtonIntent, string>> = {
    white: '[--b-fg:var(--ds-color-red-base)]',
    surface: '[--b-fg:var(--ds-color-red-base)]',
    ghostGray: '[--b-fg:var(--ds-color-red-base)] [--b-bg-hover:var(--ds-color-red-fill-quaternary)] [--b-bg-focus:var(--ds-color-red-fill-tertiary)]',
    ghostPrimary: '[--b-fg:var(--ds-color-red-base)] [--b-bg-hover:var(--ds-color-red-fill-quaternary)] [--b-bg-focus:var(--ds-color-red-fill-tertiary)]',
    accentGray: '[--b-fg:var(--ds-color-red-base)] [--b-bg-hover:var(--ds-color-red-fill-quaternary)] [--b-bg-focus:var(--ds-color-red-fill-tertiary)]',
    accentPrimary: '[--b-fg:var(--ds-color-red-base)] [--b-bg:var(--ds-color-red-fill-quaternary)] [--b-bg-hover:var(--ds-color-red-fill-tertiary)] [--b-bg-focus:var(--ds-color-red-fill-secondary)]',
    outline: '[--b-fg:var(--ds-color-red-base)] [--b-border:var(--ds-color-red-base)] [--b-bg-hover:var(--ds-color-red-fill-quaternary)] [--b-bg-focus:var(--ds-color-red-fill-tertiary)] [--b-shadow-focus:var(--ds-shadow-focus-error)]',
    link: '[--b-fg:var(--ds-color-red-base)] [--b-fg-hover:var(--ds-color-red-minus12)]',
};
const FILLED: readonly ButtonIntent[] = ['filledPrimary', 'filledDark', 'destructive'];
const ICON_SIZE: Record<ButtonIconSize, string> = {
    12: '[&_svg]:size-3',
    14: '[&_svg]:size-3.5',
    16: '[&_svg]:size-4',
    20: '[&_svg]:size-5',
    24: '[&_svg]:size-6',
    28: '[&_svg]:size-7',
};
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    intent?: ButtonIntent;
    size?: ButtonSize;
    shape?: ButtonShape;
    tone?: ButtonTone;
    emphasis?: 'normal' | 'quiet';
    fullWidth?: boolean;
    iconSize?: ButtonIconSize;
    shortLabel?: string;
    iconLeft?: ReactNode;
    iconRight?: ReactNode;
    icon?: ReactNode;
    loading?: boolean | 'icon';
    customHeight?: number;
    minimize?: Minimize;
    ai?: AiHint;
    ref?: Ref<HTMLButtonElement>;
}
export function Button({ intent = 'filledPrimary', size = 'md', shape = 'rectangle', tone = 'neutral', emphasis = 'normal', fullWidth = false, iconSize, shortLabel, iconLeft, iconRight, icon, loading = false, customHeight, minimize = 'never', ai, className, style, children, disabled, type = 'button', ref, ...rest }: ButtonProps) {
    const iconOnly = icon !== undefined && children === undefined;
    const minimizable = minimize !== 'never' && !iconOnly && children !== undefined && (iconLeft !== undefined || iconRight !== undefined);
    const isDisabled = !!disabled;
    const busy = loading !== false;
    const spinner = loading === true;
    const look: ButtonIntent = tone === 'danger' && FILLED.includes(intent) ? 'destructive' : intent;
    const hint = ai ?? (rest.id !== undefined ? false : undefined);
    const aiButton = useAiButton<HTMLButtonElement>({
        ai: hint,
        ariaLabel: rest['aria-label'],
        title: rest.title,
        children,
        disabled: isDisabled || busy,
        busy,
        onFocus: rest.onFocus,
    });
    const mergedRef = useMergedRef(ref, aiButton.ref);
    const sized: CSSProperties | undefined = customHeight !== undefined
        ? { height: customHeight, minWidth: customHeight, ...(iconOnly ? { width: customHeight } : {}) }
        : undefined;
    return (<button type={type} data-ds-component="Button" data-loading={spinner || undefined} data-minimize={minimizable ? minimize : undefined} title={rest.title ?? (minimizable && typeof children === 'string' ? children : undefined)} aria-busy={busy || undefined} aria-disabled={loading === 'icon' || undefined} aria-label={shortLabel && typeof children === 'string' ? children : undefined} className={cn(button({ intent: look, size, shape, iconOnly }), tone === 'danger' && DANGER[look], iconSize !== undefined && ICON_SIZE[iconSize], fullWidth && 'w-full', emphasis === 'quiet' && 'opacity-60 hover:opacity-100 focus-visible:opacity-100 transition-[background-color,box-shadow,color,border-color,transform,opacity]', className)} style={sized ? { ...sized, ...style } : style} ref={mergedRef} {...rest} {...aiButton.props} disabled={isDisabled} onClick={busy ? event => event.preventDefault() : rest.onClick}>
      
      <span className={cn('contents [&>*]:transition-opacity [&>*]:duration-150', spinner && '[&>*]:opacity-0')}>
        {iconLeft && <span className={cn('flex shrink-0', loading === 'icon' && 'motion-safe:animate-spin')}>{iconLeft}</span>}
        {iconOnly ? (<span className={cn('flex shrink-0', loading === 'icon' && 'motion-safe:animate-spin')}>{icon}</span>) : (children !== undefined && (<span data-ds-label="" className="truncate">
              {shortLabel ? (<>
                  <span className="sm-layout:hidden">{shortLabel}</span>
                  <span className="hidden sm-layout:inline">{children}</span>
                </>) : (children)}
            </span>))}
        
        {iconRight && <span data-ds-trailing={iconLeft !== undefined ? '' : undefined} className="flex shrink-0">{iconRight}</span>}
      </span>
      <Presence show={spinner} preset="fade" aria-hidden className="absolute inset-0 flex items-center justify-center">
        <Spinner />
      </Presence>
    </button>);
}
function Spinner() {
    return (<span className="block size-[14px] animate-spin rounded-full border-2 border-current border-r-transparent opacity-80"/>);
}
