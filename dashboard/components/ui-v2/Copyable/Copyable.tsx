'use client';

import React, { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck } from '@/components/system/icons';
import { affordance, redactText, useAiPrimitive, useAiRegion } from '@/lib/ai';
import type { AiHint } from '@/lib/ai';
import { aiAnchor, aiRef, shownText } from '@/components/ui/aiPrimitiveProps';

const TRANSITION = { duration: 0.18, ease: [0.16, 1, 0.3, 1] as const };
const HINT_SPRING = { type: 'spring' as const, stiffness: 460, damping: 22, mass: 0.9 };
const HINT_DURATION_MS = 1400;

export interface CopyableProps {
  value: string;
  children?: ReactNode;
  className?: string;
  disableIcon?: boolean;
  hintLabel?: string;
  onCopy?: () => void;
  /**
   * How the value describes itself to the assistant inside an `AiRegion` (`@/lib/ai`): readable
   * text (self-authorising URLs and tokens stripped) with a `copy` (effect `read`). Mark a secret
   * with `ai={{ sensitive: true }}` (or an `AiSensitive` ancestor): its text then never enters the
   * label or state and copy is not offered. Labelled by `ai.label`, else its caption.
   */
  ai?: AiHint;
}

/**
 * Clipboard write with the legacy fallback. `navigator.clipboard` is undefined outside a secure
 * context (plain http on a LAN address, which is how the dev box is reached), so the async API alone
 * silently copies nothing there.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy fallback below.
    }
  }
  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '0';
  textarea.style.opacity = '0';
  textarea.style.pointerEvents = 'none';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

export function Copyable({
  value,
  children,
  className,
  disableIcon = true,
  hintLabel = 'Copied',
  onCopy,
  ai,
}: CopyableProps) {
  const [showHint, setShowHint] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const triggerCopy = useCallback(async () => {
    if (!value) return;
    setShowHint(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setShowHint(false), HINT_DURATION_MS);
    const ok = await copyToClipboard(value);
    if (ok) onCopy?.();
  }, [onCopy, value]);

  // Decided here as well as in the hook: a sealed value must not even be handed to the hook.
  const region = useAiRegion();
  const sealed = ai !== false && (ai?.sensitive === true || region?.sensitive === true);
  const caption = sealed ? undefined : shownText(children ?? value);
  const aiBinding = useAiPrimitive<HTMLSpanElement>(
    sealed
      ? { primitive: 'copyable', label: 'Secret value' }
      : {
          primitive: 'copyable',
          children: caption,
          text: value ? redactText(value) : undefined,
          affordances: value
            ? [affordance({ name: 'copy', kind: 'invoke', effect: 'read', description: 'Copy to the clipboard' })]
            : [],
          onInvoke: name => {
            if (name === 'copy') void triggerCopy();
          },
        },
    ai
  );

  const handleClick = useCallback(
    (event: React.MouseEvent<HTMLSpanElement>) => {
      event.stopPropagation();
      void triggerCopy();
    },
    [triggerCopy]
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLSpanElement>) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        void triggerCopy();
      }
    },
    [triggerCopy]
  );

  return (
    <span className="relative inline-flex min-w-0 max-w-full">
      <motion.span
        ref={aiRef(aiBinding)}
        {...aiAnchor(aiBinding.props)}
        role="button"
        tabIndex={0}
        whileTap={{ scale: 0.97 }}
        transition={TRANSITION}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        className={`inline-flex min-w-0 max-w-full cursor-pointer select-none items-center outline-none ${className ?? ''}`}
        title={`Copy ${value}`}
        aria-label={`Copy ${value}`}
      >
        {children ?? value}
      </motion.span>
      <AnimatePresence>
        {showHint && (
          <motion.span
            key="copy-hint"
            // The -50% centring lives in the motion values: framer writes the whole `transform`, so a
            // `-translate-x-1/2` class here was overwritten and the hint started at the centre instead.
            initial={{ opacity: 0, x: '-50%', y: 6, scale: 0.7 }}
            animate={{ opacity: 1, x: '-50%', y: 0, scale: 1 }}
            exit={{ opacity: 0, x: '-50%', y: 4, scale: 0.85, transition: TRANSITION }}
            transition={HINT_SPRING}
            className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 whitespace-nowrap"
          >
            <span className="relative inline-flex items-center gap-1 rounded-full border border-stroke-secondary bg-bg-solid-primary py-1 px-2 text-[11px] font-semibold text-text-primary shadow-depth-2">
              {!disableIcon && (<motion.span
                initial={{ scale: 0, rotate: -45 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ ...HINT_SPRING, delay: 0.05 }}
                className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-green-shades-base text-generic-white"
              >
                <FontAwesomeIcon icon={faCheck} className="h-2 w-2" />
              </motion.span>)}
              {hintLabel}
              <span
                aria-hidden
                className="absolute left-1/2 top-full h-2 w-2 -translate-x-1/2 -translate-y-1/2 rotate-45 border-b border-r border-stroke-secondary bg-bg-solid-primary"
              />
            </span>
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

export default Copyable;
