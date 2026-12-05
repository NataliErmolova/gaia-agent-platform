'use client';
import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronDown, faXmark } from '@/components/system/icons';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { cn } from '@/lib/utils/tailwindMerge';
import type { AiHint } from '@/lib/ai';
import { useAiButton, useMergedRef } from '@/components/ui/aiShell';
const ACTS = 'cursor-pointer transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-shades-base disabled:cursor-not-allowed disabled:opacity-50';
export function Icon16({ icon, className }: {
    icon: IconDefinition;
    className?: string;
}) {
    return (<span aria-hidden="true" className={cn('ds-icon-16', className)}>
      <FontAwesomeIcon icon={icon}/>
    </span>);
}
export function Icon20({ icon, className }: {
    icon: IconDefinition;
    className?: string;
}) {
    return (<span aria-hidden="true" className={cn('ds-icon-20', className)}>
      <FontAwesomeIcon icon={icon}/>
    </span>);
}
export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
    icon: IconDefinition;
    'aria-label': string;
    iconClassName?: string;
    ai?: AiHint;
}
function useSurfaceAi(ai: AiHint | undefined, rest: ButtonHTMLAttributes<HTMLButtonElement>, children: ReactNode, ref: React.ForwardedRef<HTMLButtonElement>) {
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
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton({ icon, iconClassName, className, type = 'button', ai, ...rest }, ref) {
    const surfaceAi = useSurfaceAi(ai, rest, undefined, ref);
    return (<button ref={surfaceAi.ref} type={type} data-layer="surface-button" className={cn('ds-surface-button ds-surface-button-icon', ACTS, className)} {...rest} {...surfaceAi.props}>
      <Icon16 icon={icon} className={iconClassName}/>
    </button>);
});
export interface TextButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    icon?: IconDefinition;
    tone?: 'surface' | 'primary';
    menu?: boolean;
    ai?: AiHint;
}
export const TextButton = forwardRef<HTMLButtonElement, TextButtonProps>(function TextButton({ icon, menu, tone = 'surface', className, children, type = 'button', ai, ...rest }, ref) {
    const surfaceAi = useSurfaceAi(ai, rest, children, ref);
    return (<button ref={surfaceAi.ref} type={type} data-layer="surface-button" className={cn('ds-surface-button ds-surface-button-text ds-p-xs-medium', tone === 'primary' && 'ds-surface-button-primary', ACTS, className)} {...rest} {...surfaceAi.props}>
      {icon && <Icon16 icon={icon} className="ds-glyph-gray"/>}
      <span className="min-w-0 truncate">{children}</span>
      {menu && <Icon16 icon={faChevronDown} className="ds-chevron"/>}
    </button>);
});
export const TitlePill = forwardRef<HTMLSpanElement, Omit<HTMLAttributes<HTMLSpanElement>, 'children'> & {
    icon?: IconDefinition;
    iconRef?: React.Ref<HTMLSpanElement>;
    children: ReactNode;
}>(function TitlePill({ icon, iconRef, className, children, ...rest }, ref) {
    return (<span ref={ref} data-layer="title-pill" className={cn('ds-surface-button ds-surface-button-title ds-p-sm-medium', className)} {...rest}>
      {icon && (<span ref={iconRef} data-title-icon className="inline-flex">
          <Icon20 icon={icon} className="ds-glyph-gray"/>
        </span>)}
      <span className="min-w-0 truncate">{children}</span>
    </span>);
});
export const CloseButton = forwardRef<HTMLButtonElement, Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
    'aria-label': string;
    ai?: AiHint;
}>(function CloseButton({ className, type = 'button', ai, ...rest }, ref) {
    const surfaceAi = useSurfaceAi(ai ?? (rest.id !== undefined ? undefined : { effect: 'view' }), rest, undefined, ref);
    return (<button ref={surfaceAi.ref} type={type} data-layer="surface-button" className={cn('ds-surface-button ds-surface-button-close', ACTS, className)} {...rest} {...surfaceAi.props}>
      <Icon20 icon={faXmark}/>
    </button>);
});
