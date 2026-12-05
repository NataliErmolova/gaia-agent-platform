'use client';

import type { ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faGrid, faMicrophoneSlash, faPhoneHangup, faVolume } from '@/components/system/icons';
import { cn } from '@/lib/utils/tailwindMerge';
import { Avatar } from '../Avatar/Avatar';
import { Skeleton } from '../States/Skeleton';
import { DURATION, SPRING } from '../motion';

/*
  PhonePreview (added for the Campaigns rebuild, 2026-12-02): how a text message lands on a customer's
  phone. A phone-shaped frame with the sender at the top and the messages as incoming bubbles, scaled
  to its column (never cropped). Links in the text are shown as links. Bubbles animate in and out;
  `loading` shows a typing bubble while a message is written.
  `kind="call"` (2026-12-02): the same phone on a call screen — the caller large, a calling pulse, the
  messages as cards in the middle (what the call is about), and the call buttons at the foot (decorative).
*/

export interface PhonePreviewMessage {
  /** Stable key: a new key animates a new bubble in. */
  id: string;
  text: string;
  /** The small line under the bubble ("Today 10:00", "Delivered"). */
  meta?: ReactNode;
}

export interface PhonePreviewProps {
  /** The name the message comes from (the SMS sender). */
  sender: string;
  /** A line under the sender (the channel, "Text message"). */
  senderNote?: ReactNode;
  messages: PhonePreviewMessage[];
  /** A message is being written: a typing bubble after the others. */
  loading?: boolean;
  /** Shown in the screen when there are no messages and nothing is loading. */
  empty?: ReactNode;
  /** Under the phone: who this message is for, controls to try another. */
  footer?: ReactNode;
  /**
   * `width` (default): as wide as its column allows (up to 320px), as tall as that makes it.
   * `container`: fills its parent's height and shrinks the phone so all of it (and the footer) shows.
   */
  fit?: 'width' | 'container';
  /** `message` (default): an SMS thread. `call`: a call screen; `senderNote` is its status line. */
  kind?: 'message' | 'call';
  className?: string;
}

const LINK = /(https?:\/\/[^\s]+|www\.[^\s]+|\b[a-z0-9-]+\.(?:com|ge|net|org|io|shop|store)(?:\/[^\s]*)?)/gi;

function linkify(text: string) {
  const parts = text.split(LINK);
  return parts.map((p, i) => (i % 2 === 1 ? <span key={i} className="text-[var(--ds-text-indigo-primary)] underline decoration-1 underline-offset-2">{p}</span> : p));
}

export function PhonePreview({ sender, senderNote, messages, loading = false, empty, footer, fit = 'width', kind = 'message', className }: PhonePreviewProps) {
  const reduced = useReducedMotion() ?? false;
  const call = kind === 'call';
  const enter = reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 };
  return (
    <div data-ds-component="PhonePreview" className={cn('flex w-full flex-col items-center gap-4', fit === 'container' && 'h-full min-h-0', className)}>
      <div className={cn('flex w-full justify-center', fit === 'container' && 'min-h-0 flex-1 items-center [container-type:size]')}>
      <div className={cn(
        'relative flex aspect-[9/17] flex-col overflow-hidden rounded-[44px] bg-bg-solid-primary p-2 ds-ring [box-shadow:var(--sys-shadow-card)]',
        fit === 'container' ? 'w-[min(320px,100cqw,calc(100cqh*9/17))]' : 'w-full max-w-[320px]'
      )}>
        {call ? <CallScreen sender={sender} status={senderNote} messages={messages} empty={empty} reduced={reduced} /> : (
        <div className="flex flex-1 flex-col overflow-hidden rounded-[36px]">
          <div className="flex flex-col items-center gap-1 px-4 pb-3 pt-5">
            <span aria-hidden className="mb-2 h-1.5 w-16 rounded-full bg-[var(--ds-bg-surface-gray-fill-tertiary)]" />
            <Avatar size="md" name={sender} />
            <span className="ds-text-p-sm max-w-full truncate font-medium text-text-primary" title={sender}>{sender}</span>
            {senderNote && <span className="ds-text-p-xs text-text-tertiary">{senderNote}</span>}
          </div>
          <div className="flex min-h-0 flex-1 flex-col justify-end gap-2 overflow-y-auto px-3 pb-4 [scrollbar-width:none]">
            <AnimatePresence initial={false} mode="popLayout">
              {messages.length === 0 && !loading && empty && (
                <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: DURATION.out } }}
                  className="ds-text-p-sm m-auto px-4 text-center text-text-tertiary">
                  {empty}
                </motion.div>
              )}
              {messages.map(m => (
                <motion.div key={m.id} layout={reduced ? false : 'position'} initial={enter} animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96, transition: { duration: DURATION.out } }} transition={{ ...SPRING.smooth, opacity: { duration: DURATION.in } }}
                  className="flex max-w-[85%] origin-bottom-left flex-col gap-1">
                  <div className="ds-text-p-sm whitespace-pre-wrap break-words rounded-[20px] rounded-bl-[6px] bg-[var(--sys-surface-sunken)] px-3.5 py-2.5 text-text-primary">
                    {linkify(m.text)}
                  </div>
                  {m.meta && <span className="ds-text-p-xs px-2 text-text-tertiary">{m.meta}</span>}
                </motion.div>
              ))}
              {loading && (
                <motion.div key="typing" initial={enter} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, transition: { duration: DURATION.out } }}
                  transition={{ ...SPRING.smooth, opacity: { duration: DURATION.in } }} aria-label="Writing the message"
                  className="flex w-[70%] origin-bottom-left flex-col gap-2 rounded-[20px] rounded-bl-[6px] bg-[var(--sys-surface-sunken)] px-3.5 py-3">
                  <Skeleton className="h-2.5 w-full" />
                  <Skeleton className="h-2.5 w-4/5" />
                  <Skeleton className="h-2.5 w-3/5" />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
        )}
      </div>
      </div>
      {footer && <div className="flex w-full max-w-[320px] shrink-0 flex-col items-center gap-2">{footer}</div>}
    </div>
  );
}

const CALL_KEYS = [
  { icon: faMicrophoneSlash, label: 'Mute' },
  { icon: faGrid, label: 'Keypad' },
  { icon: faVolume, label: 'Speaker' },
];

/** The call screen: the caller large with a calling pulse, the messages as cards, the call buttons. */
function CallScreen({ sender, status, messages, empty, reduced }: { sender: string; status?: ReactNode; messages: PhonePreviewMessage[]; empty?: ReactNode; reduced: boolean }) {
  return (
    <div className="flex flex-1 flex-col overflow-hidden rounded-[36px]">
      <div className="flex flex-col items-center gap-1.5 px-4 pb-4 pt-[12%]">
        <span className="relative mb-2 flex">
          {!reduced && <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-[var(--ds-bg-surface-gray-fill-tertiary)] [animation-duration:2s]" />}
          <Avatar size="xl" name={sender} />
        </span>
        <span className="ds-text-p-md max-w-full truncate font-semibold text-text-primary" title={sender}>{sender}</span>
        {status && <span className="ds-text-p-xs text-center text-text-tertiary">{status}</span>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col justify-center gap-2 overflow-y-auto px-3 [scrollbar-width:none]">
        {messages.length === 0 && empty && <div className="ds-text-p-sm px-4 text-center text-text-tertiary">{empty}</div>}
        {messages.map(m => (
          <div key={m.id} className="flex flex-col gap-1 rounded-[20px] bg-[var(--sys-surface-sunken)] px-3.5 py-3">
            {m.meta && <span className="ds-text-p-xs font-medium text-text-tertiary">{m.meta}</span>}
            <span className="ds-text-p-sm line-clamp-6 whitespace-pre-wrap break-words text-text-primary">{m.text}</span>
          </div>
        ))}
      </div>
      <div aria-hidden className="flex flex-col items-center gap-4 px-4 pb-[10%] pt-4">
        <div className="flex gap-5">
          {CALL_KEYS.map(k => (
            <span key={k.label} title={k.label} className="flex size-10 items-center justify-center rounded-full bg-[var(--sys-surface-sunken)] text-text-secondary">
              <FontAwesomeIcon icon={k.icon} className="size-4" />
            </span>
          ))}
        </div>
        <span className="flex size-12 items-center justify-center rounded-full bg-red-shades-base text-generic-white">
          <FontAwesomeIcon icon={faPhoneHangup} className="size-5" />
        </span>
      </div>
    </div>
  );
}
