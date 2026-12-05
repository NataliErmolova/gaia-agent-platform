'use client';

import { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { DEMO_POINTER, DURATION, SPRING } from '@/components/system';

/*
  The presentation's hand: a pointer that travels to a button, presses it and fades. The tap calls the
  same function the button calls (the endpoints a person would hit); the pointer only shows it.
*/

const wait = (s: number) => new Promise<void>(r => window.setTimeout(r, s * 1000));

export function useDemoPointer() {
  const reduced = useReducedMotion() ?? false;
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [pressing, setPressing] = useState(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const cancelled = useRef(0);

  /** Moves to the element, presses, runs `act`. Resolves false if the element isn't there or it was cancelled. */
  const tap = useCallback(async (selector: string, act: () => unknown): Promise<boolean> => {
    const token = ++cancelled.current;
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) return false;
    el.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
    await wait(0.3);
    if (token !== cancelled.current) return false;
    const r = el.getBoundingClientRect();
    const target = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    if (!last.current) {
      // Enter from below the target, so the travel is visible.
      setPos({ x: target.x + 60, y: target.y + 120 });
      await wait(DURATION.in);
    }
    setPos(target);
    last.current = target;
    await wait(reduced ? DURATION.in : DEMO_POINTER.travel);
    if (token !== cancelled.current) return false;
    setPressing(true);
    await wait(DEMO_POINTER.press);
    setPressing(false);
    await act();
    await wait(DEMO_POINTER.linger);
    if (token === cancelled.current) {
      setPos(null);
      last.current = null;
    }
    return true;
  }, [reduced]);

  const cancel = useCallback(() => {
    cancelled.current++;
    setPos(null);
    setPressing(false);
    last.current = null;
  }, []);

  const node = typeof document === 'undefined' ? null : createPortal(
    <AnimatePresence>
      {pos && (
        <motion.div key="pointer" aria-hidden className="pointer-events-none fixed left-0 top-0 z-[2147483000]"
          initial={{ opacity: 0, x: pos.x, y: pos.y }} animate={{ opacity: 1, x: pos.x, y: pos.y }} exit={{ opacity: 0, transition: { duration: DURATION.out } }}
          transition={{ x: reduced ? { duration: 0 } : SPRING.smooth, y: reduced ? { duration: 0 } : SPRING.smooth, opacity: { duration: DURATION.in } }}>
          <motion.span className="absolute -left-5 -top-5 size-10 rounded-full bg-[var(--ds-bg-states-indigo-solid-default)]"
            initial={false} animate={{ scale: pressing ? 1.3 : 0.6, opacity: pressing ? 0.35 : 0 }} transition={SPRING.snappy} />
          <motion.svg width="28" height="28" viewBox="0 0 24 24" className="relative -translate-x-1 -translate-y-1 drop-shadow-md"
            initial={false} animate={{ scale: pressing ? 0.86 : 1 }} transition={SPRING.snappy} style={{ transformOrigin: '4px 4px' }}>
            <path d="M4 2.5 19.5 11l-6.6 1.6-3 6.4L4 2.5Z" fill="var(--ds-text-default-primary)" stroke="var(--ds-bg-surface-white-solid, white)" strokeWidth="1.6" strokeLinejoin="round" />
          </motion.svg>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );

  return { node, tap, cancel };
}
