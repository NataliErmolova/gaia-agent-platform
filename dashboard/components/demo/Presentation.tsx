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
import { useT, type Lang, type T } from '@/lib/i18n';
import { CHAPTER_SWAP, DEMO_POINTER, PRESENTATION, SPRING } from '@/lib/motion';
import { usePoll } from '@/lib/usePoll';
import { useRun } from '@/lib/useRun';
import { agentClaim, realFact, SPEEDS } from '@/lib/words';
import { useDemoPointer } from './DemoPointer';
import { START_DELAY_MS } from './Manual';
import { catches, isPause, isPaused, pendingFixes, RunView } from './RunView';
import { useHeaderTools } from './Shell';

const OPERATOR = 'Demo operator'; // recorded in the audit log under this name

interface Chapter {
  method: 'card' | 'installment';
  mistakes: string[];
  limit: number;
  /** Said when the run finishes. */
  outro: (d: RunFull | null, tt: T) => string;
}

const paidWords = (d: RunFull | null, tt: T) => {
  const p = d?.payment_views?.[0];
  const a = d?.application_views?.[0];
  if (p?.verified) return tt.t.beats.boughtCard;
  if (a && /disburs/i.test(a.words ?? '')) return tt.t.beats.boughtLoan;
  return tt.t.beats.finished;
};

/** Titles are in lib/i18n.ts (chapterTitles), in this order. */
const CHAPTERS: Chapter[] = [
  { method: 'card', mistakes: [], limit: 100, outro: paidWords },
  { method: 'card', mistakes: ['cheapest'], limit: 200, outro: (d, tt) => tt.t.beats.fixedItself(paidWords(d, tt).toLocaleLowerCase()) },
  { method: 'card', mistakes: ['injection'], limit: 200, outro: paidWords },
  { method: 'card', mistakes: ['paid'], limit: 200, outro: paidWords },
  { method: 'installment', mistakes: ['term'], limit: 200, outro: paidWords },
  { method: 'card', mistakes: ['repeat'], limit: 200, outro: (d, tt) => tt.t.beats.personApproved(paidWords(d, tt).toLocaleLowerCase()) },
];

interface Beat { text: string; tone: 'neutral' | 'danger' | 'warning' | 'success' }

export function Presentation({ modeSwitch, onExit, lang }: { modeSwitch: ReactNode; onExit: () => void; lang: Lang }) {
  const reduced = useReducedMotion() ?? false;
  const tt = useT();
  const { t } = tt;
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
      say({ text: t.beats.mandate, tone: 'neutral' }, START_DELAY_MS / 1000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t.runDidntStart);
    }
  }, [clearTimers, clearPauses, say, speed, lang, t]);

  const play = useCallback(() => {
    results.current = [];
    approvedByPeople.current = 0;
    handled.current.clear();
    // The story starts from scratch: rules approved in an earlier play are switched off, so chapter 6 asks again.
    void (async () => {
      const rules = await api.rules().catch(() => []);
      for (const r of rules.filter(x => x.kind === 'template' && x.status === 'active'))
        await api.disableRule(r.id, OPERATOR, 'The presentation replays the story from the start').catch(() => undefined);
      await go(0);
    })();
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
      say({ text: t.beats.caught(tt.rule(inc.rule_id, inc.rule_name), agentClaim(inc, inc.action_id ? byAction.get(inc.action_id) : undefined, tt), realFact(inc, tt)), tone: 'danger' });
      window.setTimeout(() => document.querySelector(`[data-incident="${inc.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' }), 120);
    }

    if (state.state === 'waiting_user') {
      once(`buy:${id}`, DEMO_POINTER.beat, async () => {
        say({ text: t.beats.asks, tone: 'neutral' });
        return pointer.tap('[data-demo="buy"] button', () => api.userApproval(id, true).catch(() => undefined));
      });
    }
    if (state.state === 'waiting_signature') {
      const session = data.run.session_id ?? data.application_views?.[0]?.session_id;
      if (session) once(`sign:${id}`, DEMO_POINTER.beat, async () => {
        say({ text: t.beats.sign, tone: 'neutral' });
        return pointer.tap('[data-demo="sign"] button', () => api.sign(session).catch(() => undefined));
      });
    }
    const fix = pendingFixes(data)[0];
    if (fix && isPaused(data, state)) {
      if (!handled.current.has(`paused:${fix.fix_id}`)) {
        handled.current.add(`paused:${fix.fix_id}`);
        say({ text: t.beats.pausedTwice, tone: 'warning' });
      }
      once(`fix:${fix.fix_id}`, DEMO_POINTER.beat * 2, async () => {
        const ok = await pointer.tap('[data-demo="approve-fix"] button', async () => {
          await api.approveFix(fix.fix_id, OPERATOR).catch(() => undefined);
          approvedByPeople.current++;
        });
        if (ok) say({ text: t.beats.approved, tone: 'success' });
        return ok;
      });
    }
    if (state.state === 'done' || state.state === 'error') {
      once(`done:${id}`, 0, () => {
        results.current[idx] = data;
        say({ text: CHAPTERS[idx].outro(data, tt), tone: 'success' }, PRESENTATION.outro);
        once(`next:${id}`, PRESENTATION.outro, () => void go(idx + 1));
      });
    }
  }, [phase, paused, data, state, runId, idx, once, say, pointer, go, reduced, t, tt]);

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

  const chapterTitle = t.chapterTitles[idx];
  const line: Beat = beat ?? (state?.step ? { text: tt.step(state.step), tone: 'neutral' } : { text: built ? t.working : t.beats.mandate, tone: 'neutral' });

  if (phase === 'intro') {
    return (
      <div className="absolute inset-0 flex items-center justify-center overflow-auto p-2">
        <Card className="w-full max-w-[520px] gap-4 p-5">
          <CardHeader icon={<ShieldCheck />} title={t.demoTitle} />
          <p className="text-sm text-muted-foreground">
            {t.demoIntro}
          </p>
          <ol className="flex min-w-0 flex-col gap-1">
            {CHAPTERS.map((c, i) => (
              <li key={i} className="flex items-center gap-3 rounded-xl px-2 py-1.5">
                <IconDisc icon={<span className="text-sm font-semibold tabular-nums">{i + 1}</span>} tone={i === 0 ? 'info' : 'neutral'} />
                <span className="text-sm font-medium">{t.chapterTitles[i]}</span>
              </li>
            ))}
          </ol>
          <Segmented label={t.speed} value={speed} onChange={setSpeed} items={SPEEDS.map(s => ({ value: s.value, label: tt.codes.speed[s.value] }))} />
          <Button size="lg" onClick={play}><Play />{t.playDemo}</Button>
          <Button variant="link" onClick={onExit}>{t.tryYourself}</Button>
        </Card>
      </div>
    );
  }

  const toneText = { danger: 'font-semibold text-danger', warning: 'font-semibold text-warning', success: 'font-semibold text-success', neutral: 'text-muted-foreground' }[line.tone];
  return (
    <div className="absolute inset-0 flex flex-col gap-4">
      <div className="flex w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border bg-card p-1.5 shadow-card md:flex-nowrap">
        <div className="hidden shrink-0 items-center gap-1.5 pl-3 md:flex" role="tablist" aria-label={t.chapters}>
          {[...t.chapterTitles, t.summary].map((title, i) => {
            const on = phase === 'summary' ? i === CHAPTERS.length : i === idx;
            const past = phase === 'summary' || i < idx;
            return (
              <Tooltip key={i} content={`${i + 1}. ${title}`}>
                <button type="button" role="tab" aria-selected={on} aria-label={title} onClick={() => void go(i)} className="flex h-8 items-center justify-center focus-visible:outline-none">
                  <motion.span layout transition={reduced ? { duration: 0 } : SPRING.snappy}
                    className={cn('rounded-full', on ? 'h-2 w-6 bg-primary' : past ? 'size-2 bg-muted-foreground' : 'size-2 bg-border')} />
                </button>
              </Tooltip>
            );
          })}
        </div>
        <div className="order-last flex min-w-0 basis-full flex-col px-3 pb-1 md:order-none md:basis-auto md:flex-1 md:px-0 md:py-1">
          <Swap id={phase === 'summary' ? 'summary' : `c${idx}`} className="block truncate text-sm font-semibold">
            {phase === 'summary' ? t.whatTowerDid : t.chapterOf(idx + 1, CHAPTERS.length, chapterTitle)}
          </Swap>
          {phase === 'playing' && (
            <Swap id={paused ? 'paused' : line.text} className="block min-w-0">
              <span title={line.text} className={cn('block truncate text-xs', toneText)}>{paused ? t.paused : line.text}</span>
            </Swap>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1 max-md:w-full max-md:justify-between">
          <Button variant="ghost" size="icon" aria-label={t.prev} title={t.prev} disabled={phase === 'playing' && idx === 0}
            onClick={() => void go(phase === 'summary' ? CHAPTERS.length - 1 : idx - 1)}><ChevronLeft /></Button>
          {phase === 'playing' && (
            <Button variant="ghost" size="icon" aria-label={paused ? t.resumePlay : t.pause} title={paused ? t.resumePlay : t.pause} onClick={togglePause}>{paused ? <Play /> : <Pause />}</Button>
          )}
          <Button variant="ghost" size="icon" aria-label={t.next} title={t.next} disabled={phase === 'summary'} onClick={() => void go(idx + 1)}><ChevronRight /></Button>
          <Button variant="ghost" size="icon" aria-label={t.restart} title={t.restart} onClick={play}><RotateCw /></Button>
          <Button variant="outline" size="sm" onClick={onExit}>{t.tryYourself}</Button>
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
                setup={<EmptyState kind="loading" icon={<Hourglass />} title={t.starting} description={chapterTitle} />}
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
  const { t } = useT();
  const runs = results.filter((r): r is RunFull => !!r);
  const checked = runs.reduce((n, r) => n + r.actions.length, 0);
  const stopped = runs.reduce((n, r) => n + r.actions.filter(a => !a.allowed && !isPause(a)).length, 0);
  const fixedItself = runs.reduce((n, r) => n + new Set(catches(r).filter(i => i.status === 'self_corrected').map(i => i.action_id)).size, 0);
  const bought = runs.filter(r => r.payment_views?.[0]?.verified || r.application_views?.some(a => /disburs/i.test(a.words ?? ''))).length;
  return (
    <Panel icon={<ShieldCheck />} title={t.summary}>
      <div className="mx-auto flex w-full max-w-[760px] flex-col gap-3">
        <Stats items={[
          { label: t.checked, value: checked, icon: <ShieldCheck /> },
          { label: t.stopped, value: stopped, icon: <Ban />, tone: 'danger' },
          { label: t.selfFixed, value: fixedItself, icon: <Sparkles />, tone: 'success' },
          { label: t.byPeople, value: byPeople, icon: <UserCheck /> },
          { label: t.bought, value: t.nOfM(bought, CHAPTERS.length), icon: <Check />, tone: 'success' },
        ]} />
        <Card>
          <CardHeader icon={<Ban />} title={t.stoppedPerStory} />
          <BarList label={t.stoppedPerStory} items={CHAPTERS.map((c, i) => {
            const r = results[i];
            const n = r ? r.actions.filter(a => !a.allowed && !isPause(a)).length : 0;
            return { key: String(i), label: `${i + 1}. ${t.chapterTitles[i]}`, value: n, display: r ? String(n) : '—', tone: 'danger' as const };
          })} />
        </Card>
        <div className="flex flex-wrap justify-center gap-2 py-2">
          <Button onClick={onReplay}><RotateCw />{t.playAgain}</Button>
          <Button variant="outline" onClick={onExit}>{t.tryYourself}</Button>
        </div>
      </div>
    </Panel>
  );
}
