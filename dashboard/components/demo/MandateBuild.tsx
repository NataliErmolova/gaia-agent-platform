'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CalendarDays, Check, CreditCard, Headphones, Lock, Sparkles, Tag } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChatThread } from '@/components/app/chat';
import { IconDisc } from '@/components/app/blocks';
import { StatusPill } from '@/components/ui/badge';
import { Card, CardHeader } from '@/components/ui/card';
import type { MandateTerms, Phrase } from '@/lib/api';
import { makeT, type Lang } from '@/lib/i18n';
import { DURATION, MANDATE_BUILD, SPRING } from '@/lib/motion';

/*
  How the person's words become a signed mandate. Each phrase of the message lights up in turn, a violet line
  travels from it to the mandate row it becomes, and the row lands as the line arrives; then "Signed".
  The agent only starts after this (the Live screen asks the runner to wait MANDATE_BUILD_TOTAL_MS).
  Replays show the finished state. Reduced motion: no travelling line, rows fade in on the same beat.
*/

type Key = 'category' | 'feature' | 'total' | 'delivery' | 'pay' | 'limit';
const ORDER: Key[] = ['category', 'feature', 'total', 'delivery', 'pay', 'limit'];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The person's message, written from the mandate's own terms so every phrase matches a row. */
export function instructionParts(t: MandateTerms): { text: string; key?: Key }[] {
  const cur = t.currency ?? 'GEL';
  const installments = (t.payment_methods ?? []).includes('installment');
  const feature = t.required_features?.[0];
  const parts: { text: string; key?: Key }[] = [{ text: `Wireless ${t.category ?? 'headphones'}`, key: 'category' }];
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

/** A Georgian request is shown as the backend wrote it; an English one is written from the terms. */
const GEORGIAN = /[\u10A0-\u10FF]/;

/** The Control Tower's phrase fields, as the rows they become. */
const FIELD_KEY: Record<string, Key> = {
  category: 'category', required_features: 'feature', max_total: 'total', deliver_by: 'delivery', max_monthly: 'pay', auto_buy_limit: 'limit',
};

/** The shopper's real instruction, cut at the phrases the Control Tower found (any language). */
export function partsFromPhrases(instruction: string, phrases: Phrase[]): { text: string; key?: Key }[] {
  const parts: { text: string; key?: Key }[] = [];
  let at = 0;
  const seen = new Set<Key>();
  for (const p of [...phrases].sort((a, b) => a.start - b.start)) {
    const key = FIELD_KEY[p.field];
    if (!key || seen.has(key) || p.start < at) continue;
    seen.add(key);
    if (p.start > at) parts.push({ text: instruction.slice(at, p.start) });
    parts.push({ text: instruction.slice(p.start, p.start + p.length), key });
    at = p.start + p.length;
  }
  if (at < instruction.length) parts.push({ text: instruction.slice(at) });
  return parts;
}

function rowsFor(t: MandateTerms, lang: Lang): Record<Key, { icon: ReactNode; label: string; value: string }> {
  const tt = makeT(lang);
  const w = tt.t;
  const installments = (t.payment_methods ?? []).includes('installment');
  const feature = t.required_features?.[0];
  return {
    category: { icon: <Headphones />, label: w.lookingFor, value: lang === 'ka' ? w.headphones : cap(t.category ?? 'headphones') },
    feature: { icon: <Sparkles />, label: w.mustHave, value: lang === 'ka' && feature === 'noise cancelling' ? w.noiseCancelling : cap(feature ?? '—') },
    total: { icon: <Tag />, label: w.maxTotal, value: `${tt.money(t.max_total)} ${w.withDelivery}` },
    delivery: { icon: <CalendarDays />, label: w.arrivesBy, value: tt.day(t.deliver_by) || '—' },
    pay: { icon: <CreditCard />, label: w.payWith, value: installments ? `${w.installments} ≤ ${tt.money(t.max_monthly)}${w.perMonth}` : w.savedCard },
    limit: { icon: <Check />, label: w.askAbove, value: tt.money(t.auto_buy_limit) },
  };
}

export interface MandateBuildProps {
  terms: MandateTerms;
  /** Play the build (a run started here just now). Otherwise show it finished. */
  animate: boolean;
  signed?: boolean;
  /** Called once the build is finished (immediately when not animating). */
  onDone?: () => void;
  /** The site's language (labels and values).*/
  lang?: Lang;
  /** The real instruction and the phrases the Control Tower found in it; used for Georgian. */
  instruction?: string;
  phrases?: Phrase[];
}

export function MandateBuild({ terms, animate, signed = true, onDone, lang = 'en', instruction, phrases }: MandateBuildProps) {
  const reduced = useReducedMotion() ?? false;
  const w = makeT(lang).t;
  const parts = useMemo(
    () => (instruction && phrases?.length && GEORGIAN.test(instruction) ? partsFromPhrases(instruction, phrases) : instructionParts(terms)),
    [terms, instruction, phrases]);
  const rows = useMemo(() => rowsFor(terms, lang), [terms, lang]);
  const keys = ORDER.filter(k => parts.some(p => p.key === k));
  const total = keys.length;
  // step: how many rows have landed; `total + 1` = signed.
  const [step, setStep] = useState(animate ? 0 : total + 1);
  const [active, setActive] = useState(-1);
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

  // The line: from the active phrase (under its bubble) down a rail on the right, into its row.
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
      const rects = phrase.getClientRects();
      const last = rects[rects.length - 1] ?? phrase.getBoundingClientRect();
      const r = row.getBoundingClientRect();
      const c = card.getBoundingClientRect();
      const bubble = phrase.closest<HTMLElement>('[data-bubble]')?.getBoundingClientRect();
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
            className="-mx-0.5 rounded-md px-0.5 transition-[background-color,color] duration-200 [box-decoration-break:clone]"
            style={{
              backgroundColor: lit ? 'rgba(255,255,255,1)' : 'rgba(255,255,255,0)',
              color: lit ? '#0b1d2e' : undefined,
              textDecorationLine: landed && animate && step <= total && !lit ? 'underline' : undefined,
              textDecorationColor: 'rgb(var(--primary-foreground) / 0.7)',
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
      <ChatThread messages={[{ id: 'ask', from: 'me', text }]} label={w.yourInstructions} />
      <Card data-mandate-card className="gap-2 p-3">
        <CardHeader icon={<Lock />} title={w.mandate} actions={
          <AnimatePresence>
            {step > total && signed && (
              <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={SPRING.snappy}>
                <StatusPill tone="success">{w.signed}</StatusPill>
              </motion.span>
            )}
          </AnimatePresence>
        } />
        <div className="flex min-w-0 flex-col">
          {keys.map((k, i) => {
            const row = rows[k];
            const shown = i < step;
            const landing = animate && i === step - 1 && step <= total;
            return (
              <motion.div key={k} data-row={k} initial={false} className="relative"
                animate={shown ? { opacity: 1, x: 0 } : { opacity: 0, x: reduced ? 0 : 8 }}
                transition={shown ? { ...SPRING.smooth, opacity: { duration: DURATION.in } } : { duration: 0 }}>
                <div className="flex min-w-0 items-center gap-3 rounded-xl px-2 py-1.5">
                  <IconDisc icon={row.icon} size={28} />
                  <span className="shrink-0 text-sm text-muted-foreground">{row.label}</span>
                  <span className="min-w-0 flex-1 text-right text-sm font-semibold tabular-nums">{row.value}</span>
                </div>
                <AnimatePresence>
                  {landing && !reduced && (
                    <motion.span aria-hidden className="pointer-events-none absolute inset-0 rounded-xl border-2 border-accent bg-accent/10"
                      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: MANDATE_BUILD.step - MANDATE_BUILD.draw } }}
                      transition={{ duration: DURATION.in }} />
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
      </Card>
      {/* The travelling line, over everything, never catching the pointer. GAIA violet, so it never blends with the blue bubble. */}
      <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible">
        <AnimatePresence>
          {path && (
            <motion.g key={activeKey} exit={{ opacity: 0, transition: { duration: DURATION.out } }}>
              <motion.circle cx={path.start[0]} cy={path.start[1]} r={3.5} fill="rgb(var(--accent))" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={SPRING.snappy} />
              <motion.path d={path.d} fill="none" stroke="rgb(var(--accent))" strokeWidth={2.5} strokeLinecap="round"
                initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: MANDATE_BUILD.draw, ease: 'easeInOut' }} />
              <motion.circle cx={path.end[0]} cy={path.end[1]} r={4.5} fill="rgb(var(--accent))"
                initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: MANDATE_BUILD.draw, ...SPRING.snappy }} />
            </motion.g>
          )}
        </AnimatePresence>
      </svg>
    </div>
  );
}
