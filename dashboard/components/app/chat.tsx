'use client';

import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { DURATION, SPRING } from '@/lib/motion';

export interface ChatMessage {
  id: string;
  from: 'me' | 'them';
  text: ReactNode;
  meta?: string;
  note?: ReactNode;
  actions?: ReactNode;
  /** Stopped by the Control Tower: never reached the person. */
  stopped?: boolean;
}

/** A chat between the person (right, TBC blue) and the agent (left). */
export function ChatThread({ messages, typing, label, typingLabel = 'The agent is working' }: { messages: ChatMessage[]; typing?: boolean; label: string; typingLabel?: string }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <div role="log" aria-label={label} className="flex min-w-0 flex-col gap-2">
      <AnimatePresence initial={false}>
        {messages.map(m => (
          <motion.div key={m.id} className={cn('flex min-w-0 flex-col gap-1', m.from === 'me' ? 'items-end' : 'items-start')}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING.smooth, opacity: { duration: DURATION.in } }}>
            {m.note}
            <div data-bubble className={cn('max-w-[88%] whitespace-pre-line break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed',
              m.from === 'me' ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md border bg-card',
              m.stopped && 'border-dashed border-danger/50 bg-danger-soft/40 text-muted-foreground line-through decoration-danger/60')}>
              {m.text}
            </div>
            {m.actions && <div className="flex flex-wrap gap-2">{m.actions}</div>}
            {m.meta && <span className="px-1 text-[11px] tabular-nums text-muted-foreground">{m.meta}</span>}
          </motion.div>
        ))}
      </AnimatePresence>
      {typing && (
        <div className="flex w-fit items-center gap-1 rounded-2xl rounded-bl-md border bg-card px-3.5 py-3" aria-label={typingLabel}>
          {[0, 1, 2].map(i => (
            <motion.span key={i} className="size-1.5 rounded-full bg-muted-foreground" animate={reduced ? undefined : { opacity: [0.3, 1, 0.3] }}
              transition={{ duration: 1, repeat: Infinity, delay: i * 0.15 }} />
          ))}
        </div>
      )}
    </div>
  );
}
