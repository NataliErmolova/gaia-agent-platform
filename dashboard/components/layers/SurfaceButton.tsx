'use client';

import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronDown, faXmark } from '@/components/system/icons';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { cn } from '@/lib/utils/tailwindMerge';
import type { AiHint } from '@/lib/ai';
import { useAiButton, useMergedRef } from '@/components/ui/aiShell';

/** What every surface button that acts shares: the focus ring and the disabled state. */
const ACTS =
  'cursor-pointer transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-shades-base disabled:cursor-not-allowed disabled:opacity-50';

/** A glyph in the spec's 16px box at 12px (buttons, chevrons). */
export function Icon16({ icon, className }: { icon: IconDefinition; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('ds-icon-16', className)}>
      <FontAwesomeIcon icon={icon} />
    </span>
  );
}

/** A glyph in the spec's 20px box at 14px (the title pill, the panel close). */
export function Icon20({ icon, className }: { icon: IconDefinition; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('ds-icon-20', className)}>
      <FontAwesomeIcon icon={icon} />
    </span>
  );
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: IconDefinition;
  'aria-label': string;
  /** The glyph's own colour, where it carries meaning (a destructive action). */
  iconClassName?: string;
  /** How the button describes itself to the assistant (see the design-system `Button`). */
  ai?: AiHint;
}

/** The hint wiring every surface button shares; inert outside a hinted region. */
function useSurfaceAi(
  ai: AiHint | undefined,
  rest: ButtonHTMLAttributes<HTMLButtonElement>,
  children: ReactNode,
  ref: React.ForwardedRef<HTMLButtonElement>
) {
  const aiButton = useAiButton<HTMLButtonElement>({
    ai: ai ?? (rest.id !== undefined ? false : undefined),
    ariaLabel: rest['aria-label'],
    title: rest.title,
    children,
    disabled: !!rest.disabled,
    busy: rest['aria-busy'] === true,
    onFocus: rest.onFocus,
  });
  return { ref: useMergedRef(ref, aiButton.ref), props: aiButton.props };
}

/** Icon-only surface button (DS-SPEC 1): 8px inset, a 12px glyph in a 16px box. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, iconClassName, className, type = 'button', ai, ...rest },
  ref
) {
  const surfaceAi = useSurfaceAi(ai, rest, undefined, ref);
  return (
    <button
      ref={surfaceAi.ref}
      type={type}
      data-layer="surface-button"
      className={cn('ds-surface-button ds-surface-button-icon', ACTS, className)}
      {...rest}
      {...surfaceAi.props}
    >
      <Icon16 icon={icon} className={iconClassName} />
    </button>
  );
});

export interface TextButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: IconDefinition;
  /** `primary`: the same anatomy in the primary fill, for the one action a footer leads to. */
  tone?: 'surface' | 'primary';
  /** Opens a menu: the trailing chevron-down. */
  menu?: boolean;
  /** How the button describes itself to the assistant (see the design-system `Button`). */
  ai?: AiHint;
}

/** Text surface button (DS-SPEC 1): 12/8 inset, P xs Medium, an optional glyph and chevron. */
export const TextButton = forwardRef<HTMLButtonElement, TextButtonProps>(function TextButton(
  { icon, menu, tone = 'surface', className, children, type = 'button', ai, ...rest },
  ref
) {
  const surfaceAi = useSurfaceAi(ai, rest, children, ref);
  return (
    <button
      ref={surfaceAi.ref}
      type={type}
      data-layer="surface-button"
      className={cn(
        'ds-surface-button ds-surface-button-text ds-p-xs-medium',
        tone === 'primary' && 'ds-surface-button-primary',
        ACTS,
        className
      )}
      {...rest}
      {...surfaceAi.props}
    >
      {icon && <Icon16 icon={icon} className="ds-glyph-gray" />}
      <span className="min-w-0 truncate">{children}</span>
      {menu && <Icon16 icon={faChevronDown} className="ds-chevron" />}
    </button>
  );
});

/**
 * A panel's title pill (DS-SPEC 1): 16/10 inset, a 14px glyph in a 20px box, P sm Medium. It only
 * names the panel, so it is a span (it may stand in a heading). `iconRef` is where an unfolding
 * panel's travelling icon lands.
 */
export const TitlePill = forwardRef<
  HTMLSpanElement,
  Omit<HTMLAttributes<HTMLSpanElement>, 'children'> & {
    icon?: IconDefinition;
    iconRef?: React.Ref<HTMLSpanElement>;
    children: ReactNode;
  }
>(function TitlePill({ icon, iconRef, className, children, ...rest }, ref) {
  return (
    <span
      ref={ref}
      data-layer="title-pill"
      className={cn('ds-surface-button ds-surface-button-title ds-p-sm-medium', className)}
      {...rest}
    >
      {icon && (
        <span ref={iconRef} data-title-icon className="inline-flex">
          <Icon20 icon={icon} className="ds-glyph-gray" />
        </span>
      )}
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
});

/** A panel's round close (DS-SPEC 1): 10px inset, a 20px box. */
export const CloseButton = forwardRef<
  HTMLButtonElement,
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { 'aria-label': string; ai?: AiHint }
>(function CloseButton({ className, type = 'button', ai, ...rest }, ref) {
  // Closing a panel is a view change: declared, so it never asks the member.
  const surfaceAi = useSurfaceAi(
    ai ?? (rest.id !== undefined ? undefined : { effect: 'view' }),
    rest,
    undefined,
    ref
  );
  return (
    <button
      ref={surfaceAi.ref}
      type={type}
      data-layer="surface-button"
      className={cn('ds-surface-button ds-surface-button-close', ACTS, className)}
      {...rest}
      {...surfaceAi.props}
    >
      <Icon20 icon={faXmark} />
    </button>
  );
});
