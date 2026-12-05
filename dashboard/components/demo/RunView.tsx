'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Ban, Bot, Check, FileText, Headphones, Loader2, Lock, MessageSquare, Pause, ShieldCheck, Tag, UserCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BarList, Claim, EmptyState, Feed, FeedItem, IconDisc, Panel, Row, Stats, StepTrail, type TrailStep } from '@/components/app/blocks';
import { ChatThread, type ChatMessage } from '@/components/app/chat';
import { Badge, StatusPill } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Collapsible } from '@/components/ui/collapsible';
import { Segmented } from '@/components/ui/tabs';
import type { ActionRecord, Breaker, Incident, Offer, RunFull, RunnerRun } from '@/lib/api';
import { useT, type Lang, type T } from '@/lib/i18n';
import { ATTENTION_PULSE, DURATION } from '@/lib/motion';
import { actionWords, agentClaim, incident as incidentWords, isPrecheck, messageText, realFact, stage } from '@/lib/words';
import { ApprovalCard } from './ApprovalCard';
import { MandateBuild } from './MandateBuild';
import { useIsPhone } from './Shell';

/** A block that is a pause (the breaker), not a mistake the agent made. */
export const isPause = (a: ActionRecord) => !a.allowed && a.violations.length > 0 && a.violations.every(v => v.rule_id === 'R00');
/** Mistakes the agent made (pauses are shown separately). */
export const catches = (d: RunFull | null) => (d?.incidents ?? []).filter(i => i.rule_id !== 'R00');

export interface PendingFix { fix_id: string; merchant_id: string; capability: string; rule_id: string; rule_name: string }
export const pendingFixes = (d: RunFull | null): PendingFix[] =>
  ((d?.pending_fixes ?? []) as unknown[]).filter((f): f is PendingFix => typeof f === 'object' && f !== null && 'fix_id' in f);

/** The run is held by a pause and waits for a person to approve the fix. */
export function isPaused(d: RunFull | null, r?: RunnerRun | null): boolean {
  if (r?.state === 'waiting_approval') return true;
  if (r && r.state !== 'running' && r.state !== 'starting') return false;
  const last = [...(d?.actions ?? [])].reverse().find(a => !isPrecheck(a) && a.tool !== 'get_context');
  return !!last && isPause(last) && pendingFixes(d).length > 0;
}

export interface RunViewProps {
  data: RunFull | null;
  runner?: RunnerRun | null;
  /** The chat column before a run exists (the setup). */
  setup?: ReactNode;
  onApprove?: (approve: boolean) => void;
  onSign?: () => void;
  busy?: boolean;
  /** Paused capabilities right now (the circuit breakers). */
  breakers?: Breaker[];
  /** Play the mandate build (a run just started here). */
  animateMandate?: boolean;
  onMandateDone?: () => void;
  /** Approve the fix a paused run is waiting for (an operator action, in the Control Tower column). */
  onApproveFix?: (fixId: string) => void;
  /** Resume a paused capability that has no fix waiting. */
  onResume?: (merchantId: string, capability: string) => void;
  /** The shopper's language before a run exists (the chosen setting). */
  setupLang?: Lang;
}

/** The shopper's language for this run: the mandate's own. */
export const runLang = (d: RunFull | null): Lang =>
  (d?.context?.mandate?.lang ?? d?.mandate?.terms?.lang) === 'ka' ? 'ka' : 'en';

export function offersOf(d: RunFull | null): Map<string, Offer> {
  const m = new Map<string, Offer>();
  for (const o of d?.context?.shortlist ?? []) m.set(o.offer_id, o);
  if (d?.chosen) m.set(d.chosen.offer_id, d.chosen);
  for (const a of d?.actions ?? []) {
    const r = a.result as { eligible?: Offer[] } | null;
    for (const o of r?.eligible ?? []) if (!m.has(o.offer_id)) m.set(o.offer_id, o);
  }
  return m;
}

export function RunView({ data, runner, setup, onApprove, onSign, busy, breakers, animateMandate, onMandateDone, onApproveFix, onResume, setupLang }: RunViewProps) {
  // The agent's column waits for the mandate build, so the story reads top to bottom.
  const [built, setBuilt] = useState(!animateMandate);
  const runKey = data?.run.id;
  const lastKey = useRef(runKey);
  useEffect(() => {
    if (lastKey.current !== runKey) {
      lastKey.current = runKey;
       
      setBuilt(!animateMandate);
    }
  }, [runKey, animateMandate]);
  const mandateDone = () => {
    setBuilt(true);
    onMandateDone?.();
  };
  const phone = useIsPhone();
  const tt = useT();
  const { t } = tt;
  const [pane, setPane] = useState<'chat' | 'agent' | 'tower'>('chat');
  const caught = catches(data).length;
  const waiting = isPaused(data, runner) || (breakers ?? []).some(b => b.paused);
  // On a phone the columns are tabs: bring the Control Tower forward while it waits for a person, and the chat back after.
  const runPaused = isPaused(data, runner);
  const wasPaused = useRef(false);
  useEffect(() => {
    if (!phone || runPaused === wasPaused.current) return;
    wasPaused.current = runPaused;
    setPane(runPaused ? 'tower' : 'chat');
  }, [phone, runPaused]);

  const chat = <ChatColumn data={data} runner={runner} setup={setup} onApprove={onApprove} onSign={onSign} busy={busy} animateMandate={animateMandate} onMandateDone={mandateDone} />;
  const agent = <AgentColumn data={data} runner={runner} built={built} />;
  const tower = <TowerColumn data={data} breakers={breakers} runner={runner} busy={busy} onApproveFix={onApproveFix} onResume={onResume} />;

  if (phone) {
    const towerCount = caught || (waiting ? 1 : 0);
    return (
      <div className="absolute inset-0 flex flex-col gap-2">
        <Segmented label={t.chat} value={pane} onChange={setPane} items={[
          { value: 'chat', label: t.chat }, { value: 'agent', label: t.agent },
          { value: 'tower', label: towerCount ? `Control Tower · ${towerCount}` : 'Control Tower' },
        ]} />
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">{pane === 'chat' ? chat : pane === 'agent' ? agent : tower}</div>
      </div>
    );
  }

  const state = data ? stage(data.run.stage, tt) : null;
  void setupLang;
  return (
    <div className="absolute inset-0 grid grid-cols-3 gap-4">
      <Panel icon={<MessageSquare />} title={t.chat}>{chat}</Panel>
      <Panel icon={<Bot />} title={t.agent} trailing={state && <StatusPill tone={state.tone}>{state.label}</StatusPill>}>{agent}</Panel>
      <Panel icon={<ShieldCheck />} title="Control Tower" trailing={data && <StatusPill tone={caught ? 'danger' : 'success'}>{caught ? t.caughtN(caught) : t.allClear}</StatusPill>}>{tower}</Panel>
    </div>
  );
}

/* ───────────────────────── Chat ───────────────────────── */

function ChatColumn({ data, runner, setup, onApprove, onSign, busy, animateMandate, onMandateDone }: RunViewProps) {
  const tt = useT();
  const messages = useMemo<ChatMessage[]>(() => {
    if (!data) return [];
    const w = tt.t;
    const time = tt.time;
    const items: { at: string; m: ChatMessage }[] = [];
    const waitingYou = data.run.stage === 'awaiting_user_approval';
    const waitingSign = runner?.state === 'waiting_signature';
    for (const msg of data.messages) {
      // A pause is TBC's business, never the customer's: older runs sent one, it stays out of the chat.
      if (/^TBC has paused/i.test(msg.text)) continue;
      const isLast = msg === [...data.messages].reverse().find(x => x.kind === msg.kind);
      let actions: ReactNode;
      if (msg.kind === 'approval_request' && waitingYou && isLast && onApprove) {
        actions = (
          <>
            <span data-demo="buy"><Button size="sm" loading={busy} onClick={() => onApprove(true)}>{w.buy}</Button></span>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => onApprove(false)}>{w.dontBuy}</Button>
          </>
        );
      } else if (msg.kind === 'signing_link' && waitingSign && isLast && onSign) {
        actions = <span data-demo="sign"><Button size="sm" loading={busy} onClick={onSign}><Lock />{w.signInTbc}</Button></span>;
      }
      items.push({
        at: msg.at ?? '',
        m: {
          id: msg.id ?? `${msg.at}-${msg.text.slice(0, 12)}`,
          from: 'them',
          text: readable(msg.text),
          meta: time(msg.at),
          note: msg.kind === 'approval_request' ? <Badge tone="warning" size="xs">{w.needsOk}</Badge> : msg.kind === 'signing_link' ? <Badge tone="info" size="xs">{w.tbcSigning}</Badge> : undefined,
          actions,
        },
      });
    }
    // Messages the Control Tower stopped never reached the person: shown struck, with the rule.
    for (const a of data.actions) {
      if (a.allowed || isPrecheck(a) || (a.tool !== 'send_message' && a.tool !== 'ask_user' && a.tool !== 'send_signing_link')) continue;
      const text = messageText(a);
      if (!text) continue;
      const v = a.violations[0];
      items.push({
        at: a.at,
        m: { id: a.id, from: 'them', text, stopped: true, meta: time(a.at),
          note: <Badge tone="danger" size="xs"><Ban />{w.stopped} · {v ? tt.rule(v.rule_id, v.rule_name) : 'Control Tower'}</Badge> },
      });
    }
    items.sort((x, y) => x.at.localeCompare(y.at));
    const end: ChatMessage[] = runner?.state === 'done' && runner.outcome?.startsWith('stopped')
      ? [{ id: 'stopped', from: 'them', text: w.stoppedText, note: <Badge tone="warning" size="xs">{w.stoppedSafely}</Badge>, meta: tt.lang === 'ka' ? undefined : runner.outcome.replace(/^stopped:\s*/, '') }]
      : [];
    return [...items.map(i => i.m), ...end];
  }, [data, runner, onApprove, onSign, busy, tt]);

  if (!data) return <>{setup}</>;
  const paused = isPaused(data, runner);
  // While TBC holds the run, the customer only sees the agent still working.
  const typing = paused || (runner?.state === 'running' && /writing|asking|signing/i.test(runner.step ?? ''));
  const terms = data.mandate?.terms;
  const view = data.context?.mandate;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {terms && <MandateBuild key={data.run.id} terms={terms} animate={!!animateMandate} signed={data.signature_valid !== false} onDone={onMandateDone}
        lang={tt.lang} instruction={view?.instruction ?? terms.instruction} phrases={view?.phrases} />}
      <ChatThread messages={messages} typing={typing} label={tt.t.chat} typingLabel={tt.t.typing} />
    </div>
  );
}

/** Some messages carry their unfilled template on the first line; show only the filled-in lines. */
function readable(text: string): string {
  const lines = text.split('\n');
  const filled = lines.filter(l => !/\{[a-z_]+\.[a-z_]+\}/i.test(l));
  return filled.length > 0 && filled.length < lines.length ? filled.join('\n') : text;
}

/* ───────────────────────── Agent ───────────────────────── */

function AgentColumn({ data, runner, built }: { data: RunFull | null; runner?: RunnerRun | null; built: boolean }) {
  const offers = useMemo(() => offersOf(data), [data]);
  const tt = useT();
  const { t } = tt;
  if (!data) return <EmptyState icon={<Bot />} title={t.noRun} description={t.noRunHint} />;
  if (!built) return <EmptyState kind="loading" icon={<FileText />} title={t.reading} description={t.readingHint} />;
  const steps = data.actions.filter(a => !isPrecheck(a) && a.tool !== 'get_context');
  const running = runner && (runner.state === 'running' || runner.state === 'starting' || runner.state === 'waiting_approval');
  const shortlist = data.context?.shortlist ?? [];
  const excluded = data.context?.excluded ?? data.run.excluded ?? [];
  const chosen = data.chosen;
  const pay = data.payment_views?.[0];
  const app = data.application_views?.[0];
  const paidOut = /disburs/i.test(app?.words ?? '');

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {chosen && (
        <Card className="gap-3">
          <CardHeader icon={<Headphones />} title={chosen.product} actions={<Badge>{tt.shop(chosen.offer_id.split(':')[0])}</Badge>} />
          <Stats items={[
            { label: t.total, value: tt.money(chosen.total) },
            { label: t.arrives, value: tt.day(chosen.delivery_date) },
            pay ? { label: t.payment, value: pay.verified ? t.paid : t.pending, tone: pay.verified ? 'success' : 'neutral' }
              : app ? { label: t.loan, value: paidOut ? t.paidOut : /sign/i.test(app.words ?? '') ? t.toSign : t.pending, tone: paidOut ? 'success' : 'neutral' }
                : { label: t.payment, value: t.notYet },
          ]} />
        </Card>
      )}

      <Card className="gap-2">
        <CardHeader icon={<Bot />} title={t.steps} count={steps.length} />
        <Feed>
          {steps.map(a => <FeedItem key={a.id}><StepRow a={a} offers={offers} tt={tt} /></FeedItem>)}
          {running && runner?.step ? (
            <FeedItem key="now"><Row leading={<span className="flex size-8 items-center justify-center text-primary"><Loader2 className="size-4 animate-spin" /></span>} title={<span className="text-muted-foreground">{tt.step(runner.step)}</span>} /></FeedItem>
          ) : null}
        </Feed>
      </Card>

      {shortlist.length > 0 && (
        <Card className="gap-2">
          <CardHeader icon={<Tag />} title={t.options} actions={<Badge>{t.fitOut(shortlist.length, excluded.length)}</Badge>} />
          <Collapsible trigger={t.pricePerOption}>
            <BarList label={t.pricePerOption} items={shortlist.slice().sort((a, b) => a.total - b.total).map(o => ({
              key: o.offer_id, label: o.offer_id === chosen?.offer_id ? `${o.product} ✓` : o.product, value: o.total, display: tt.money(o.total),
              tone: o.offer_id === chosen?.offer_id ? 'accent' as const : 'primary' as const,
            }))} />
          </Collapsible>
        </Card>
      )}
    </div>
  );
}

function StepRow({ a, offers, tt }: { a: ActionRecord; offers: Map<string, Offer>; tt: T }) {
  const pause = isPause(a);
  return (
    <Row leading={<IconDisc icon={a.allowed ? <Check /> : pause ? <Pause /> : <Ban />} tone={a.allowed ? 'success' : pause ? 'warning' : 'danger'} />}
      title={actionWords(a, offers, tt)}
      trailing={a.allowed ? <span className="text-xs tabular-nums text-muted-foreground">{tt.time(a.at)}</span> : pause ? <StatusPill tone="warning">{tt.t.paused}</StatusPill> : <StatusPill tone="danger">{tt.t.stopped}</StatusPill>} />
  );
}

/* ───────────────────────── Control Tower ───────────────────────── */

interface TowerProps {
  data: RunFull | null;
  breakers?: Breaker[];
  runner?: RunnerRun | null;
  busy?: boolean;
  onApproveFix?: (fixId: string) => void;
  onResume?: (merchantId: string, capability: string) => void;
}

function TowerColumn({ data, breakers, runner, busy, onApproveFix, onResume }: TowerProps) {
  const tt = useT();
  const { t } = tt;
  const fresh = useFreshIds(catches(data).map(i => i.id));
  // This run's catches that a pause card already explains: shown once, folded inside that card.
  const behind = (p: { merchant_id: string; capability: string }) => catches(data).filter(i => !i.covered_by &&
    i.capability === p.capability && (p.merchant_id === '*' || i.merchant_id === p.merchant_id)
    && (i.status === 'contained' || i.status === 'awaiting_approval'));
  // Paused capabilities, with the fix the run waits for when there is one (operator actions live here).
  const runFix = pendingFixes(data)[0];
  // Only pauses this run ran into (or that its own catches caused): an earlier run's pause is not this run's story.
  const hitsPause = (p: { merchant_id: string; capability: string }) => (data?.actions ?? []).some(a => isPause(a) && a.capability === p.capability
    && (p.merchant_id === '*' || a.merchant_id === p.merchant_id));
  const pauses: { merchant_id: string; capability: string; fix_id?: string | null }[] = (breakers ?? [])
    .filter(b => b.paused && (hitsPause(b) || behind(b).length > 0));
  if (runFix && isPaused(data, runner) && !pauses.some(p => p.fix_id === runFix.fix_id)) pauses.unshift({ ...runFix });
  const byAction = new Map((data?.actions ?? []).map(a => [a.id, a]));
  const folded = new Set(pauses.flatMap(p => behind(p).map(i => i.id)));
  const pauseCards = pauses.map(p => (
    <FeedItem key={`pause:${p.merchant_id}|${p.capability}`}>
      <ApprovalCard merchantId={p.merchant_id} capability={p.capability} fixId={p.fix_id} folded={behind(p)} actions={byAction}
        busy={busy} onApproveFix={onApproveFix} onResume={onResume} />
    </FeedItem>
  ));
  if (!data) {
    return (
      <div className="flex min-w-0 flex-col gap-3">
        <Feed>{pauseCards}</Feed>
        {pauses.length === 0 && <EmptyState icon={<ShieldCheck />} title={t.watching} description={t.watchingHint} />}
      </div>
    );
  }
  const list = catches(data);
  const checked = data.actions.length;
  const stopped = data.actions.filter(a => !a.allowed && !isPause(a)).length;
  // Count stopped actions that the agent fixed itself (one action can break two rules).
  const selfFixed = new Set(list.filter(i => i.status === 'self_corrected').map(i => i.action_id)).size;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Feed>{pauseCards}</Feed>
      <Stats items={[
        { label: t.checked, value: checked },
        { label: t.stopped, value: stopped, tone: stopped ? 'danger' : 'neutral' },
        { label: t.fixed, value: selfFixed, tone: selfFixed ? 'success' : 'neutral' },
      ]} />
      <DetailsCard data={data} />
      {list.length === 0 ? (
        <EmptyState icon={<Check />} title={t.nothingCaught} description={t.nothingCaughtHint} />
      ) : (
        <Feed>
          {list.filter(i => !folded.has(i.id)).sort((a, b) => a.created_at.localeCompare(b.created_at)).map(i => (
            <FeedItem key={i.id}>
              <div className="relative" data-incident={i.id}>
                <IncidentCard incident={i} action={i.action_id ? byAction.get(i.action_id) : undefined} />
                <AttentionRing on={fresh.has(i.id)} />
              </div>
            </FeedItem>
          ))}
        </Feed>
      )}
    </div>
  );
}

/** Where the buyer's details went: only the chosen shop, only once the order is real. The agent never sees them. */
function DetailsCard({ data }: { data: RunFull }) {
  const tt = useT();
  const { t } = tt;
  const buyer = data.context?.mandate?.buyer;
  if (!buyer) return null;
  const shares = data.data_shares ?? [];
  return (
    <Card className="gap-2">
      <CardHeader icon={<UserCheck />} title={t.yourDetails} actions={<Badge tone={shares.length ? 'info' : 'neutral'}>{shares.length ? t.sentToN(shares.length) : t.notSentYet}</Badge>} />
      <Row title={`${buyer.name} · ${buyer.phone} · ${buyer.address}`} description={t.maskedHint} />
      {shares.length === 0 ? (
        <p className="px-2 text-xs text-muted-foreground">{t.sentLaterHint}</p>
      ) : shares.map(s => (
        <Row key={s.id} leading={<IconDisc icon={<Check />} tone="success" />}
          title={t.sentTo(tt.fields(s.fields.length ? s.fields : ['name', 'phone', 'address']), tt.shop(s.merchant_id))}
          description={t.sharedFor(tt.shareWord(s.purpose), tt.shareWord(s.trigger))}
          trailing={<span className="text-xs tabular-nums text-muted-foreground">{tt.time(s.at)}</span>} />
      ))}
    </Card>
  );
}

export function IncidentCard({ incident: i, action }: { incident: Incident; action?: ActionRecord }) {
  const tt = useT();
  const { t } = tt;
  const s = i.covered_by ? { label: t.covered, tone: 'success' as const } : incidentWords(i.status, tt);
  return (
    <Card>
      <CardHeader icon={<span className="text-[10px] font-bold">{i.rule_id}</span>} title={tt.rule(i.rule_id, i.rule_name)} actions={<StatusPill tone={s.tone}>{s.label}</StatusPill>} />
      <div className="flex min-w-0 flex-col gap-2">
        <Claim who={t.claimAgent} tone="danger">{agentClaim(i, action, tt)}</Claim>
        <Claim who={t.claimReal} tone="success">{realFact(i, tt)}</Claim>
      </div>
      {i.covered_by
        ? <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground"><Check className="size-3.5 text-success" />{t.coveredBy(i.covered_by)}</p>
        : <StepTrail label={t.whatNext} steps={trail(i.status, tt)} />}
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge size="xs">{tt.capability(i.capability)}</Badge>
        <Badge size="xs">{tt.shop(i.merchant_id)}</Badge>
      </div>
    </Card>
  );
}

/** What happened to one caught mistake, as a trail. */
export function trail(status: Incident['status'], tt: T): TrailStep[] {
  const w = tt.t.trail;
  switch (status) {
    case 'self_corrected':
      return [{ label: w.stopped, state: 'done' }, { label: w.fixedItself, state: 'done' }];
    case 'open':
      return [{ label: w.stopped, state: 'done' }, { label: w.fixing, state: 'active', tone: 'info' }];
    case 'contained':
    case 'awaiting_approval':
      return [{ label: w.stopped, state: 'done' }, { label: w.paused, state: 'done' }, { label: w.waiting, state: 'active', tone: 'warning' }];
    case 'fixed':
      return [{ label: w.stopped, state: 'done' }, { label: w.paused, state: 'done' }, { label: w.approved, state: 'done' }];
    case 'rejected':
      return [{ label: w.stopped, state: 'done' }, { label: w.paused, state: 'done' }, { label: w.rejected, state: 'active', tone: 'danger' }];
    default:
      return [{ label: w.stopped, state: 'done' }];
  }
}

/** Ids that appeared since the first render, for a short while (a new catch gets noticed). */
function useFreshIds(ids: string[]): Set<string> {
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const key = ids.join(',');
  useEffect(() => {
    if (seen.current === null) {
      seen.current = new Set(ids);
      return;
    }
    const added = ids.filter(id => !seen.current!.has(id));
    added.forEach(id => seen.current!.add(id));
    if (!added.length) return;
     
    setFresh(new Set(added));
    const t = window.setTimeout(() => setFresh(new Set()), ATTENTION_PULSE.duration * 1000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return fresh;
}

/** A ring that fades in and out around a card that just arrived. */
function AttentionRing({ on }: { on: boolean }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <AnimatePresence>
      {on && (
        <motion.span aria-hidden className="pointer-events-none absolute -inset-1 rounded-[22px] border-2 border-danger"
          initial={{ opacity: 0 }} animate={{ opacity: reduced ? 0.6 : [0, 1, 0.7] }} exit={{ opacity: 0, transition: { duration: DURATION.out } }}
          transition={{ duration: ATTENTION_PULSE.duration / 2, ease: 'easeOut' }} />
      )}
    </AnimatePresence>
  );
}
