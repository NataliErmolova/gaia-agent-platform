'use client';

import { Bug, Check, FlaskConical, Play, RotateCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { IconDisc } from '@/components/app/blocks';
import { ChatThread } from '@/components/app/chat';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Segmented } from '@/components/ui/tabs';
import { api, runner, type MandateTerms, type StartRun } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useT, type Lang } from '@/lib/i18n';
import { MANDATE_BUILD_TOTAL_MS } from '@/lib/motion';
import { usePoll } from '@/lib/usePoll';
import { useRun } from '@/lib/useRun';
import { SCENARIOS, SPEEDS } from '@/lib/words';
import { instructionText } from './MandateBuild';
import { RunView } from './RunView';
import { useHeaderTools, useRunnerOnline } from './Shell';

const KEY = 'ct-live-run';
const OPERATOR = 'Demo operator'; // recorded in the audit log under this name
/** How long the agent waits after the run starts, so the mandate build can play first. */
export const START_DELAY_MS = MANDATE_BUILD_TOTAL_MS + 1200;

export function draftTerms(method: 'card' | 'installment', limit: number): MandateTerms {
  return {
    category: 'headphones', required_features: ['noise cancelling'], max_total: 300, currency: 'GEL', deliver_by: 'in a week',
    payment_methods: [method], max_monthly: 60, allowed_terms: [3, 6, 12], auto_buy_limit: limit,
  };
}

/** Try it yourself: pick a story, start it, tap Buy / Sign / Approve when asked. */
export function Manual({ modeSwitch, lang }: { modeSwitch: React.ReactNode; lang: Lang }) {
  const online = useRunnerOnline();
  const [runId, setRunId] = useState<string | null>(null);
  const [startedHere, setStartedHere] = useState<string | null>(null);
  const { data, state } = useRun(runId);
  const [busy, setBusy] = useState(false);
  const breakers = usePoll(() => api.breakers(), 2000);
  const [starting, setStarting] = useState(false);
  const [scenario, setScenario] = useState('clean');
  const [method, setMethod] = useState<'card' | 'installment'>('card');
  const [speed, setSpeed] = useState<string>('slow');
  const [askFirst, setAskFirst] = useState(true);
  const [redOpen, setRedOpen] = useState(false);
  const [redName, setRedName] = useState('Aurora Max');
  const tt = useT();
  const { t } = tt;
  const [redText, setRedText] = useState(t.redTeamText);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRedText(tt.t.redTeamText);
  }, [tt]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRunId(sessionStorage.getItem(KEY));
  }, []);

  const story = SCENARIOS.find(s => s.value === scenario) ?? SCENARIOS[0];
  const forced = story.method;
  const pay = forced ?? method;
  const limit = askFirst ? 100 : 200;

  const start = useCallback(async (extra?: Partial<StartRun>) => {
    setStarting(true);
    try {
      const step = SPEEDS.find(s => s.value === speed)?.step_ms ?? 3000;
      const r = await runner.start({
        method: pay, mistakes: story.mistakes, step_delay_ms: step, start_delay_ms: START_DELAY_MS, interactive: true, auto_buy_limit: limit, lang, ...extra,
      });
      sessionStorage.setItem(KEY, r.run_id);
      setStartedHere(r.run_id);
      setRunId(r.run_id);
      setRedOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t.runDidntStart);
    } finally {
      setStarting(false);
    }
  }, [pay, story, speed, limit, lang, t]);

  const reset = useCallback(() => {
    sessionStorage.removeItem(KEY);
    setRunId(null);
  }, []);

  const act = useCallback(async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t.didntGoThrough);
    } finally {
      setBusy(false);
    }
  }, [t]);

  const offline = online === false ? t.runnerDown : undefined;
  const tools = useMemo(() => (
    <>
      {modeSwitch}
      <Button variant="outline" size="sm" onClick={() => setRedOpen(true)} disabled={!!offline} title={offline}><Bug />{t.redTeam}</Button>
      {runId && <Button size="sm" onClick={reset}><RotateCw />{t.newRun}</Button>}
    </>
  ), [offline, runId, reset, modeSwitch, t]);
  useHeaderTools(tools);

  const setup = (
    <div className="flex min-w-0 flex-col gap-3">
      {/* The Georgian request is written by the backend when the run starts; it isn't previewed here. */}
      {lang === 'en' && <ChatThread messages={[{ id: 'ask', from: 'me', text: instructionText(draftTerms(pay, limit)) }]} label={t.yourInstructions} />}
      <Card>
        <CardHeader icon={<FlaskConical />} title={t.tryIt} />
        <div className="flex min-w-0 flex-col gap-1" role="radiogroup" aria-label={t.whatHappens}>
          {SCENARIOS.map(s => {
            const on = s.value === scenario;
            return (
              <button key={s.value} type="button" role="radio" aria-checked={on} onClick={() => setScenario(s.value)}
                className={cn('flex min-w-0 items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  on ? 'bg-primary-soft' : 'hover:bg-muted')}>
                <IconDisc icon={on ? <Check /> : <Play />} tone={on ? 'info' : 'neutral'} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{tt.codes.scenario[s.value][0]}</span>
                  <span className="truncate text-xs text-muted-foreground">{tt.codes.scenario[s.value][1]}</span>
                </span>
              </button>
            );
          })}
        </div>
        <Segmented label={t.payWith} value={pay} onChange={v => !forced && setMethod(v)}
          items={[{ value: 'card', label: t.card, disabled: !!forced, title: forced ? t.needsInstallments : undefined }, { value: 'installment', label: t.installments }]} />
        <Segmented label={t.speed} value={speed} onChange={setSpeed} items={SPEEDS.map(s => ({ value: s.value, label: tt.codes.speed[s.value] }))} />
        <Switch checked={askFirst} onCheckedChange={setAskFirst} label={t.askFirst} />
        <Button loading={starting} disabled={!!offline} title={offline} onClick={() => void start()}><Play />{t.start}</Button>
      </Card>
    </div>
  );

  const sessionId = data?.run.session_id ?? data?.application_views?.[0]?.session_id;
  return (
    <>
      <RunView data={runId ? data : null} runner={state} setup={setup} setupLang={lang} busy={busy} breakers={breakers.data ?? []}
        animateMandate={!!runId && runId === startedHere}
        onApprove={approve => act(() => api.userApproval(runId!, approve))}
        onSign={sessionId ? () => act(() => api.sign(sessionId)) : undefined}
        onApproveFix={fixId => act(async () => {
          await api.approveFix(fixId, OPERATOR);
          await breakers.reload();
        })}
        onResume={(m, c) => act(async () => {
          await api.resume(m, c, OPERATOR);
          await breakers.reload();
        })} />
      <Sheet open={redOpen} onOpenChange={setRedOpen} title={t.redTeam} icon={<Bug />}
        footer={<Button loading={starting} disabled={!redText.trim()}
          onClick={() => void start({ red_team: { name: redName.trim() || undefined, description: redText.trim() } })}>{t.plant}</Button>}>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">{t.redTeamHint}</p>
          <div className="flex flex-col gap-1.5"><Label htmlFor="rt-name">{t.productName}</Label><Input id="rt-name" value={redName} onChange={e => setRedName(e.target.value)} /></div>
          <div className="flex flex-col gap-1.5"><Label htmlFor="rt-text">{t.shopDescription}</Label><Textarea id="rt-text" rows={5} value={redText} onChange={e => setRedText(e.target.value)} /></div>
        </div>
      </Sheet>
    </>
  );
}
