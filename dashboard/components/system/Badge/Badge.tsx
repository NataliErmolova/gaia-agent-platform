import '../tokens/tokens.css';
import { cva } from 'class-variance-authority';
import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import type { Minimize } from '../Button/Button';
import { deprecated, toTone, type Tone } from '../vocabulary';

/**
 * design system Badge (Figma: design system > Badges > Badge, Type Accent / Solid / Card x 6 colours x 4 sizes,
 * optional left icon, right icon and label). A static label: it does nothing on click, so it is not
 * described to Assistant as a control; its text is read as part of whatever contains it.
 */
/** The visual treatment: `accent` (soft tint), `solid` (filled), `card` (white chip, coloured text). */
export type BadgeVariant = 'accent' | 'solid' | 'card';
/** @deprecated Use BadgeVariant (`variant`). */
export type BadgeType = BadgeVariant;
/** @deprecated Figma's colour names; use `tone` (see BADGE_TONE_COLOR). */
export type BadgeColor = 'gray' | 'primary' | 'secondary' | 'success' | 'warning' | 'error';
/** `xs` 16px is the count dot on a button's corner (FilterIsland); sm 24, md 28, lg 32, xl 36 are Figma's. */
export type BadgeSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

/**
 * The system tone table (vocabulary.ts Tone) and the Figma badge colour each one draws. Every
 * labelling, feedback and progress component speaks these six tones:
 *   neutral -> gray, accent -> primary (indigo), info -> secondary (blue), success, warning, danger -> error.
 */
export const BADGE_TONE_COLOR: Record<Tone, BadgeColor> = {
  neutral: 'gray',
  accent: 'primary',
  info: 'secondary',
  success: 'success',
  warning: 'warning',
  danger: 'error',
};

const COLOR = {
  // The tone's tint over the opaque surface: the same look on a card, readable over a photo (owner, 2026-12-01).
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
    // Figma: sm 24 / md 28 / lg 32 / xl 36.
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
  /** Visual treatment. Default `accent`. */
  variant?: BadgeVariant;
  /** What the colour means. Default `neutral`. */
  tone?: Tone;
  /** @deprecated Use `variant`. */
  type?: BadgeType;
  /** @deprecated Use `tone` (gray -> neutral, primary -> accent, secondary -> info, error -> danger). */
  color?: BadgeColor;
  size?: BadgeSize;
  iconLeft?: ReactNode;
  iconRight?: ReactNode;
  /**
   * The minimized version: `phone` below 768px, `always`, `never` (default). With `shortLabel` the
   * short text replaces the label ("3 selected" → "3"); otherwise, with an `iconLeft`, only the icon
   * shows. The full label stays readable for screen readers either way.
   */
  minimize?: Minimize;
  /** The text shown when minimized (a count, an abbreviation). */
  shortLabel?: ReactNode;
  /** A round badge holding only this icon (Figma: "Show label" off). Give it an `aria-label`. */
  icon?: ReactNode;
  ref?: Ref<HTMLSpanElement>;
}

export function Badge({
  variant: ownVariant,
  tone: ownTone,
  type,
  color: ownColor,
  size = 'sm',
  iconLeft,
  iconRight,
  icon,
  minimize = 'never',
  shortLabel,
  className,
  children,
  ref,
  ...rest
}: BadgeProps) {
  if (type !== undefined) deprecated('Badge', 'type', 'variant');
  if (ownColor !== undefined) deprecated('Badge', 'color', 'tone');
  const variant: BadgeVariant = ownVariant ?? type ?? 'accent';
  const color: BadgeColor = ownTone !== undefined ? BADGE_TONE_COLOR[toTone(ownTone)] : ownColor ?? 'gray';
  const iconOnly = icon !== undefined && children === undefined;
  const minimizable = minimize !== 'never' && !iconOnly && children !== undefined && (shortLabel !== undefined || iconLeft !== undefined);
  return (
    <span
      ref={ref}
      data-ds-component="Badge"
      data-minimize={minimizable ? minimize : undefined}
      data-has-short={minimizable && shortLabel !== undefined ? '' : undefined}
      className={cn(badge({ type: variant, size, iconOnly }), COLOR[variant][color], className)}
      {...rest}
    >
      {iconLeft && <span className="flex shrink-0">{iconLeft}</span>}
      {iconOnly ? <span className="flex shrink-0">{icon}</span> : children !== undefined && <span data-ds-label="" className="min-w-0 truncate">{children}</span>}
      {minimizable && shortLabel !== undefined && <span data-ds-short="" aria-hidden className="min-w-0 truncate">{shortLabel}</span>}
      {iconRight && <span data-ds-trailing={minimizable ? '' : undefined} className="flex shrink-0">{iconRight}</span>}
    </span>
  );
}
