'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck, faCircleExclamation, faSpinnerThird } from '@/components/system/icons';
import { cn } from '@/lib/utils/tailwindMerge';
import { SPRING } from '../motion';
import { Badge } from './Badge';

export type SaveBadgeState = 'saved' | 'saving' | 'error';

export interface SaveBadgeProps {
  /** Where the work is: `saving` (changes going out), `saved`, or `error` (the last save failed). */
  state: SaveBadgeState;
  /** How long "Saved" stays readable before the badge folds into its circle, ms. Default 5000. */
  linger?: number;
  /** The words, if not "Saving…", "Saved" and "Not saved". */
  labels?: Partial<Record<SaveBadgeState, string>>;
  className?: string;
}

const TONE = { saving: 'warning', saved: 'success', error: 'danger' } as const;
const ICON = { saving: faSpinnerThird, saved: faCheck, error: faCircleExclamation } as const;
const LABEL = { saving: 'Saving…', saved: 'Saved', error: 'Not saved' } as const;

/**
 * An autosave's state in a toolbar, 32px like every header control. A change opens it as a yellow
 * "Saving…" badge; once saved it turns green, stays readable for `linger`, then folds into a green
 * circle with a check. The next change opens it again. A failed save stays open, red.
 * It starts folded when nothing has changed yet.
 */
export function SaveBadge({ state, linger = 5000, labels, className }: SaveBadgeProps) {
  const reduced = useReducedMotion() ?? false;
  const [open, setOpen] = useState(state !== 'saved');
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      if (state === 'saved') return;
    }
    if (state !== 'saved') return setOpen(true);
    setOpen(true);
    const t = window.setTimeout(() => setOpen(false), linger);
    return () => window.clearTimeout(t);
  }, [state, linger]);

  const label = labels?.[state] ?? LABEL[state];
  return (
    <Badge
      size="lg"
      tone={TONE[state]}
      data-ds-component="SaveBadge"
      data-state={state}
      data-open={open || undefined}
      role="status"
      aria-live="polite"
      aria-label={label}
      title={open ? undefined : label}
      // A header control: its glyph is 14px like every 32px button's; folded, a 32px circle around it.
      className={cn('overflow-hidden transition-[padding,column-gap] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none [&_svg]:size-3.5', !open && 'gap-0 px-[9px]', className)}
      iconLeft={<FontAwesomeIcon icon={ICON[state]} className={state === 'saving' ? 'animate-spin motion-reduce:animate-none' : undefined} />}
    >
      <motion.span
        aria-hidden
        className="block overflow-hidden whitespace-nowrap"
        initial={false}
        animate={{ width: open ? 'auto' : 0, opacity: open ? 1 : 0 }}
        transition={reduced ? { duration: 0 } : SPRING.smooth}
      >
        {label}
      </motion.span>
    </Badge>
  );
}
