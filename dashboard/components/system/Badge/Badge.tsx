import '../tokens/tokens.css';
import { cva } from 'class-variance-authority';
import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import type { Minimize } from '../Button/Button';
import { deprecated, toTone, type Tone } from '../vocabulary';
export type BadgeVariant = 'accent' | 'solid' | 'card';
export type BadgeType = BadgeVariant;
export type BadgeColor = 'gray' | 'primary' | 'secondary' | 'success' | 'warning' | 'error';
export type BadgeSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export const BADGE_TONE_COLOR: Record<Tone, BadgeColor> = {
    neutral: 'gray',
    accent: 'primary',
    info: 'secondary',
    success: 'success',
    warning: 'warning',
    danger: 'error',
};
const COLOR = {
    accent: {
        gray: 'bg-[var(--ds-bg-surface-default-1)] [background-image:linear-gradient(var(--ds-bg-states-gray-accent-default),var(--ds-bg-states-gray-accent-default))] text-[var(--ds-text-default-secondary)]',
        primary: 'bg-[var(--ds-bg-surface-default-1)] [background-image:linear-gradient(var(--ds-bg-states-indigo-accent-default),var(--ds-bg-states-indigo-accent-default))] text-[var(--ds-text-indigo-tertiary)]',
        secondary: 'bg-[var(--ds-bg-surface-default-1)] [background-image:linear-gradient(var(--ds-bg-states-blue-accent-default),var(--ds-bg-states-blue-accent-default))] text-[var(--ds-text-blue-tertiary)]',
        success: 'bg-[var(--ds-bg-surface-default-1)] [background-image:linear-gradient(var(--ds-bg-states-success-accent-default),var(--ds-bg-states-success-accent-default))] text-[var(--ds-text-success-secondary)]',
        warning: 'bg-[var(--ds-bg-surface-default-1)] [background-image:linear-gradient(var(--ds-bg-states-warning-accent-default),var(--ds-bg-states-warning-accent-default))] text-[var(--ds-text-warning-secondary)]',
        error: 'bg-[var(--ds-bg-surface-default-1)] [background-image:linear-gradient(var(--ds-bg-states-error-accent-default),var(--ds-bg-states-error-accent-default))] text-[var(--ds-text-error-tertiary)]',
    },
    solid: {
        gray: 'bg-[var(--ds-bg-states-gray-solid-default)] text-[var(--ds-text-inverse-primary)]',
        primary: 'bg-[var(--ds-bg-states-indigo-solid-default)] text-[var(--ds-text-oncolor-primary)]',
        secondary: 'bg-[var(--ds-bg-states-blue-solid-default)] text-[var(--ds-text-oncolor-primary)]',
        success: 'bg-[var(--ds-bg-states-success-solid-default)] text-[var(--ds-text-oncolor-primary)]',
        warning: 'bg-[var(--ds-bg-states-warning-solid-default)] text-[var(--ds-text-oncolor-primary)]',
        error: 'bg-[var(--ds-bg-states-error-solid-default)] text-[var(--ds-text-oncolor-primary)]',
    },
    card: {
        gray: 'text-[var(--ds-text-default-secondary)]',
        primary: 'text-[var(--ds-text-indigo-secondary)]',
        secondary: 'text-[var(--ds-text-blue-secondary)]',
        success: 'text-[var(--ds-text-success-secondary)]',
        warning: 'text-[var(--ds-text-warning-secondary)]',
        error: 'text-[var(--ds-text-error-secondary)]',
    },
} as const;
const badge = cva('inline-flex w-fit max-w-full shrink-0 items-center justify-center whitespace-nowrap rounded-full font-medium', {
    variants: {
        type: {
            accent: '',
            solid: '',
            card: 'bg-[var(--ds-bg-surface-default-1)] [box-shadow:var(--sys-shadow-card)]',
        },
        size: {
            xs: 'h-4 min-w-4 px-1 gap-1 text-[10px] leading-4 tracking-normal [&_svg]:size-3',
            sm: 'h-6 min-w-6 px-2 gap-1 ds-text-p-xs [&_svg]:size-3',
            md: 'h-7 min-w-7 px-2.5 gap-1.5 ds-text-p-sm [&_svg]:size-3.5',
            lg: 'h-8 min-w-8 px-3 gap-2 ds-text-p-sm [&_svg]:size-4',
            xl: 'h-9 min-w-9 px-4 gap-2 ds-text-p-sm [&_svg]:size-4',
        },
        iconOnly: { true: 'px-0 aspect-square', false: '' },
    },
    defaultVariants: { type: 'accent', size: 'sm', iconOnly: false },
});
export interface BadgeProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'color'> {
    variant?: BadgeVariant;
    tone?: Tone;
    type?: BadgeType;
    color?: BadgeColor;
    size?: BadgeSize;
    iconLeft?: ReactNode;
    iconRight?: ReactNode;
    minimize?: Minimize;
    shortLabel?: ReactNode;
    icon?: ReactNode;
    ref?: Ref<HTMLSpanElement>;
}
export function Badge({ variant: ownVariant, tone: ownTone, type, color: ownColor, size = 'sm', iconLeft, iconRight, icon, minimize = 'never', shortLabel, className, children, ref, ...rest }: BadgeProps) {
    if (type !== undefined)
        deprecated('Badge', 'type', 'variant');
    if (ownColor !== undefined)
        deprecated('Badge', 'color', 'tone');
    const variant: BadgeVariant = ownVariant ?? type ?? 'accent';
    const color: BadgeColor = ownTone !== undefined ? BADGE_TONE_COLOR[toTone(ownTone)] : ownColor ?? 'gray';
    const iconOnly = icon !== undefined && children === undefined;
    const minimizable = minimize !== 'never' && !iconOnly && children !== undefined && (shortLabel !== undefined || iconLeft !== undefined);
    return (<span ref={ref} data-ds-component="Badge" data-minimize={minimizable ? minimize : undefined} data-has-short={minimizable && shortLabel !== undefined ? '' : undefined} className={cn(badge({ type: variant, size, iconOnly }), COLOR[variant][color], className)} {...rest}>
      {iconLeft && <span className="flex shrink-0">{iconLeft}</span>}
      {iconOnly ? <span className="flex shrink-0">{icon}</span> : children !== undefined && <span data-ds-label="" className="min-w-0 truncate">{children}</span>}
      {minimizable && shortLabel !== undefined && <span data-ds-short="" aria-hidden className="min-w-0 truncate">{shortLabel}</span>}
      {iconRight && <span data-ds-trailing={minimizable ? '' : undefined} className="flex shrink-0">{iconRight}</span>}
    </span>);
}
