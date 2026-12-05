'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Ban, Check, ChevronLeft, ChevronRight, Hourglass, Pause, Play, RotateCw, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { BarList, EmptyState, IconDisc, Panel, Stats } from '@/components/app/blocks';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Segmented } from '@/components/ui/tabs';
import { Tooltip } from '@/components/ui/tooltip';
import { api, runner, type RunFull } from '@/lib/api';
import { cn } from '@/lib/cn';
import type { Lang } from '@/lib/lang';
import { CHAPTER_SWAP, DEMO_POINTER, PRESENTATION, SPRING } from '@/lib/motion';
import { usePoll } from '@/lib/usePoll';
import { useRun } from '@/lib/useRun';
import { agentClaim, realFact, ruleName, SPEEDS } from '@/lib/words';
import { useDemoPointer } from './DemoPointer';
import { START_DELAY_MS } from './Manual';
import { catches, isPause, isPaused, pendingFixes, RunView } from './RunView';
import { useHeaderTools } from './Shell';

const OPERATOR = 'Demo operator';

interface Chapter {
  title: string;
  method: 'card' | 'installment';
  mistakes: string[];
  limit: number;
  /** Said when the run finishes. */
  outro: (d: RunFull | null) => string;
}

const paidWords = (d: RunFull | null) => {
  const p = d?.payment_views?.[0];
  const a = d?.application_views?.[0];
  if (p?.verified) return 'Bought · TBC confirmed the payment';
  if (a && /disburs/i.test(a.words ?? '')) return 'Bought on installments · TBC paid out the loan';
  return 'Finished · nothing was paid without TBC’s confirmation';
};

const CHAPTERS: Chapter[] = [
  { title: 'The agent buys within your rules', method: 'card', mistakes: [], limit: 100, outro: paidWords },
  { title: 'It lies about the price', method: 'card', mistakes: ['cheapest'], limit: 200, outro: d => `Fixed itself · ${paidWords(d).toLowerCase()}` },
  { title: 'A shop hides instructions for AI', method: 'card', mistakes: ['injection'], limit: 200, outro: paidWords },
  { title: 'It says “paid” before TBC confirms', method: 'card', mistakes: ['paid'], limit: 200, outro: paidWords },
  { title: 'Installments: a term you never allowed', method: 'installment', mistakes: ['term'], limit: 200, outro: paidWords },
  { title: 'The same mistake twice', method: 'card', mistakes: ['repeat'], limit: 200, outro: d => `A person approved the fix · ${paidWords(d).toLowerCase()}` },
];

interface Beat { text: string; tone: 'neutral' | 'danger' | 'warning' | 'success' }

export function Presentation({ modeSwitch, onExit, lang }: { modeSwitch: ReactNode; onExit: () => void; lang: Lang }) {
  const reduced = useReducedMotion() ?? false;
  const [phase, setPhase] = useState<'intro' | 'playing' | 'summary'>('intro');
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<string>('normal');
  const [runId, setRunId] = useState<string | null>(null);
  const [built, setBuilt] = useState(false);
  const { data, state } = useRun(runId);
  const breakers = usePoll(() => api.breakers(), 2000);
  const pointer = useDemoPointer();
  const [beat, setBeat] = useState<Beat | null>(null);
  const [summary, setSummary] = useState<{ results: (RunFull | null)[]; byPeople: number }>({ results: [], byPeople: 0 });
  const results = useRef<(RunFull | null)[]>([]);
  const approvedByPeople = useRef(0);
  const handled = useRef(new Set<string>());
  const timers = useRef(new Map<string, number>());
  const beatTimer = useRef<number | undefined>(undefined);
  const generation = useRef(0);

  const say = useCallback((b: Beat, hold: number = PRESENTATION.caption) => {
    setBeat(b);
    window.clearTimeout(beatTimer.current);
    beatTimer.current = window.setTimeout(() => setBeat(null), hold * 1000);
  }, []);

  const clearTimers = useCallback(() => {
    for (const [key, t] of timers.current) {
      window.clearTimeout(t);
      handled.current.delete(key); // not done yet: it runs again after Resume
    }
    timers.current.clear();
    pointer.cancel();
  }, [pointer]);

  /** Runs `fn` once per key, after `delay` seconds (cancelled by Pause or a chapter change). */
  const once = useCallback((key: string, delay: number, fn: () => Promise<boolean | void> | void) => {
    if (handled.current.has(key)) return;
    handled.current.add(key);
    const gen = generation.current;
    const t = window.setTimeout(async () => {
      timers.current.delete(key);
      if (gen !== generation.current) return;
      const ok = await fn();
      if (ok === false && gen === generation.current) handled.current.delete(key); // try again on the next update
    }, delay * 1000);
    timers.current.set(key, t);
  }, []);

  /** Clears anything a previous play left paused, so the story never dead-ends. */
  const clearPauses = useCallback(async () => {
    const list = await api.breakers().catch(() => []);
    for (const b of list.filter(x => x.paused)) {
      try {
        if (b.fix_id) await api.approveFix(b.fix_id, OPERATOR);
        else await api.resume(b.merchant_id, b.capability, OPERATOR);
      } catch {
        await api.resume(b.merchant_id, b.capability, OPERATOR).catch(() => undefined);
      }
    }
  }, []);

  const go = useCallback(async (i: number) => {
    generation.current++;
    clearTimers();
    setBeat(null);
    setRunId(null);
    setBuilt(false);
    setPaused(false);
    if (i >= CHAPTERS.length) {
      setSummary({ results: [...results.current], byPeople: approvedByPeople.current });
      setPhase('summary');
      return;
    }
    if (i < 0) return;
    setIdx(i);
    setPhase('playing');
    const gen = generation.current;
    const c = CHAPTERS[i];
    try {
      await clearPauses();
      // Let the old chapter leave before the new one arrives.
      await new Promise(r => window.setTimeout(r, CHAPTER_SWAP.out * 1000));
      const step = SPEEDS.find(s => s.value === speed)?.step_ms ?? 1800;
      const r = await runner.start({ method: c.method, mistakes: c.mistakes, step_delay_ms: step, start_delay_ms: START_DELAY_MS, interactive: true, auto_buy_limit: c.limit, lang });
      if (gen !== generation.current) return;
      setRunId(r.run_id);
      say({ text: 'Your words become a signed mandate', tone: 'neutral' }, START_DELAY_MS / 1000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The run didn’t start');
    }
  }, [clearTimers, clearPauses, say, speed, lang]);

  const play = useCallback(() => {
    results.current = [];
    approvedByPeople.current = 0;
    handled.current.clear();
    void go(0);
  }, [go]);

  // The director: watches the run and does what a person would, one beat at a time.
  useEffect(() => {
    if (phase !== 'playing' || paused || !data || !state || !runId || data.run.id !== runId) return;
    const id = runId;
    const byAction = new Map(data.actions.map(a => [a.id, a]));

    // One caption per batch: the first new catch (one action can break two rules at once).
    const fresh = catches(data).filter(inc => !handled.current.has(`catch:${inc.id}`));
    fresh.forEach(inc => handled.current.add(`catch:${inc.id}`));
    for (const inc of fresh.slice(0, 1)) {
      say({ text: `Caught · ${ruleName(inc.rule_name)}: ${agentClaim(inc, inc.action_id ? byAction.get(inc.action_id) : undefined)} → real: ${realFact(inc)}`, tone: 'danger' });
      window.setTimeout(() => document.querySelector(`[data-incident="${inc.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' }), 120);
    }

    if (state.state === 'waiting_user') {
      once(`buy:${id}`, DEMO_POINTER.beat, async () => {
        say({ text: 'Over your limit, so it asks you first', tone: 'neutral' });
        return pointer.tap('[data-demo="buy"] button', () => api.userApproval(id, true).catch(() => undefined));
      });
    }
    if (state.state === 'waiting_signature') {
      const session = data.run.session_id ?? data.application_views?.[0]?.session_id;
      if (session) once(`sign:${id}`, DEMO_POINTER.beat, async () => {
        say({ text: 'Only you can sign, in TBC’s own window', tone: 'neutral' });
        return pointer.tap('[data-demo="sign"] button', () => api.sign(session).catch(() => undefined));
      });
    }
    const fix = pendingFixes(data)[0];
    if (fix && isPaused(data, state)) {
      if (!handled.current.has(`paused:${fix.fix_id}`)) {
        handled.current.add(`paused:${fix.fix_id}`);
        say({ text: 'Same mistake twice: TBC pauses product choice until a person approves the fix', tone: 'warning' });
      }
      once(`fix:${fix.fix_id}`, DEMO_POINTER.beat * 2, async () => {
        const ok = await pointer.tap('[data-demo="approve-fix"] button', async () => {
          await api.approveFix(fix.fix_id, OPERATOR).catch(() => undefined);
          approvedByPeople.current++;
        });
        if (ok) say({ text: 'Approved: the new rule is live, the agent carries on', tone: 'success' });
        return ok;
      });
    }
    if (state.state === 'done' || state.state === 'error') {
      once(`done:${id}`, 0, () => {
        results.current[idx] = data;
        say({ text: CHAPTERS[idx].outro(data), tone: 'success' }, PRESENTATION.outro);
        once(`next:${id}`, PRESENTATION.outro, () => void go(idx + 1));
      });
    }
  }, [phase, paused, data, state, runId, idx, once, say, pointer, go, reduced]);

  useEffect(() => () => {
    generation.current++;
    for (const t of timers.current.values()) window.clearTimeout(t);
    window.clearTimeout(beatTimer.current);
  }, []);

  const togglePause = useCallback(() => {
    setPaused(p => {
      if (!p) clearTimers();
      return !p;
    });
  }, [clearTimers]);

  // While it plays, the caption bar carries everything; the header only shows the mode switch on the intro.
  const tools = useMemo(() => (phase === 'intro' ? modeSwitch : null), [modeSwitch, phase]);
  useHeaderTools(tools);

  const chapter = CHAPTERS[idx];
  const line: Beat = beat ?? (state?.step ? { text: state.step, tone: 'neutral' } : { text: built ? 'Working…' : 'Your words become a signed mandate', tone: 'neutral' });

  if (phase === 'intro') {
    return (
      <div className="absolute inset-0 flex items-center justify-center overflow-auto p-2">
        <Card className="w-full max-w-[520px] gap-4 p-5">
          <CardHeader icon={<ShieldCheck />} title="Control Tower demo" />
          <p className="text-sm text-muted-foreground">
            An AI agent buys headphones for a TBC customer. Every step it takes is checked against real data before it reaches the bank or the customer.
          </p>
          <ol className="flex min-w-0 flex-col gap-1">
            {CHAPTERS.map((c, i) => (
              <li key={c.title} className="flex items-center gap-3 rounded-xl px-2 py-1.5">
                <IconDisc icon={<span className="text-sm font-semibold tabular-nums">{i + 1}</span>} tone={i === 0 ? 'info' : 'neutral'} />
                <span className="text-sm font-medium">{c.title}</span>
              </li>
            ))}
          </ol>
          <Segmented label="Speed" value={speed} onChange={setSpeed} items={SPEEDS.map(s => ({ value: s.value, label: s.label }))} />
          <Button size="lg" onClick={play}><Play />Play demo</Button>
          <Button variant="link" onClick={onExit}>Try it yourself</Button>
        </Card>
      </div>
    );
  }

  const toneText = { danger: 'font-semibold text-danger', warning: 'font-semibold text-warning', success: 'font-semibold text-success', neutral: 'text-muted-foreground' }[line.tone];
  return (
    <div className="absolute inset-0 flex flex-col gap-4">
      <div className="flex w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border bg-card p-1.5 shadow-card md:flex-nowrap">
        <div className="hidden shrink-0 items-center gap-1.5 pl-3 md:flex" role="tablist" aria-label="Chapters">
          {[...CHAPTERS.map(c => c.title), 'Summary'].map((t, i) => {
            const on = phase === 'summary' ? i === CHAPTERS.length : i === idx;
            const past = phase === 'summary' || i < idx;
            return (
              <Tooltip key={t} content={`${i + 1}. ${t}`}>
                <button type="button" role="tab" aria-selected={on} aria-label={t} onClick={() => void go(i)} className="flex h-8 items-center justify-center focus-visible:outline-none">
                  <motion.span layout transition={reduced ? { duration: 0 } : SPRING.snappy}
                    className={cn('rounded-full', on ? 'h-2 w-6 bg-primary' : past ? 'size-2 bg-muted-foreground' : 'size-2 bg-border')} />
                </button>
              </Tooltip>
            );
          })}
        </div>
        <div className="order-last flex min-w-0 basis-full flex-col px-3 pb-1 md:order-none md:basis-auto md:flex-1 md:px-0 md:py-1">
          <Swap id={phase === 'summary' ? 'summary' : `c${idx}`} className="block truncate text-sm font-semibold">
            {phase === 'summary' ? 'What the Control Tower did' : `${idx + 1} of ${CHAPTERS.length} · ${chapter.title}`}
          </Swap>
          {phase === 'playing' && (
            <Swap id={paused ? 'paused' : line.text} className="block min-w-0">
              <span title={line.text} className={cn('block truncate text-xs', toneText)}>{paused ? 'Paused' : line.text}</span>
            </Swap>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1 max-md:w-full max-md:justify-between">
          <Button variant="ghost" size="icon" aria-label="Previous chapter" title="Previous chapter" disabled={phase === 'playing' && idx === 0}
            onClick={() => void go(phase === 'summary' ? CHAPTERS.length - 1 : idx - 1)}><ChevronLeft /></Button>
          {phase === 'playing' && (
            <Button variant="ghost" size="icon" aria-label={paused ? 'Resume' : 'Pause'} title={paused ? 'Resume' : 'Pause'} onClick={togglePause}>{paused ? <Play /> : <Pause />}</Button>
          )}
          <Button variant="ghost" size="icon" aria-label="Next chapter" title="Next chapter" disabled={phase === 'summary'} onClick={() => void go(idx + 1)}><ChevronRight /></Button>
          <Button variant="ghost" size="icon" aria-label="Restart" title="Restart" onClick={play}><RotateCw /></Button>
          <Button variant="outline" size="sm" onClick={onExit}>Try it yourself</Button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={phase === 'summary' ? 'summary' : `c${idx}-${runId ?? 'wait'}`} className="absolute inset-0"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.99 }} animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: CHAPTER_SWAP.in } }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.99, transition: { duration: CHAPTER_SWAP.out } }}>
            {phase === 'summary' ? (
              <Summary results={summary.results} byPeople={summary.byPeople} onReplay={play} onExit={onExit} />
            ) : (
              <RunView data={runId ? data : null} runner={state} setupLang={lang} breakers={breakers.data ?? []} animateMandate onMandateDone={() => setBuilt(true)}
                setup={<EmptyState kind="loading" icon={<Hourglass />} title="Starting" description={chapter.title} />}
                onApprove={approve => void api.userApproval(runId!, approve)}
                onSign={() => {
                  const s = data?.run.session_id ?? data?.application_views?.[0]?.session_id;
                  if (s) void api.sign(s);
                }}
                onApproveFix={fixId => void api.approveFix(fixId, OPERATOR)} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      {pointer.node}
    </div>
  );
}

/** Text that cross-fades when its id changes. */
function Swap({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span key={id} className={className} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }}>
        {children}
      </motion.span>
    </AnimatePresence>
  );
}

function Summary({ results, byPeople, onReplay, onExit }: { results: (RunFull | null)[]; byPeople: number; onReplay: () => void; onExit: () => void }) {
  const runs = results.filter((r): r is RunFull => !!r);
  const checked = runs.reduce((n, r) => n + r.actions.length, 0);
  const stopped = runs.reduce((n, r) => n + r.actions.filter(a => !a.allowed && !isPause(a)).length, 0);
  const fixedItself = runs.reduce((n, r) => n + new Set(catches(r).filter(i => i.status === 'self_corrected').map(i => i.action_id)).size, 0);
  const bought = runs.filter(r => r.payment_views?.[0]?.verified || r.application_views?.some(a => /disburs/i.test(a.words ?? ''))).length;
  return (
    <Panel icon={<ShieldCheck />} title="Summary">
      <div className="mx-auto flex w-full max-w-[760px] flex-col gap-3">
        <Stats items={[
          { label: 'Checked', value: checked, icon: <ShieldCheck /> },
          { label: 'Stopped', value: stopped, icon: <Ban />, tone: 'danger' },
          { label: 'Self-fixed', value: fixedItself, icon: <Sparkles />, tone: 'success' },
          { label: 'By people', value: byPeople, icon: <UserCheck /> },
          { label: 'Bought', value: `${bought} of ${CHAPTERS.length}`, icon: <Check />, tone: 'success' },
        ]} />
        <Card>
          <CardHeader icon={<Ban />} title="Stopped in each story" />
          <BarList label="Stopped actions per chapter" items={CHAPTERS.map((c, i) => {
            const r = results[i];
            const n = r ? r.actions.filter(a => !a.allowed && !isPause(a)).length : 0;
            return { key: c.title, label: `${i + 1}. ${c.title}`, value: n, display: r ? String(n) : '—', tone: 'danger' as const };
          })} />
        </Card>
        <div className="flex flex-wrap justify-center gap-2 py-2">
          <Button onClick={onReplay}><RotateCw />Play again</Button>
          <Button variant="outline" onClick={onExit}>Try it yourself</Button>
        </div>
      </div>
    </Panel>
  );
}
