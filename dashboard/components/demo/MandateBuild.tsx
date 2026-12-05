'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { ChatThread, IconDisc, ListRow, PanelCard, Presence, StatusPill, DURATION, MANDATE_BUILD, SPRING } from '@/components/system';
import { faCalendarDays, faCreditCard, faHeadphones, faLock, faTag, faCheck, faWandMagicSparkles } from '@/components/system/icons';
import type { MandateTerms } from '@/lib/api';
import { day, money } from '@/lib/words';

/*
  How the person's words become a signed mandate. Each phrase of the message lights up in turn, a line
  travels from it to the mandate row it becomes, and the row lands as the line arrives; then "Signed".
  The agent only starts after this (the Live screen asks the runner to wait MANDATE_BUILD_TOTAL_MS).
  Replays show the finished state. Reduced motion: no travelling line, rows fade in on the same beat.
*/

type Key = 'category' | 'feature' | 'total' | 'delivery' | 'pay' | 'limit';
const ORDER: Key[] = ['category', 'feature', 'total', 'delivery', 'pay', 'limit'];

const fa = (i: Parameters<typeof FontAwesomeIcon>[0]['icon']) => <FontAwesomeIcon icon={i} />;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The person's message, written from the mandate's own terms so every phrase matches a row. */
export function instructionParts(t: MandateTerms): { text: string; key?: Key }[] {
  const cur = t.currency ?? 'GEL';
  const installments = (t.payment_methods ?? []).includes('installment');
  const feature = t.required_features?.[0];
  const parts: { text: string; key?: Key }[] = [
    { text: `Wireless ${t.category ?? 'headphones'}`, key: 'category' },
  ];
  if (feature) parts.push({ text: ' with ' }, { text: feature, key: 'feature' });
  parts.push({ text: ', ' }, { text: `max ${t.max_total ?? 300} ${cur} including delivery`, key: 'total' });
  if (t.deliver_by) parts.push({ text: ', ' }, { text: 'delivered within a week', key: 'delivery' });
  parts.push({ text: '. ' });
  parts.push(installments && t.max_monthly
    ? { text: `Installments OK if under ${t.max_monthly} ${cur} a month`, key: 'pay' }
    : { text: 'Pay with my saved card', key: 'pay' });
  parts.push({ text: '. ' }, { text: `Buy by yourself up to ${t.auto_buy_limit ?? 200} ${cur}; above that, ask me`, key: 'limit' }, { text: '.' });
  return parts;
}

export const instructionText = (t: MandateTerms) => instructionParts(t).map(p => p.text).join('');

function rowsFor(t: MandateTerms): Record<Key, { icon: ReactNode; label: string; value: string }> {
  const cur = t.currency ?? 'GEL';
  const installments = (t.payment_methods ?? []).includes('installment');
  return {
    category: { icon: fa(faHeadphones), label: 'Looking for', value: cap(t.category ?? 'headphones') },
    feature: { icon: fa(faWandMagicSparkles), label: 'Must have', value: cap(t.required_features?.[0] ?? '—') },
    total: { icon: fa(faTag), label: 'Max total', value: `${money(t.max_total, cur)} with delivery` },
    delivery: { icon: fa(faCalendarDays), label: 'Arrives by', value: t.deliver_by ? day(t.deliver_by) : '—' },
    pay: {
      icon: fa(faCreditCard), label: 'Pay with',
      value: installments ? `Installments ≤ ${money(t.max_monthly, cur)}/mo` : 'Saved card',
    },
    limit: { icon: fa(faCheck), label: 'Ask me above', value: money(t.auto_buy_limit, cur) },
  };
}

export interface MandateBuildProps {
  terms: MandateTerms;
  /** Play the build (a run started here just now). Otherwise show it finished. */
  animate: boolean;
  signed?: boolean;
  /** Called once the build is finished (immediately when not animating). */
  onDone?: () => void;
}

export function MandateBuild({ terms, animate, signed = true, onDone }: MandateBuildProps) {
  const reduced = useReducedMotion() ?? false;
  const parts = useMemo(() => instructionParts(terms), [terms]);
  const rows = useMemo(() => rowsFor(terms), [terms]);
  const keys = ORDER.filter(k => parts.some(p => p.key === k));
  const total = keys.length;
  // step: how many rows have landed; `total + 1` = signed.
  const [step, setStep] = useState(animate ? 0 : total + 1);
  const [active, setActive] = useState<number>(-1);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });

  useEffect(() => {
    if (!animate) {
      doneRef.current?.();
      return;
    }
    const timers: number[] = [];
    const at = (s: number, fn: () => void) => timers.push(window.setTimeout(fn, s * 1000));
    keys.forEach((_, i) => {
      const start = MANDATE_BUILD.lead + i * MANDATE_BUILD.step;
      at(start, () => setActive(i));
      at(start + (reduced ? 0 : MANDATE_BUILD.draw), () => setStep(i + 1));
    });
    const end = MANDATE_BUILD.lead + total * MANDATE_BUILD.step;
    at(end, () => setActive(-1));
    at(end + MANDATE_BUILD.stamp, () => {
      setStep(total + 1);
      doneRef.current?.();
    });
    return () => timers.forEach(t => window.clearTimeout(t));
    // keys is derived from terms; the build plays once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animate, total, reduced]);

  // Geometry for the line: from the active phrase to its row, measured in the wrapper's box.
  const wrap = useRef<HTMLDivElement>(null);
  const [path, setPath] = useState<{ d: string; start: [number, number]; end: [number, number] } | null>(null);
  const activeKey = active >= 0 ? keys[active] : null;
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el || !activeKey || reduced) {
      setPath(null);
      return;
    }
    const measure = () => {
      const box = el.getBoundingClientRect();
      const phrase = el.querySelector<HTMLElement>(`[data-phrase="${activeKey}"]`);
      const row = el.querySelector<HTMLElement>(`[data-row="${activeKey}"]`);
      const card = el.querySelector<HTMLElement>('[data-mandate-card]');
      if (!phrase || !row || !card) return setPath(null);
      // A phrase can wrap: start under its last line.
      const rects = phrase.getClientRects();
      const last = rects[rects.length - 1] ?? phrase.getBoundingClientRect();
      const r = row.getBoundingClientRect();
      const c = card.getBoundingClientRect();
      // The line leaves from the bubble's lower edge, right under the phrase, so it never crosses the text.
      const bubble = phrase.closest<HTMLElement>('[data-ds-component="ChatThread"] > div > div')?.getBoundingClientRect();
      const sx = last.left + last.width / 2 - box.left;
      const sy = (bubble ? bubble.bottom : last.bottom) - box.top + 2;
      const rail = (r.right + c.right) / 2 - box.left;
      const ey = r.top + r.height / 2 - box.top;
      const ex = r.right - box.left - 4;
      const turn = Math.min(28, Math.max(8, (ey - sy) / 3));
      const d = [
        `M ${sx} ${sy}`,
        `C ${sx} ${sy + turn * 1.6}, ${rail} ${sy + turn * 0.4}, ${rail} ${sy + turn * 2}`,
        `L ${rail} ${ey - 10}`,
        `Q ${rail} ${ey}, ${rail - 10} ${ey}`,
        `L ${ex} ${ey}`,
      ].join(' ');
      setPath({ d, start: [sx, sy], end: [ex, ey] });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeKey, reduced]);

  const text = (
    <span>
      {parts.map((p, i) => {
        if (!p.key) return <span key={i}>{p.text}</span>;
        const idx = keys.indexOf(p.key);
        const lit = idx === active;
        const landed = idx < step;
        return (
          <span key={i} data-phrase={p.key}
            className="rounded-md px-0.5 -mx-0.5 transition-[background-color,color] duration-200 [box-decoration-break:clone] [-webkit-box-decoration-break:clone]"
            style={{
              backgroundColor: lit ? 'var(--sys-trace-highlight)' : 'transparent',
              color: lit ? 'var(--sys-trace-highlight-text)' : undefined,
              textDecorationLine: landed && animate && step <= total && !lit ? 'underline' : undefined,
              textDecorationStyle: 'solid',
              textDecorationColor: 'var(--sys-trace-highlight)',
              textDecorationThickness: 2,
              textUnderlineOffset: 3,
            }}>
            {p.text}
          </span>
        );
      })}
    </span>
  );

  return (
    <div ref={wrap} className="relative flex min-w-0 flex-col gap-2">
      <ChatThread messages={[{ id: 'ask', from: 'me', text }]} aria-label="Your instructions" />
      <div data-mandate-card>
        <PanelCard title="Mandate" icon={fa(faLock)} size="sm"
          actions={
            <Presence show={step > total && signed} preset="pop">
              <StatusPill tone="success">Signed</StatusPill>
            </Presence>
          }>
          <div className="flex min-w-0 flex-col gap-1">
            {keys.map((k, i) => {
              const row = rows[k];
              const shown = i < step;
              const landing = animate && i === step - 1 && step <= total;
              return (
                <motion.div key={k} data-row={k} initial={false} className="relative" 
                  animate={shown ? { opacity: 1, x: 0 } : { opacity: 0, x: reduced ? 0 : 8 }}
                  transition={shown ? { ...SPRING.smooth, opacity: { duration: DURATION.in } } : { duration: 0 }}>
                  <ListRow density="compact" leading={<IconDisc size={32} icon={row.icon} />} title={row.label}
                    trailing={<span className="ds-text-p-sm truncate text-right font-semibold tabular-nums text-text-primary">{row.value}</span>} />
                  <AnimatePresence>
                    {landing && !reduced && (
                      <motion.span aria-hidden className="pointer-events-none absolute inset-0 rounded-[var(--ds-radius-5xl)] border-2 border-[var(--sys-trace)] bg-[var(--sys-trace-glow)]"
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: MANDATE_BUILD.step - MANDATE_BUILD.draw } }}
                        transition={{ duration: DURATION.in }} />
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </div>
        </PanelCard>
      </div>
      {/* The travelling line, over everything, never catching the pointer. */}
      <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible">
        <AnimatePresence>
          {path && (
            <motion.g key={activeKey} initial={{ opacity: 1 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: DURATION.out } }}>
              <motion.circle cx={path.start[0]} cy={path.start[1]} r={3.5} fill="var(--sys-trace)" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={SPRING.snappy} />
              <motion.path d={path.d} fill="none" stroke="var(--sys-trace)" strokeWidth={2.5} strokeLinecap="round"
                initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: MANDATE_BUILD.draw, ease: 'easeInOut' }} />
              <motion.circle cx={path.end[0]} cy={path.end[1]} r={4.5} fill="var(--sys-trace)"
                initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: MANDATE_BUILD.draw, ...SPRING.snappy }} />
            </motion.g>
          )}
        </AnimatePresence>
      </svg>
    </div>
  );
}
