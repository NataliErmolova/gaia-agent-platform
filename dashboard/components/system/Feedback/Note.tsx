'use client';

import '../tokens/tokens.css';
import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleInfo, faTriangleExclamation } from '@/components/system/icons';
import { cn } from '@/lib/utils/tailwindMerge';
import { toTone, type Tone } from '../vocabulary';

/*
  Note: one small line inside a card or under a group that qualifies what is above it: a fact, a
  hint, a warning, a failure. Much lighter than an Alert (no card, no title), it sits in the flow.

    variant="icon"  (default) a 16px glyph and the words: neutral / info a gray info glyph, warning
                    orange, danger red (words red too), success green. The Products Notice.
    variant="quiet" just the words, tertiary (danger: red), inset 8px: the line under a card.

  Colours are the site's hues (orange-shades, red-shades...), as the Products panels drew them.
*/

export type NoteTone = Exclude<Tone, 'accent'>;

export interface NoteProps extends Omit<HTMLAttributes<HTMLParagraphElement>, 'children'> {
  /** What the line means. Default `info`. Old spellings (`warn`, `error`, `ok`) are accepted. */
  tone?: NoteTone | 'warn' | 'error' | 'ok';
  /** `icon` (default): glyph and words. `quiet`: the words alone, tertiary. */
  variant?: 'icon' | 'quiet';
  /** Replaces the tone's glyph (`icon` variant). */
  icon?: ReactNode;
  /** `alert` for a failure the member must see now; `status` for a change worth announcing. */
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
    return (
      <p ref={ref} role={role} data-ds-component="Note" data-variant="quiet" className={cn('ds-text-p-xs px-2 tracking-[0.2px]', danger ? 'text-red-shades-base' : 'text-text-tertiary', className)} {...rest}>
        {children}
      </p>
    );
  const glyph = icon ?? <FontAwesomeIcon icon={tone === 'info' || tone === 'neutral' || tone === 'success' ? faCircleInfo : faTriangleExclamation} />;
  return (
    <p ref={ref} role={role} data-ds-component="Note" className={cn('ds-text-p-xs flex items-start gap-1 tracking-[0.2px]', danger ? 'text-red-shades-base' : 'text-text-secondary', className)} {...rest}>
      <span aria-hidden="true" className={cn('ds-text-p-xs inline-flex size-4 shrink-0 items-center justify-center', GLYPH_TONE[tone])}>
        {glyph}
      </span>
      <span className="min-w-0 pt-px">{children}</span>
    </p>
  );
}
