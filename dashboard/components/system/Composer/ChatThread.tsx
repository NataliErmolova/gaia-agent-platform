'use client';

import type { ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils/tailwindMerge';
import { DURATION, SPRING } from '../motion';
import { Skeleton } from '../States/Skeleton';

/*
  ChatThread (added for the Control Tower demo, 2026-12-05): a two-sided conversation. The person's
  messages sit on the right in the primary fill, the other side's on the left in the sunken fill (the
  PhonePreview bubble). A bubble can be `stopped` (something blocked it before it was sent: the text is
  struck and muted, `note` says why) and can carry `actions` (buttons under the text). Bubbles rise in
  and fade out; `typing` shows a writing bubble after the others.
*/

export interface ChatThreadMessage {
  /** Stable key: a new key animates a new bubble in. */
  id: string;
  from: 'me' | 'them';
  text: ReactNode;
  /** The small line under the bubble (a time, "Stopped by …"). */
  meta?: ReactNode;
  /** Never reached the person: struck and muted. */
  stopped?: boolean;
  /** A badge or short line inside the bubble, above the text. */
  note?: ReactNode;
  /** Buttons under the text (approve, sign). */
  actions?: ReactNode;
}

export interface ChatThreadProps {
  messages: ChatThreadMessage[];
  typing?: boolean;
  empty?: ReactNode;
  'aria-label'?: string;
  className?: string;
}

export function ChatThread({ messages, typing = false, empty, 'aria-label': label = 'Conversation', className }: ChatThreadProps) {
  const reduced = useReducedMotion() ?? false;
  const enter = reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 };
  return (
    <div data-ds-component="ChatThread" role="log" aria-label={label} className={cn('flex min-w-0 flex-col gap-2', className)}>
      <AnimatePresence initial={false} mode="popLayout">
        {messages.length === 0 && !typing && empty && (
          <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: DURATION.out } }}
            className="ds-text-p-sm px-4 py-6 text-center text-text-tertiary">
            {empty}
          </motion.div>
        )}
        {messages.map(m => {
          const me = m.from === 'me';
          return (
            <motion.div key={m.id} layout={reduced ? false : 'position'} initial={enter} animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96, transition: { duration: DURATION.out } }} transition={{ ...SPRING.smooth, opacity: { duration: DURATION.in } }}
              className={cn('flex max-w-[88%] flex-col gap-1', me ? 'origin-bottom-right self-end items-end' : 'origin-bottom-left self-start items-start')}>
              <div className={cn(
                'ds-text-p-sm flex min-w-0 flex-col gap-2 whitespace-pre-wrap break-words rounded-[20px] px-3.5 py-2.5',
                me ? 'rounded-br-[6px] bg-[var(--ds-bg-states-indigo-solid-default)] text-[var(--ds-text-oncolor-primary)]' : 'rounded-bl-[6px] bg-[var(--sys-surface-sunken)] text-text-primary',
                m.stopped && 'bg-[var(--ds-bg-states-error-accent-default)]'
              )}>
                {m.note && <div className="flex flex-wrap items-center gap-1.5">{m.note}</div>}
                <span className={cn(m.stopped && 'text-text-tertiary line-through decoration-1')}>{m.text}</span>
                {m.actions && <div className="flex flex-wrap gap-2 pt-0.5">{m.actions}</div>}
              </div>
              {m.meta && <span className="ds-text-p-xs px-2 text-text-tertiary">{m.meta}</span>}
            </motion.div>
          );
        })}
        {typing && (
          <motion.div key="typing" initial={enter} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, transition: { duration: DURATION.out } }}
            transition={{ ...SPRING.smooth, opacity: { duration: DURATION.in } }} aria-label="Writing"
            className="flex w-[60%] origin-bottom-left flex-col gap-2 self-start rounded-[20px] rounded-bl-[6px] bg-[var(--sys-surface-sunken)] px-3.5 py-3">
            <Skeleton className="h-2.5 w-full" />
            <Skeleton className="h-2.5 w-3/5" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
