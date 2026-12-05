'use client';

import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/tailwindMerge';
import { useAiPrimitive } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { aiAnchor, aiRef, useMergedRef, withAiFocus } from '@/components/ui/aiPrimitiveProps';
import { deprecated, toTone } from '../vocabulary';
import type { Tone } from '../vocabulary';

/*
  Chip: a short label that is a value, a filter or a choice (ui-v2 Chip, 53 files, and TagChip).
  Badge says a state; Chip is something the member picks, removes or reads as a value.

    soft      tinted fill in a tone (a value: "VIP", "Tbilisi")
    outline   white with a hairline, indigo border + tint when selected (a choice among options)
    choice    a round answer: a hairline when off, the tone's fill when picked (ChoiceChips' look,
              the products verdict chips). Sized by its padding (4/8), P xs medium.

  Sizes keep the website's: sm 24, md 28 (TagChip's 28px height, 10px sides), lg 44 (a tappable option row).
  Colours are the website's own fills, so a rebuilt screen looks exactly as it does today.
  Tones are the vocabulary's (`neutral accent success warning danger info`); `primary` is the old
  name of `accent`.
*/

const TONE: Record<Tone, string> = {
  neutral: 'bg-gray-fill-quaternary text-text-secondary',
  accent: 'bg-primary-fill-quaternary text-primary-shades-base',
  success: 'bg-green-fill-quaternary text-green-shades-base',
  danger: 'bg-red-fill-quaternary text-red-shades-base',
  warning: 'bg-orange-fill-quaternary text-orange-shades-base',
  info: 'bg-blue-fill-quaternary text-blue-shades-base',
};
/** A picked chip: its tone's tint laid over the opaque surface, so it stays opaque on any background. */
const PICKED: Record<Tone, string> = {
  neutral: 'bg-bg-solid-primary [background-image:linear-gradient(var(--gray-fill-quaternary),var(--gray-fill-quaternary))] text-text-secondary',
  accent: 'bg-bg-solid-primary [background-image:linear-gradient(var(--primary-fill-quaternary),var(--primary-fill-quaternary))] text-primary-shades-base',
  success: 'bg-bg-solid-primary [background-image:linear-gradient(var(--tag-green-fill),var(--tag-green-fill))] text-[var(--tag-green-text)]',
  warning: 'bg-bg-solid-primary [background-image:linear-gradient(var(--orange-fill-quaternary),var(--orange-fill-quaternary))] text-orange-shades-base',
  danger: 'bg-red-shades-base text-generic-white',
  info: 'bg-bg-solid-primary [background-image:linear-gradient(var(--blue-fill-quaternary),var(--blue-fill-quaternary))] text-blue-shades-base',
};
const SIZE = { sm: 'h-6 px-2.5 text-xs gap-1', md: 'h-7 px-2.5 text-sm gap-1.5', lg: 'min-h-[44px] px-4 py-2 text-sm gap-2' } as const;
/** The `choice` chip's box and type (was `ds-badge-pill ds-p-xs-medium`): 4/8 padding, P xs medium, 0.2px. */
const CHOICE_BOX = 'gap-1 px-2 py-1 ds-text-p-xs font-medium [--ds-text-p-xs-tracking:0.2px]';
/** A larger `choice` chip (`size="md"` or `"lg"`): 32px tall, P sm medium (a row of options people tap). */
const CHOICE_BOX_MD = 'h-8 gap-1.5 px-3.5 ds-text-p-sm font-medium';

/** A chip's tone. `primary` is accepted as the old name of `accent`. */
export type ChipTone = Tone | 'primary';
export type ChipSize = keyof typeof SIZE;
export type ChipVariant = 'soft' | 'outline' | 'choice';

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  children?: ReactNode;
  tone?: ChipTone;
  /** Height: sm 24, md 28, lg 44. A `choice` chip is 24 (sm) or 32 (md / lg). */
  size?: ChipSize;
  variant?: ChipVariant;
  shape?: 'pill' | 'rounded';
  /** Selected: indigo border and tint (outline), the tone's fill (choice). */
  selected?: boolean;
  /** Press target (a filter, an option). Left out: a plain label. */
  onClick?: ButtonHTMLAttributes<HTMLButtonElement>['onClick'];
  /** Shows a small x that removes the chip (a filter, a tag). */
  onRemove?: () => void;
  removeLabel?: string;
  icon?: ReactNode;
  ai?: AiHint;
  ref?: Ref<HTMLButtonElement>;
}

export function Chip({ children, tone: toneProp = 'neutral', size = 'sm', variant = 'soft', shape = 'pill', selected = false, onClick, onRemove, removeLabel, icon, disabled, className, ai, ref, ...rest }: ChipProps) {
  if (toneProp === 'primary') deprecated('Chip', 'tone="primary"', 'tone="accent"');
  const tone = toTone(toneProp);
  const interactive = !!onClick;
  const choice = variant === 'choice';
  const aiBinding = useAiPrimitive<HTMLElement>(
    interactive ? { primitive: 'choice', type: 'chip', ariaLabel: rest['aria-label'], title: rest.title, children, selected, disabled: !!disabled } : { primitive: 'copyable', type: 'badge', title: rest.title, children },
    interactive ? ai : (ai ?? false)
  );
  const mergedRef = useMergedRef<HTMLButtonElement>(ref ?? null, aiRef(aiBinding));
  const look = choice
    ? cn(
        'inline-flex max-w-full shrink-0 items-center whitespace-nowrap transition-colors duration-200',
        size === 'sm' ? CHOICE_BOX : CHOICE_BOX_MD,
        shape === 'pill' ? 'rounded-full' : 'rounded-xl',
        // Opaque when off too, so a row of chips reads on any surface (owner, 2026-12-01).
        // Picked or not, the same 1px border, so chips in a row are one height.
        selected ? cn('border border-transparent', PICKED[tone]) : 'border border-stroke-primary bg-bg-solid-primary text-text-tertiary',
        interactive && 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-shades-base',
        disabled && 'cursor-not-allowed opacity-60',
        className
      )
    : cn(
        'inline-flex max-w-full shrink-0 items-center whitespace-nowrap font-medium transition-[background-color,border-color,color,box-shadow] duration-150',
        SIZE[size],
        shape === 'pill' ? 'rounded-full' : 'rounded-xl',
        variant === 'soft'
          ? TONE[tone]
          : selected
            ? 'border border-primary-shades-base bg-primary-fill-quaternary text-primary-shades-base'
            : 'border border-stroke-secondary bg-bg-solid-primary text-text-primary',
        interactive && !disabled && (variant === 'outline' && !selected ? 'hover:bg-bg-solid-base' : 'hover:brightness-[0.97]'),
        interactive && 'cursor-pointer outline-none focus-visible:[box-shadow:var(--ds-shadow-focus-primary)] active:scale-[0.97]',
        disabled && 'cursor-not-allowed opacity-60',
        className
      );
  const inner = (
    <>
      {icon && <span className="flex shrink-0 [&_svg]:size-3.5">{icon}</span>}
      {children !== undefined && <span className="min-w-0 truncate">{children}</span>}
      {onRemove && (
        <span
          role="button"
          tabIndex={0}
          aria-label={removeLabel ?? `Remove ${typeof children === 'string' ? children : ''}`.trim()}
          onClick={e => {
            e.stopPropagation();
            onRemove();
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              onRemove();
            }
          }}
          className="-mr-1 flex size-4 shrink-0 items-center justify-center rounded-full opacity-70 outline-none hover:bg-black/5 hover:opacity-100 focus-visible:[box-shadow:var(--ds-shadow-focus-gray)]"
        >
          <svg viewBox="0 0 12 12" fill="none" aria-hidden className="size-2.5">
            <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </span>
      )}
    </>
  );
  if (interactive) {
    return (
      <button
        ref={mergedRef}
        type="button"
        data-ds-component="Chip"
        aria-pressed={variant === 'outline' ? selected : undefined}
        disabled={disabled}
        onClick={onClick}
        className={look}
        {...rest}
        {...aiAnchor(aiBinding.props)}
        onFocus={withAiFocus(rest.onFocus, aiBinding.props)}
      >
        {inner}
      </button>
    );
  }
  return (
    <span ref={aiRef(aiBinding)} {...aiAnchor(aiBinding.props)} data-ds-component="Chip" className={look} title={rest.title}>
      {inner}
    </span>
  );
}

/**
 * The recessed holder a cluster of chips, badges or avatars sits in (the fourth layer of
 * surfaces.ts: card > well > pill > tray). It reads as an inset well, so a row of differently
 * coloured chips doesn't look like confetti. Never gives up room, but is capped at its box.
 */
export function ChipTray({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-ds-component="ChipTray" className={cn('inline-flex max-w-full shrink-0 items-center gap-1 rounded-max border border-stroke-tertiary bg-bg-solid-secondary p-1', className)}>
      {children}
    </div>
  );
}
