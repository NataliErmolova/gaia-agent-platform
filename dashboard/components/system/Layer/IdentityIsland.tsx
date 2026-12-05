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
    variant?: 'island' | 'card';
    size?: 'md' | 'lg';
    onClick?: () => void;
    disabled?: boolean;
    'aria-label'?: string;
    ai?: AiHint | false;
    className?: string;
    ref?: Ref<HTMLElement>;
    [key: `data-${string}`]: string | boolean | undefined;
}
const PRESS = cn('group/row cursor-pointer text-start outline-none transition-[box-shadow,transform] duration-150 hover:[box-shadow:var(--sys-shadow-raised)] active:scale-[0.99] focus-visible:![box-shadow:var(--ds-shadow-focus-primary)]', 'disabled:cursor-not-allowed disabled:shadow-none disabled:active:scale-100');
export function IdentityIsland({ avatar, title, subtitle, titleId, subtitleId, variant = 'island', size = 'md', onClick, disabled, 'aria-label': ariaLabel, ai, className, ref, ...rest }: IdentityIslandProps) {
    const card = variant === 'card';
    const large = card && size === 'lg';
    const pressable = card && !!onClick;
    const aiButton = useAiButton<HTMLElement>({ ai: pressable ? ai ?? false : false, ariaLabel, children: title, disabled: !!disabled });
    const merged = useMergedRef(ref, aiButton.ref);
    return <Island ref={merged as Ref<HTMLDivElement>} as={pressable ? 'button' : 'span'} size="auto" pad={card ? 'md' : 'sm'} gap="md" outset={!card} data-ds-component="IdentityIsland" data-variant={variant} {...rest} {...(pressable ? aiButton.props : null)} aria-label={pressable ? ariaLabel : undefined} disabled={pressable ? disabled : undefined} onClick={pressable ? onClick : undefined} className={cn('min-w-0 max-w-full shrink bg-bg-solid-primary', card ? 'w-full rounded-[24px] [box-shadow:var(--sys-shadow-card)]' : '[box-shadow:var(--sys-shadow-control)]', pressable && PRESS, className)}>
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
export function IdentityIslandSkeleton({ variant = 'island', size = 'md' }: {
    variant?: 'island' | 'card';
    size?: 'md' | 'lg';
}) {
    const card = variant === 'card';
    return <Island as="span" size="auto" pad={card ? 'md' : 'sm'} gap="md" outset={!card} data-ds-component="IdentityIslandSkeleton" aria-hidden className={cn('min-w-0 max-w-full shrink bg-bg-solid-primary', card ? 'w-full rounded-[24px] [box-shadow:var(--sys-shadow-card)]' : 'w-3/4 [box-shadow:var(--sys-shadow-control)]')}>
    <Skeleton rounded="full" className={cn('shrink-0', card && size === 'lg' ? 'size-[72px]' : 'size-12')}/>
    <span className="flex min-w-0 flex-1 flex-col gap-2">
      <Skeleton rounded="full" className="h-3 w-1/2"/>
      <Skeleton rounded="full" className="h-3 w-3/4"/>
    </span>
  </Island>;
}
