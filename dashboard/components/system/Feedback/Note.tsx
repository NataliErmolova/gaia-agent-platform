'use client';
import '../tokens/tokens.css';
import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleInfo, faTriangleExclamation } from '@/components/system/icons';
import { cn } from '@/lib/utils/tailwindMerge';
import { toTone, type Tone } from '../vocabulary';
export type NoteTone = Exclude<Tone, 'accent'>;
export interface NoteProps extends Omit<HTMLAttributes<HTMLParagraphElement>, 'children'> {
    tone?: NoteTone | 'warn' | 'error' | 'ok';
    variant?: 'icon' | 'quiet';
    icon?: ReactNode;
    role?: 'status' | 'alert';
    children: ReactNode;
    ref?: Ref<HTMLParagraphElement>;
}
const GLYPH_TONE: Record<Tone, string> = {
    neutral: 'text-[var(--ds-color-gray-minus3)]',
    info: 'text-[var(--ds-color-gray-minus3)]',
    accent: 'text-[var(--ds-color-gray-minus3)]',
    success: 'text-green-shades-base',
    warning: 'text-orange-shades-base',
    danger: 'text-red-shades-base',
};
export function Note({ tone: ownTone = 'info', variant = 'icon', icon, role, className, children, ref, ...rest }: NoteProps) {
    const tone = toTone(ownTone, 'info');
    const danger = tone === 'danger';
    if (variant === 'quiet')
        return (<p ref={ref} role={role} data-ds-component="Note" data-variant="quiet" className={cn('ds-text-p-xs px-2 tracking-[0.2px]', danger ? 'text-red-shades-base' : 'text-text-tertiary', className)} {...rest}>
        {children}
      </p>);
    const glyph = icon ?? <FontAwesomeIcon icon={tone === 'info' || tone === 'neutral' || tone === 'success' ? faCircleInfo : faTriangleExclamation}/>;
    return (<p ref={ref} role={role} data-ds-component="Note" className={cn('ds-text-p-xs flex items-start gap-1 tracking-[0.2px]', danger ? 'text-red-shades-base' : 'text-text-secondary', className)} {...rest}>
      <span aria-hidden="true" className={cn('ds-text-p-xs inline-flex size-4 shrink-0 items-center justify-center', GLYPH_TONE[tone])}>
        {glyph}
      </span>
      <span className="min-w-0 pt-px">{children}</span>
    </p>);
}
