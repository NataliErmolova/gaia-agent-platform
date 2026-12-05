'use client';

import '../tokens/tokens.css';
import { cva } from 'class-variance-authority';
import type { ButtonHTMLAttributes, CSSProperties, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { Presence } from '../motion';
import type { AiHint } from '@/lib/ai';
import { useAiButton, useMergedRef } from '@/components/ui/aiShell';

/**
 * design system Button (Figma: design system > Buttons > Button, 9 types x 4 sizes x 2 shapes x icon only,
 * states Default / Hover / Focused / Disabled / Loading).
 *
 * Each type only sets colour variables (--b-*); the shared base turns them into the states, so every
 * type behaves the same way. `data-preview="hover" | "focus"` pins a state for the preview page
 * (/dev/system); it changes nothing else. `destructive` is not in Figma yet: DS red on the same
 * structure, so Delete-style buttons still read as dangerous until a design exists.
 *
 * Vocabulary (see Button.contract.ts):
 *   intent       the look (filledPrimary ... destructive). `link` is the text link: use it for every
 *                inline "Open", "Learn more", never a raw <a>/<button> with link classes.
 *   tone         meaning on top of the look: `danger` turns a quiet intent (white, ghost, accent,
 *                outline, link) red: red label and glyph, a red wash on hover for the bare ones. On a
 *                filled intent it is `destructive`. `intent="destructive"` stays the filled red.
 *   icon         icon-only (square, or round with shape="pill"); `iconLeft` / `iconRight` sit beside
 *                the label.
 *   loading      busy: `true` swaps the content for a spinner (the button keeps its size); `'icon'`
 *                keeps the colour and the label and turns the leading icon (a sync that is running).
 *                Either way a press does nothing.
 */
export type ButtonIntent =
  | 'filledPrimary'
  | 'filledDark'
  | 'accentPrimary'
  | 'accentGray'
  | 'white'
  | 'surface'
  | 'ghostPrimary'
  | 'ghostGray'
  | 'link'
  | 'outline'
  | 'destructive';

export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl';
/** Meaning on top of the intent (vocabulary `tone`): only `danger` changes anything. */
export type ButtonTone = 'neutral' | 'danger';
/** Glyph size in px. Left out: the size's own (sm 16, md 18, lg 20, xl 24). 12 and 14 suit a hand-drawn close or chevron. */
export type ButtonIconSize = 12 | 14 | 16 | 20 | 24 | 28;
export type ButtonShape = 'rectangle' | 'pill';
/** A control's minimized (phone) version: `phone` below 768px, `always`, or `never`. */
export type Minimize = 'never' | 'phone' | 'always';

const SURFACE_BUTTON = '[--b-bg:var(--ds-bg-surface-default-1)] [--b-border:var(--ds-stroke-default-accent-tertiary)] [--b-shadow:var(--sys-shadow-control)] [--b-shadow-hover:var(--sys-shadow-raised)] [--b-shadow-focus:var(--ds-shadow-focus-gray)] [--b-border-focus:transparent]';

const button = cva(
  [
    'relative inline-flex shrink-0 items-center justify-center whitespace-nowrap border font-medium',
    'transition-[background-color,box-shadow,color,border-color,transform] duration-150 ease-out',
    'cursor-pointer select-none focus-visible:outline-none active:scale-[0.97]',
    // Default
    'bg-[var(--b-bg,transparent)] text-[var(--b-fg)] border-[var(--b-border,transparent)] [box-shadow:var(--b-shadow,none)]',
    // Hover (also pinned by data-preview=hover)
    'hover:bg-[var(--b-bg-hover,var(--b-bg,transparent))] hover:text-[var(--b-fg-hover,var(--b-fg))] hover:[box-shadow:var(--b-shadow-hover,var(--b-shadow,none))]',
    'data-[preview=hover]:bg-[var(--b-bg-hover,var(--b-bg,transparent))] data-[preview=hover]:text-[var(--b-fg-hover,var(--b-fg))] data-[preview=hover]:[box-shadow:var(--b-shadow-hover,var(--b-shadow,none))]',
    // Pressed / keyboard focus (Figma "Focused"; also pinned by data-preview=focus)
    'active:bg-[var(--b-bg-focus,var(--b-bg,transparent))] active:[box-shadow:var(--b-shadow-focus,var(--b-shadow,none))] active:border-[var(--b-border-focus,var(--b-border,transparent))]',
    'focus-visible:bg-[var(--b-bg-focus,var(--b-bg,transparent))] focus-visible:[box-shadow:var(--b-shadow-focus,var(--b-shadow,none))] focus-visible:border-[var(--b-border-focus,var(--b-border,transparent))]',
    'data-[preview=focus]:bg-[var(--b-bg-focus,var(--b-bg,transparent))] data-[preview=focus]:[box-shadow:var(--b-shadow-focus,var(--b-shadow,none))] data-[preview=focus]:border-[var(--b-border-focus,var(--b-border,transparent))]',
    // Disabled: one look for every boxed type; ghost and link override the variables to stay bare.
    '[--b-bg-disabled:var(--ds-bg-states-disabled-disabled)] [--b-border-disabled:var(--ds-stroke-default-accent-tertiary)] [--b-shadow-disabled:var(--ds-shadow-inset-black)]',
    'disabled:cursor-not-allowed disabled:active:scale-100 disabled:bg-[var(--b-bg-disabled)] disabled:border-[var(--b-border-disabled)] disabled:[box-shadow:var(--b-shadow-disabled)] disabled:text-[var(--ds-text-default-quaternary)]',
    // Loading (Figma: same fill, a darker edge and an inset shadow, content replaced by a spinner)
    'data-[loading=true]:cursor-progress data-[loading=true]:active:scale-100 data-[loading=true]:[box-shadow:var(--ds-shadow-inset-black)]',
  ],
  {
    variants: {
      intent: {
        filledPrimary:
          '[--b-bg:var(--ds-bg-states-indigo-solid-default)] [--b-bg-hover:var(--ds-bg-states-indigo-solid-hover)] [--b-bg-focus:var(--ds-bg-states-indigo-solid-focus)] [--b-fg:var(--ds-text-oncolor-primary)] [--b-shadow:var(--sys-shadow-control)] [--b-shadow-hover:var(--sys-shadow-raised)] [--b-shadow-focus:var(--ds-shadow-focus-primary)]',
        filledDark:
          '[--b-bg:var(--ds-bg-states-gray-solid-default)] [--b-bg-hover:var(--ds-bg-states-gray-solid-hover)] [--b-bg-focus:var(--ds-bg-states-gray-solid-focus)] [--b-fg:var(--ds-text-inverse-primary)] [--b-shadow:var(--sys-shadow-control)] [--b-shadow-hover:var(--sys-shadow-raised)] [--b-shadow-focus:var(--ds-shadow-focus-gray)]',
        accentPrimary:
          '[--b-bg:var(--ds-bg-states-indigo-accent-default)] [--b-bg-hover:var(--ds-bg-states-indigo-accent-hover)] [--b-bg-focus:var(--ds-bg-states-indigo-accent-focus)] [--b-fg:var(--ds-text-indigo-tertiary)]',
        accentGray:
          '[--b-bg:var(--ds-bg-states-gray-accent-default)] [--b-bg-hover:var(--ds-bg-states-gray-accent-hover)] [--b-bg-focus:var(--ds-bg-states-gray-accent-focus)] [--b-fg:var(--ds-text-default-secondary)]',
        white: [SURFACE_BUTTON, '[--b-fg:var(--ds-text-default-secondary)]'],
        surface: [SURFACE_BUTTON, '[--b-fg:var(--ds-text-ink-strong)]'],
        ghostPrimary:
          '[--b-fg:var(--ds-text-indigo-tertiary)] [--b-bg-hover:var(--ds-bg-states-indigo-accent-default)] [--b-bg-focus:var(--ds-bg-states-indigo-accent-focus)] [--b-bg-disabled:transparent] [--b-border-disabled:transparent] [--b-shadow-disabled:none]',
        ghostGray:
          '[--b-fg:var(--ds-text-default-secondary)] [--b-bg-hover:var(--ds-bg-states-gray-accent-default)] [--b-bg-focus:var(--ds-bg-states-gray-accent-focus)] [--b-bg-disabled:transparent] [--b-border-disabled:transparent] [--b-shadow-disabled:none]',
        link: [
          '[--b-fg:var(--ds-text-indigo-tertiary)] [--b-fg-hover:var(--ds-text-indigo-secondary)] [--b-bg-disabled:transparent] [--b-border-disabled:transparent] [--b-shadow-disabled:none]',
          '!h-auto !min-w-0 !p-0 !rounded-none active:scale-100 hover:underline focus-visible:underline data-[preview=hover]:underline data-[preview=focus]:underline disabled:no-underline',
        ],
        outline:
          '[--b-border:var(--ds-stroke-indigo-solid-secondary)] [--b-fg:var(--ds-text-indigo-tertiary)] [--b-bg-hover:var(--ds-bg-states-indigo-accent-default)] [--b-bg-focus:var(--ds-bg-states-indigo-accent-focus)] [--b-shadow-focus:var(--ds-shadow-focus-primary)]',
        destructive:
          '[--b-bg:var(--ds-bg-states-error-solid-default)] [--b-bg-hover:var(--ds-bg-states-error-solid-hover)] [--b-bg-focus:var(--ds-bg-states-error-solid-focus)] [--b-fg:var(--ds-text-oncolor-primary)] [--b-shadow:var(--sys-shadow-control)] [--b-shadow-hover:var(--sys-shadow-raised)] [--b-shadow-focus:var(--ds-shadow-focus-error)]',
      },
      // Figma: sm 32 / md 40 / lg 48 / xl 56, each with its own padding, gap, radius and type. Glyphs stay
      // half the button or less (owner, 2026-12-01): sm 16, md 18, lg 20, xl 24.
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
  }
);

/** `tone="danger"` per intent: the same variables, in red. Filled intents become `destructive`. */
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
  /** `danger`: a quiet intent in red (Remove, Cancel sync); a filled intent becomes `destructive`. */
  tone?: ButtonTone;
  /** `quiet` dims a secondary action until hover or keyboard focus. */
  emphasis?: 'normal' | 'quiet';
  /** Takes its row's whole width (a stacked pair of actions in a narrow card). */
  fullWidth?: boolean;
  /** Glyph size in px, where a spot needs other than the size's own (16 in a 32px surface button). */
  iconSize?: ButtonIconSize;
  /** A shorter label for phone widths (below 768px); the full label stays the accessible name. */
  shortLabel?: string;
  /** Icon before the label. */
  iconLeft?: ReactNode;
  /** Icon after the label. */
  iconRight?: ReactNode;
  /** A square (or round, with shape="pill") button holding only this icon. Give it an `ai.label` or `aria-label`. */
  icon?: ReactNode;
  /**
   * Busy. `true`: a spinner replaces the content (same size). `'icon'`: keeps its colour and label,
   * the leading icon turns (a running job: the island's state, not an unavailable action).
   * Either way a press does nothing and it reads as busy to assistive tech and Assistant.
   */
  loading?: boolean | 'icon';
  /**
   * Fallback height in px, only for spots where the Figma size does not fit. The Figma size's
   * padding, type and icon size stay; an icon-only button stays square.
   */
  customHeight?: number;
  /**
   * The minimized version: only the icon shows (the label stays readable for screen readers) and the
   * button turns square/round. `phone` below 768px, `always` at every width, `never` (default).
   * Needs an icon (`iconLeft`, or `iconRight` alone); without one the button stays as it is.
   */
  minimize?: Minimize;
  /** How the button describes itself to Assistant: `{ effect: 'update' }`, `{ label }` for icon-only, `false` to opt out. */
  ai?: AiHint;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  intent = 'filledPrimary',
  size = 'md',
  shape = 'rectangle',
  tone = 'neutral',
  emphasis = 'normal',
  fullWidth = false,
  iconSize,
  shortLabel,
  iconLeft,
  iconRight,
  icon,
  loading = false,
  customHeight,
  minimize = 'never',
  ai,
  className,
  style,
  children,
  disabled,
  type = 'button',
  ref,
  ...rest
}: ButtonProps) {
  const iconOnly = icon !== undefined && children === undefined;
  // Only a button with an icon to fall back on can be minimized.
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

  const sized: CSSProperties | undefined =
    customHeight !== undefined
      ? { height: customHeight, minWidth: customHeight, ...(iconOnly ? { width: customHeight } : {}) }
      : undefined;

  return (
    <button
      type={type}
      data-ds-component="Button"
      data-loading={spinner || undefined}
      data-minimize={minimizable ? minimize : undefined}
      title={rest.title ?? (minimizable && typeof children === 'string' ? children : undefined)}
      aria-busy={busy || undefined}
      aria-disabled={loading === 'icon' || undefined}
      aria-label={shortLabel && typeof children === 'string' ? children : undefined}
      className={cn(
        button({ intent: look, size, shape, iconOnly }),
        tone === 'danger' && DANGER[look],
        iconSize !== undefined && ICON_SIZE[iconSize],
        fullWidth && 'w-full',
        emphasis === 'quiet' && 'opacity-60 hover:opacity-100 focus-visible:opacity-100 transition-[background-color,box-shadow,color,border-color,transform,opacity]',
        className
      )}
      style={sized ? { ...sized, ...style } : style}
      ref={mergedRef}
      {...rest}
      {...aiButton.props}
      disabled={isDisabled}
      // Busy: a press lands nowhere (and a submit button doesn't submit).
      onClick={busy ? event => event.preventDefault() : rest.onClick}
    >
      {/* Loading hides the content but keeps it laid out, so the button never changes size. */}
      <span className={cn('contents [&>*]:transition-opacity [&>*]:duration-150', spinner && '[&>*]:opacity-0')}>
        {iconLeft && <span className={cn('flex shrink-0', loading === 'icon' && 'motion-safe:animate-spin')}>{iconLeft}</span>}
        {iconOnly ? (
          <span className={cn('flex shrink-0', loading === 'icon' && 'motion-safe:animate-spin')}>{icon}</span>
        ) : (
          children !== undefined && (
            <span data-ds-label="" className="truncate">
              {shortLabel ? (
                <>
                  <span className="sm-layout:hidden">{shortLabel}</span>
                  <span className="hidden sm-layout:inline">{children}</span>
                </>
              ) : (
                children
              )}
            </span>
          )
        )}
        {/* A trailing glyph (a menu chevron) goes with the label when minimized, unless it's the only icon. */}
        {iconRight && <span data-ds-trailing={iconLeft !== undefined ? '' : undefined} className="flex shrink-0">{iconRight}</span>}
      </span>
      <Presence show={spinner} preset="fade" aria-hidden className="absolute inset-0 flex items-center justify-center">
        <Spinner />
      </Presence>
    </button>
  );
}

/** Figma's loading state: content hidden, one ring centred in the button. */
function Spinner() {
  return (
    <span className="block size-[14px] animate-spin rounded-full border-2 border-current border-r-transparent opacity-80" />
  );
}
