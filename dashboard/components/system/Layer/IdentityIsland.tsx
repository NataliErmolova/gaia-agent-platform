'use client';

import type { ReactNode, Ref } from 'react';
import { Island } from './Layer';
import { Text } from '../Text/Text';
import { RowChevron } from '../Rows/Row';
import { Skeleton } from '../States/Skeleton';
import { cn } from '@/lib/utils/tailwindMerge';
import type { AiHint } from '@/lib/ai';
import { useAiButton, useMergedRef } from '@/components/ui/aiShell';

export interface IdentityIslandProps {
  avatar?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  titleId?: string;
  subtitleId?: string;
  /**
   * `island` (default): a pill that hugs its name, floating over a picture. `card`: the full width
   * of its column, a little taller (8px inset) with 24px corners, to head a list of rows of the same
   * width (an agent's name card above its sections).
   */
  variant?: 'island' | 'card';
  /**
   * Card variant only. `lg`: a taller card with a larger name, for a large avatar (64–72px) when the card
   * heads a column on its own (an agent's profile card above its settings). Default `md`.
   */
  size?: 'md' | 'lg';
  /**
   * The card opens what it names (the agent's profile): it becomes the button, presses like a row
   * (hover lift, press, focus halo) and shows the row's chevron. Card variant only.
   */
  onClick?: () => void;
  disabled?: boolean;
  /** The button's name for screen readers and Assistant (default: the title's text). */
  'aria-label'?: string;
  ai?: AiHint | false;
  className?: string;
  ref?: Ref<HTMLElement>;
  [key: `data-${string}`]: string | boolean | undefined;
}

/** A row's press feel, for the pressable card (Rows/Row.tsx ACTS). */
const PRESS = cn(
  'group/row cursor-pointer text-start outline-none transition-[box-shadow,transform] duration-150 hover:[box-shadow:var(--sys-shadow-raised)] active:scale-[0.99] focus-visible:![box-shadow:var(--ds-shadow-focus-primary)]',
  'disabled:cursor-not-allowed disabled:shadow-none disabled:active:scale-100'
);

/**
 * A label identifying the person or item pictured behind it. The card variant is the same name tag
 * wherever it stands (on an agent's picture, at the head of its window's column); with `onClick` it
 * is a button that opens what it names.
 */
export function IdentityIsland({ avatar, title, subtitle, titleId, subtitleId, variant = 'island', size = 'md', onClick, disabled, 'aria-label': ariaLabel, ai, className, ref, ...rest }: IdentityIslandProps) {
  const card = variant === 'card';
  const large = card && size === 'lg';
  const pressable = card && !!onClick;
  const aiButton = useAiButton<HTMLElement>({ ai: pressable ? ai ?? false : false, ariaLabel, children: title, disabled: !!disabled });
  const merged = useMergedRef(ref, aiButton.ref);
  return <Island ref={merged as Ref<HTMLDivElement>} as={pressable ? 'button' : 'span'} size="auto" pad={card ? 'md' : 'sm'} gap="md"
    // A card's edge is drawn inside it, so a list or scroller it heads never cuts it off.
    outset={!card}
    data-ds-component="IdentityIsland" data-variant={variant} {...rest} {...(pressable ? aiButton.props : null)}
    aria-label={pressable ? ariaLabel : undefined} disabled={pressable ? disabled : undefined} onClick={pressable ? onClick : undefined}
    // A name tag stands on a picture: unlike a bare island it carries the card fill and its shadow.
    // A card heading a list rests like the rows under it (their shadow and gradient edge).
    className={cn('min-w-0 max-w-full shrink bg-bg-solid-primary', card ? 'w-full rounded-[24px] [box-shadow:var(--sys-shadow-card)]' : '[box-shadow:var(--sys-shadow-control)]', pressable && PRESS, className)}>
    <span className={cn('flex min-w-0 flex-1 items-center', large ? 'gap-3' : 'gap-2')}>
      {avatar}
      <span className={cn('flex min-w-0 flex-col pr-2', large && 'gap-0.5')}>
        <Text id={titleId} size={large ? 'lg' : 'md'} weight="semibold" truncate>{title}</Text>
        {subtitle && <Text id={subtitleId} size={large ? 'md' : 'sm'} tone="secondary" truncate>{subtitle}</Text>}
      </span>
    </span>
    {pressable && <span className="flex shrink-0 pe-2">{RowChevron}</span>}
  </Island>;
}

/** The name tag while what it names loads: the same island or card, with a shimmer for the avatar and the two lines. */
export function IdentityIslandSkeleton({ variant = 'island', size = 'md' }: { variant?: 'island' | 'card'; size?: 'md' | 'lg' }) {
  const card = variant === 'card';
  return <Island as="span" size="auto" pad={card ? 'md' : 'sm'} gap="md" outset={!card} data-ds-component="IdentityIslandSkeleton" aria-hidden
    className={cn('min-w-0 max-w-full shrink bg-bg-solid-primary', card ? 'w-full rounded-[24px] [box-shadow:var(--sys-shadow-card)]' : 'w-3/4 [box-shadow:var(--sys-shadow-control)]')}>
    <Skeleton rounded="full" className={cn('shrink-0', card && size === 'lg' ? 'size-[72px]' : 'size-12')} />
    <span className="flex min-w-0 flex-1 flex-col gap-2">
      <Skeleton rounded="full" className="h-3 w-1/2" />
      <Skeleton rounded="full" className="h-3 w-3/4" />
    </span>
  </Island>;
}
