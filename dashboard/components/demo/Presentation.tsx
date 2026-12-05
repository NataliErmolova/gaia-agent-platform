'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  BarList, Button, IconDisc, Island, ListRow, PanelCard, ScrollContainer, StateBlock, StatStrip, Swap, Tabs, Tooltip, toast,
  CHAPTER_SWAP, DEMO_POINTER, PRESENTATION, SPRING,
} from '@/components/system';
import {
  faArrowsRotate, faBan, faCheck, faChevronLeft, faChevronRight, faPause, faPlay, faShieldHalved, faUserShield, faWandMagicSparkles, faHourglassHalf,
} from '@/components/system/icons';
import { api, runner, type RunFull } from '@/lib/api';
import { useRun } from '@/lib/useRun';
import { usePoll } from '@/lib/usePoll';
import { agentClaim, realFact, ruleName, SPEEDS } from '@/lib/words';
import { catches, isPause, isPaused, pendingFixes, PageFrame, RunView } from './RunView';
import { useDemoPointer } from './DemoPointer';
import { START_DELAY_MS } from './Manual';
import { useHeaderTools } from './Shell';

const OPERATOR = 'Demo operator';
const fa = (i: Parameters<typeof FontAwesomeIcon>[0]['icon']) => <FontAwesomeIcon icon={i} />;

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

export function Presentation({ modeSwitch, onExit }: { modeSwitch: ReactNode; onExit: () => void }) {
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
      const r = await runner.start({ method: c.method, mistakes: c.mistakes, step_delay_ms: step, start_delay_ms: START_DELAY_MS, interactive: true, auto_buy_limit: c.limit });
      if (gen !== generation.current) return;
      setRunId(r.run_id);
      say({ text: 'Your words become a signed mandate', tone: 'neutral' }, START_DELAY_MS / 1000);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'The run didn’t start');
    }
  }, [clearTimers, clearPauses, say, speed]);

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

  // While it plays, the caption bar carries everything (Try it yourself included); the header stays empty.
  const tools = useMemo(() => (phase === 'intro' ? <div className="flex items-center gap-2">{modeSwitch}</div> : null), [modeSwitch, phase]);
  useHeaderTools(tools);

  // What the caption says: the latest beat, else what the agent is doing now.
  const chapter = CHAPTERS[idx];
  const line: Beat = beat ?? (state?.step ? { text: state.step, tone: 'neutral' } : { text: built ? 'Working…' : 'Your words become a signed mandate', tone: 'neutral' });

  if (phase === 'intro') {
    return (
      <PageFrame>
        <div className="flex h-full items-center justify-center overflow-auto">
          <div className="w-full max-w-[520px]">
            <PanelCard title="Control Tower demo" icon={fa(faShieldHalved)} size="md">
              <div className="flex min-w-0 flex-col gap-1">
                {CHAPTERS.map((c, i) => (
                  <ListRow key={c.title} density="compact" leading={<IconDisc size={32} icon={<span className="ds-text-p-sm font-semibold tabular-nums">{i + 1}</span>} />} title={c.title} />
                ))}
              </div>
              <Tabs variant="segmented" size="sm" shape="pill" fullWidth aria-label="Speed" value={speed} onValueChange={setSpeed}
                items={SPEEDS.map(s => ({ value: s.value, label: s.label }))} />
              <Button intent="filledPrimary" size="xl" shape="pill" fullWidth iconLeft={fa(faPlay)} onClick={play} ai={{ label: 'Play the demo', effect: 'commit' }}>
                Play demo
              </Button>
              <Button intent="link" onClick={onExit} ai={{ label: 'Try it yourself', effect: 'view' }}>Try it yourself</Button>
            </PanelCard>
          </div>
        </div>
      </PageFrame>
    );
  }

  return (
    <div className="absolute inset-0 flex flex-col gap-4">
      <Island size="auto" pad="xs" className="flex w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-1 sm-layout:flex-nowrap">
        <div className="hidden shrink-0 items-center gap-1.5 pl-3 sm-layout:flex" role="tablist" aria-label="Chapters">
          {[...CHAPTERS.map(c => c.title), 'Summary'].map((t, i) => {
            const on = phase === 'summary' ? i === CHAPTERS.length : i === idx;
            const past = phase === 'summary' || i < idx;
            return (
              <Tooltip key={t} content={`${i + 1}. ${t}`}>
                <button type="button" role="tab" aria-selected={on} aria-label={t} onClick={() => void go(i)}
                  className="flex h-8 items-center justify-center focus-visible:outline-none">
                  <motion.span layout transition={reduced ? { duration: 0 } : SPRING.snappy}
                    className={on ? 'h-2 w-6 rounded-full bg-[var(--ds-bg-states-indigo-solid-default)]' : past ? 'size-2 rounded-full bg-[var(--ds-text-default-tertiary)]' : 'size-2 rounded-full bg-[var(--ds-bg-states-gray-accent-hover,var(--ds-bg-states-gray-accent-default))]'} />
                </button>
              </Tooltip>
            );
          })}
        </div>
        <div className="order-last flex min-w-0 basis-full flex-col px-3 pb-1 sm-layout:order-none sm-layout:basis-auto sm-layout:flex-1 sm-layout:px-0 sm-layout:py-1">
          <Swap id={phase === 'summary' ? 'summary' : `c${idx}`} className="ds-text-p-sm block truncate font-semibold text-text-primary">
            {phase === 'summary' ? 'What the Control Tower did' : `${idx + 1} of ${CHAPTERS.length} · ${chapter.title}`}
          </Swap>
          {phase === 'playing' && (
            <Swap id={line.text} className="block min-w-0">
              <span title={line.text} className={
                'ds-text-p-xs block truncate ' + (line.tone === 'danger' ? 'font-semibold text-[var(--ds-text-error-primary,var(--ds-bg-states-error-solid-default))]'
                  : line.tone === 'warning' ? 'font-semibold text-[var(--ds-text-warning-primary,var(--ds-bg-states-warning-solid-default))]'
                    : line.tone === 'success' ? 'font-semibold text-[var(--ds-text-success-primary,var(--ds-bg-states-success-solid-default))]' : 'text-text-secondary')}>
                {paused ? 'Paused' : line.text}
              </span>
            </Swap>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1 max-sm-layout:w-full max-sm-layout:justify-between">
          <Button intent="surface" size="sm" shape="pill" icon={fa(faChevronLeft)} aria-label="Previous chapter" title="Previous chapter"
            disabled={phase === 'playing' && idx === 0} onClick={() => void go(phase === 'summary' ? CHAPTERS.length - 1 : idx - 1)} ai={{ label: 'Previous chapter', effect: 'view' }} />
          {phase === 'playing' && (
            <Button intent="surface" size="sm" shape="pill" icon={fa(paused ? faPlay : faPause)} aria-label={paused ? 'Resume' : 'Pause'} title={paused ? 'Resume' : 'Pause'}
              onClick={togglePause} ai={{ label: paused ? 'Resume' : 'Pause', effect: 'update' }} />
          )}
          <Button intent="surface" size="sm" shape="pill" icon={fa(faChevronRight)} aria-label="Next chapter" title="Next chapter"
            disabled={phase === 'summary'} onClick={() => void go(idx + 1)} ai={{ label: 'Next chapter', effect: 'view' }} />
          <Button intent="surface" size="sm" shape="pill" icon={fa(faArrowsRotate)} aria-label="Restart" title="Restart" onClick={play} ai={{ label: 'Restart', effect: 'update' }} />
          <Button intent="white" size="sm" shape="pill" onClick={onExit} ai={{ label: 'Exit to manual', effect: 'view' }}>Try it yourself</Button>
        </div>
      </Island>
      <div className="relative min-h-0 flex-1">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={phase === 'summary' ? 'summary' : `c${idx}-${runId ?? 'wait'}`} className="absolute inset-0"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.99 }} animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: CHAPTER_SWAP.in } }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.99, transition: { duration: CHAPTER_SWAP.out } }}>
            {phase === 'summary' ? (
              <Summary results={summary.results} byPeople={summary.byPeople} onReplay={play} onExit={onExit} />
            ) : (
              <RunView data={runId ? data : null} runner={state} breakers={breakers.data ?? []} animateMandate onMandateDone={() => setBuilt(true)}
                setup={<StateBlock kind="loading" frame="surface" icon={fa(faHourglassHalf)} title="Starting" description={chapter.title} />}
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

function Summary({ results, byPeople, onReplay, onExit }: { results: (RunFull | null)[]; byPeople: number; onReplay: () => void; onExit: () => void }) {
  const runs = results.filter((r): r is RunFull => !!r);
  const checked = runs.reduce((n, r) => n + r.actions.length, 0);
  const stopped = runs.reduce((n, r) => n + r.actions.filter(a => !a.allowed && !isPause(a)).length, 0);
  const fixedItself = runs.reduce((n, r) => n + new Set(catches(r).filter(i => i.status === 'self_corrected').map(i => i.action_id)).size, 0);
  const bought = runs.filter(r => r.payment_views?.[0]?.verified || r.application_views?.some(a => /disburs/i.test(a.words ?? ''))).length;
  return (
    <PageFrame>
      <ScrollContainer framed elevated surface="tinted" radius="window" padding="md" className="h-full">
        <div className="mx-auto flex w-full max-w-[760px] flex-col gap-2">
          <StatStrip items={[
            { label: 'Checked', value: checked, icon: fa(faShieldHalved) },
            { label: 'Stopped', value: stopped, icon: fa(faBan), tone: 'danger' },
            { label: 'Self-fixed', value: fixedItself, icon: fa(faWandMagicSparkles), tone: 'success' },
            { label: 'By people', value: byPeople, icon: fa(faUserShield) },
            { label: 'Bought', value: `${bought} of ${CHAPTERS.length}`, icon: fa(faCheck), tone: 'success' },
          ]} />
          <PanelCard title="Stopped in each story" icon={fa(faBan)} size="sm">
            <BarList label="Stopped actions per chapter" items={CHAPTERS.map((c, i) => {
              const r = results[i];
              const n = r ? r.actions.filter(a => !a.allowed && !isPause(a)).length : 0;
              return { key: c.title, label: `${i + 1}. ${c.title}`, value: n, display: r ? String(n) : '—' };
            })} />
          </PanelCard>
          <div className="flex flex-wrap justify-center gap-2 py-2">
            <Button intent="filledPrimary" shape="pill" iconLeft={fa(faArrowsRotate)} onClick={onReplay} ai={{ label: 'Play again', effect: 'commit' }}>Play again</Button>
            <Button intent="white" shape="pill" onClick={onExit} ai={{ label: 'Try it yourself', effect: 'view' }}>Try it yourself</Button>
          </div>
        </div>
      </ScrollContainer>
    </PageFrame>
  );
}
