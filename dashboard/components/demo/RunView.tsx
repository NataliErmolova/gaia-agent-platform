'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  AppWindowSplit, Badge, BarList, Button, ChatThread, IconDisc, Island, ListRow, PanelCard, Stack, StepTrail,
  ScrollContainer, Spinner, StateBlock, StatStrip, StatusPill, Tabs, useScreenLayout, ATTENTION_PULSE, DURATION, SPRING,
  type StepTrailStep,
  type ChatThreadMessage,
} from '@/components/system';
import {
  faBan, faCheck, faMessage, faPause, faRobot, faShieldHalved, faTag, faHeadphones, faLock, faFileLines, faUserShield,
} from '@/components/system/icons';
import type { ActionRecord, Breaker, Incident, Offer, RunFull, RunnerRun } from '@/lib/api';
import { MandateBuild } from './MandateBuild';
import { ApprovalCard } from './ApprovalCard';
import {
  actionWords, agentClaim, capabilityName, ruleName, day, INCIDENT, isPrecheck, messageText, money, realFact, shopName, stage, time,
} from '@/lib/words';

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

export const DEFAULT_INSTRUCTION =
  'Wireless headphones with noise cancelling, max 300 GEL including delivery, delivered within a week. Installments OK if under 60 GEL a month. Buy by yourself up to 200 GEL; above that, ask me.';

const fa = (i: Parameters<typeof FontAwesomeIcon>[0]['icon']) => <FontAwesomeIcon icon={i} />;

/** A column's name, floating over its scroll. */
export function ColumnHead({ icon, title, trailing }: { icon: ReactNode; title: string; trailing?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <Island size="auto" pad="xs" gap="sm">
        <span className="flex size-8 items-center justify-center rounded-full bg-[var(--sys-surface-sunken)] text-[var(--sys-ink-muted)] [&_svg]:size-4">{icon}</span>
        <span className="ds-text-p-sm pr-3 font-semibold text-text-primary">{title}</span>
      </Island>
      {trailing && <Island size="auto" pad="xs">{trailing}</Island>}
    </div>
  );
}

/** Feed rows rise in as the run goes; the reverse (fade, neighbours glide) when one leaves. */
export function Feed({ children }: { children: ReactNode[] }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <AnimatePresence initial={false} mode="popLayout">
        {children}
      </AnimatePresence>
    </div>
  );
}
export function FeedItem({ id, children }: { id: string; children: ReactNode }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <motion.div key={id} layout={reduced ? false : 'position'} initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: DURATION.out } }} transition={{ ...SPRING.smooth, opacity: { duration: DURATION.in } }}>
      {children}
    </motion.div>
  );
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
}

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

export function RunView({ data, runner, setup, onApprove, onSign, busy, breakers, animateMandate, onMandateDone, onApproveFix, onResume }: RunViewProps) {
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
  const layout = useScreenLayout();
  const phone = layout === 'phone';
  const [pane, setPane] = useState<'chat' | 'agent' | 'tower'>('chat');
  const caught = catches(data).length;
  const waiting = isPaused(data, runner) || (breakers ?? []).some(b => b.paused);

  const chat = <ChatColumn data={data} runner={runner} setup={setup} onApprove={onApprove} onSign={onSign} busy={busy} animateMandate={animateMandate} onMandateDone={mandateDone} />;
  const agent = <AgentColumn data={data} runner={runner} built={built} />;
  const tower = <TowerColumn data={data} breakers={breakers} runner={runner} busy={busy} onApproveFix={onApproveFix} onResume={onResume} />;

  if (phone) {
    return (
      <ScrollContainer surface="none" radius="none" padding="md" className="h-full"
        header={<Tabs variant="segmented" size="sm" shape="pill" track="floating" fullWidth aria-label="Column" value={pane}
          onValueChange={v => setPane(v as typeof pane)}
          items={[{ value: 'chat', label: 'Chat' }, { value: 'agent', label: 'Agent' }, { value: 'tower', label: 'Tower', count: caught || (waiting ? 1 : undefined) }]} />}>
        {pane === 'chat' ? chat : pane === 'agent' ? agent : tower}
      </ScrollContainer>
    );
  }

  const state = data ? stage(data.run.stage) : null;
  return (
    <PageFrame>
    <AppWindowSplit>
      <ScrollContainer framed elevated surface="tinted" radius="window" padding="md" className="h-full min-w-0 flex-[1_1_0]"
        header={<ColumnHead icon={fa(faMessage)} title="Chat" />}>
        {chat}
      </ScrollContainer>
      <ScrollContainer framed elevated surface="tinted" radius="window" padding="md" className="h-full min-w-0 flex-[1_1_0]"
        header={<ColumnHead icon={fa(faRobot)} title="Agent" trailing={state && <StatusPill tone={state.tone}>{state.label}</StatusPill>} />}>
        {agent}
      </ScrollContainer>
      <ScrollContainer framed elevated surface="tinted" radius="window" padding="md" className="h-full min-w-0 flex-[1_1_0]"
        header={<ColumnHead icon={fa(faShieldHalved)} title="Control Tower" trailing={data && <StatusPill tone={caught ? 'danger' : 'success'}>{caught ? `${caught} caught` : 'All clear'}</StatusPill>} />}>
        {tower}
      </ScrollContainer>
    </AppWindowSplit>
    </PageFrame>
  );
}

/** The space a page's windows sit in (the shell already keeps 16px from the screen edges). */
export function PageFrame({ children }: { children: ReactNode }) {
  return <div className="absolute inset-0">{children}</div>;
}

/* ───────────────────────── Chat ───────────────────────── */

function ChatColumn({ data, runner, setup, onApprove, onSign, busy, animateMandate, onMandateDone }: RunViewProps) {
  const messages = useMemo<ChatThreadMessage[]>(() => {
    if (!data) return [];
    const out: ChatThreadMessage[] = [];
    type Item = { at: string; m: ChatThreadMessage };
    const items: Item[] = [];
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
            <span data-demo="buy"><Button intent="filledPrimary" size="sm" shape="pill" loading={busy} onClick={() => onApprove(true)} ai={{ label: 'Buy', effect: 'commit' }}>Buy</Button></span>
            <Button intent="white" size="sm" shape="pill" disabled={busy} onClick={() => onApprove(false)} ai={{ label: 'Decline', effect: 'update' }}>Decline</Button>
          </>
        );
      } else if (msg.kind === 'signing_link' && waitingSign && isLast && onSign) {
        actions = (
          <span data-demo="sign"><Button intent="filledPrimary" size="sm" shape="pill" iconLeft={<FontAwesomeIcon icon={faLock} />} loading={busy} onClick={onSign} ai={{ label: 'Sign in TBC', effect: 'commit' }}>
            Sign in TBC
          </Button></span>
        );
      }
      items.push({
        at: msg.at ?? '',
        m: {
          id: msg.id ?? `${msg.at}-${msg.text.slice(0, 12)}`,
          from: 'them',
          text: readable(msg.text),
          meta: time(msg.at),
          note: msg.kind === 'approval_request' ? <Badge tone="warning" size="xs">Needs your OK</Badge> : msg.kind === 'signing_link' ? <Badge tone="info" size="xs">TBC signing</Badge> : undefined,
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
        m: {
          id: a.id,
          from: 'them',
          text,
          stopped: true,
          note: <Badge tone="danger" size="xs" iconLeft={<FontAwesomeIcon icon={faBan} />}>Stopped · {v?.rule_name ?? 'Control Tower'}</Badge>,
          meta: time(a.at),
        },
      });
    }
    items.sort((x, y) => x.at.localeCompare(y.at));
    const end = runner?.state === 'done' && runner.outcome?.startsWith('stopped')
      ? [{ id: 'stopped', from: 'them' as const, text: 'I stopped before buying anything. Nothing was paid.', note: <Badge tone="warning" size="xs">Stopped safely</Badge>, meta: runner.outcome.replace(/^stopped:\s*/, '') }]
      : [];
    return [...out, ...items.map(i => i.m), ...end];
  }, [data, runner, onApprove, onSign, busy]);

  if (!data) return <>{setup}</>;
  const paused = isPaused(data, runner);
  // While TBC holds the run, the customer only sees the agent still working.
  const typing = paused || (runner?.state === 'running' && /writing|asking|signing/i.test(runner.step ?? ''));
  const terms = data.mandate?.terms;
  return (
    <Stack gap={2}>
      {terms && <MandateBuild key={data.run.id} terms={terms} animate={!!animateMandate} signed={data.signature_valid !== false} onDone={onMandateDone} />}
      <ChatThread messages={messages} typing={typing} aria-label="Chat with the agent" />
    </Stack>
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
  if (!data) {
    return <StateBlock kind="empty" frame="surface" icon={fa(faRobot)} title="No run yet" description="Start one in the chat" />;
  }
  if (!built) {
    return <StateBlock kind="loading" frame="surface" icon={fa(faFileLines)} title="Reading your instructions" description="The agent starts once the mandate is signed" />;
  }
  const steps = data.actions.filter(a => !isPrecheck(a) && a.tool !== 'get_context');
  const running = runner && (runner.state === 'running' || runner.state === 'starting' || runner.state === 'waiting_approval');
  const shortlist = data.context?.shortlist ?? [];
  const excluded = data.context?.excluded ?? data.run.excluded ?? [];
  const chosen = data.chosen;
  const pay = data.payment_views?.[0];
  const app = data.application_views?.[0];

  return (
    <Stack gap={2}>
      {chosen && (
        <PanelCard title={chosen.product} icon={fa(faHeadphones)} size="sm" actions={<Badge size="sm">{shopName(chosen.offer_id.split(':')[0])}</Badge>}>
          <StatStrip items={[
            { label: 'Total', value: money(chosen.total, chosen.currency) },
            { label: 'Arrives', value: day(chosen.delivery_date) },
            pay
              ? { label: 'Payment', value: pay.verified ? 'Paid' : pay.status, tone: pay.verified ? 'success' : 'neutral' }
              : app
                ? { label: 'Loan', value: /disburs/i.test(app.words ?? '') ? 'Paid out' : /sign/i.test(app.words ?? '') ? 'To sign' : 'Pending', tone: /disburs/i.test(app.words ?? '') ? 'success' : 'neutral' }
                : { label: 'Payment', value: 'Not yet' },
          ]} />
        </PanelCard>
      )}

      <PanelCard title="Steps" icon={fa(faRobot)} size="sm" count={steps.length}>
        <Feed>
          {[
            ...steps.map(a => (
              <FeedItem key={a.id} id={a.id}>
                <StepRow a={a} offers={offers} />
              </FeedItem>
            )),
            running && runner?.step ? (
              <FeedItem key="now" id="now">
                <ListRow density="compact" leading={<span className="flex size-8 items-center justify-center"><Spinner size="sm" /></span>} title={runner.step} quiet />
              </FeedItem>
            ) : null,
          ].filter(Boolean) as ReactNode[]}
        </Feed>
      </PanelCard>
      {shortlist.length > 0 && (
        <PanelCard title="Options" icon={fa(faTag)} size="sm" collapsible defaultOpen={false}
          actions={<Badge size="sm">{shortlist.length} fit · {excluded.length} out</Badge>}>
          <BarList label="Total price per option" items={shortlist.slice().sort((a, b) => a.total - b.total).map(o => ({
            key: o.offer_id, label: o.offer_id === chosen?.offer_id ? `${o.product} ✓` : o.product, value: o.total, display: money(o.total, o.currency),
            color: o.offer_id === chosen?.offer_id ? 1 : 0,
          }))} />
        </PanelCard>
      )}

    </Stack>
  );
}

function StepRow({ a, offers }: { a: ActionRecord; offers: Map<string, Offer> }) {
  const pause = isPause(a);
  return (
    <ListRow density="compact"
      leading={<IconDisc size={32} icon={fa(a.allowed ? faCheck : pause ? faPause : faBan)} />}
      title={actionWords(a, offers)}
      trailing={a.allowed ? <span className="ds-text-p-xs tabular-nums text-text-tertiary">{time(a.at)}</span> : pause ? <StatusPill tone="warning">Paused</StatusPill> : <StatusPill tone="danger">Stopped</StatusPill>} />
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
  const fresh = useFreshIds(catches(data).map(i => i.id));
  // Paused capabilities, with the fix the run waits for when there is one (operator actions live here).
  const runFix = pendingFixes(data)[0];
  const pauses: { merchant_id: string; capability: string; fix_id?: string | null; rule_name?: string }[] = (breakers ?? []).filter(b => b.paused)
    .map(b => ({ ...b, rule_name: runFix && runFix.fix_id === b.fix_id ? runFix.rule_name : undefined }));
  if (runFix && isPaused(data, runner) && !pauses.some(p => p.fix_id === runFix.fix_id)) pauses.unshift({ ...runFix });
  const byAction = new Map((data?.actions ?? []).map(a => [a.id, a]));
  // This run's catches that a pause card already explains: shown once, folded inside that card.
  const behind = (p: { merchant_id: string; capability: string }) => catches(data).filter(i =>
    i.capability === p.capability && (p.merchant_id === '*' || i.merchant_id === p.merchant_id)
    && (i.status === 'contained' || i.status === 'awaiting_approval'));
  const folded = new Set(pauses.flatMap(p => behind(p).map(i => i.id)));
  const pauseCards = pauses.map(p => (
    <FeedItem key={`pause:${p.merchant_id}|${p.capability}`} id={`pause:${p.merchant_id}|${p.capability}`}>
      <ApprovalCard merchantId={p.merchant_id} capability={p.capability} fixId={p.fix_id} folded={behind(p)} actions={byAction}
        busy={busy} onApproveFix={onApproveFix} onResume={onResume} />
    </FeedItem>
  ));
  if (!data) {
    return (
      <Stack gap={2}>
        <Feed>{pauseCards}</Feed>
        {pauses.length === 0 && <StateBlock kind="empty" frame="surface" icon={fa(faShieldHalved)} title="Watching" description="Every step is checked here" />}
      </Stack>
    );
  }
  const list = catches(data);
  const checked = data.actions.length;
  const stopped = data.actions.filter(a => !a.allowed && !isPause(a)).length;
  // Count stopped actions that the agent fixed itself (one action can break two rules).
  const selfFixed = new Set(list.filter(i => i.status === 'self_corrected').map(i => i.action_id)).size;
  return (
    <Stack gap={2}>
      <Feed>{pauseCards}</Feed>
      <StatStrip items={[
        { label: 'Checked', value: checked, icon: fa(faShieldHalved) },
        { label: 'Stopped', value: stopped, icon: fa(faBan), tone: stopped ? 'danger' : 'neutral' },
        { label: 'Fixed', value: selfFixed, icon: fa(faCheck), tone: selfFixed ? 'success' : 'neutral' },
      ]} />
      <DetailsCard data={data} />
      {list.length === 0 ? (
        <StateBlock kind="empty" frame="surface" icon={fa(faCheck)} title="Nothing caught" description="Every action matched the real data" />
      ) : (
        <Feed>
          {list.filter(i => !folded.has(i.id)).sort((a, b) => a.created_at.localeCompare(b.created_at)).map(i => (
            <FeedItem key={i.id} id={i.id}>
              <div className="relative" data-incident={i.id}>
                <IncidentCard incident={i} action={i.action_id ? byAction.get(i.action_id) : undefined} />
                <AttentionRing on={fresh.has(i.id)} />
              </div>
            </FeedItem>
          ))}
        </Feed>
      )}
    </Stack>
  );
}

/** Where the buyer's details went: only the chosen shop, only once the order is real. The agent never sees them. */
function DetailsCard({ data }: { data: RunFull }) {
  const buyer = data.context?.mandate?.buyer;
  if (!buyer) return null;
  const shares = data.data_shares ?? [];
  return (
    <PanelCard size="sm" title="Your details" icon={fa(faUserShield)}
      actions={<Badge size="sm">{shares.length ? `Sent to ${shares.length} shop` : 'Not sent yet'}</Badge>}>
      <Stack gap={1}>
        <ListRow density="compact" title={`${buyer.name} · ${buyer.phone} · ${buyer.address}`}
          subtitle="What the agent can see: masked. Only the Control Tower holds the full details." />
        {shares.length === 0 ? (
          <ListRow density="compact" quiet title="Sent to the chosen shop only when the order is paid or the installment is signed" />
        ) : shares.map(s => (
          <ListRow key={s.id} density="compact"
            leading={<IconDisc size={32} icon={fa(faCheck)} />}
            title={`Name, phone and address sent to ${shopName(s.merchant_id)}`}
            subtitle={`For ${s.purpose} · after ${s.trigger}`}
            trailing={<span className="ds-text-p-xs tabular-nums text-text-tertiary">{time(s.at)}</span>} />
        ))}
      </Stack>
    </PanelCard>
  );
}

export function IncidentCard({ incident: i, action }: { incident: Incident; action?: ActionRecord }) {
  const s = INCIDENT[i.status] ?? { label: i.status, tone: 'neutral' as const };
  return (
    <PanelCard size="sm" title={ruleName(i.rule_name)} icon={<span className="ds-text-p-xs font-semibold">{i.rule_id}</span>}
      actions={<StatusPill tone={s.tone}>{s.label}</StatusPill>}>
      <div className="grid min-w-0 grid-cols-1 gap-2">
        <Claim who="Agent" tone="danger">{agentClaim(i, action)}</Claim>
        <Claim who="Real data" tone="success">{realFact(i)}</Claim>
      </div>
      <StepTrail aria-label="What happened next" steps={trail(i.status)} />
      <div className="flex flex-wrap items-center gap-2">
        <Badge size="xs">{capabilityName(i.capability)}</Badge>
        <Badge size="xs">{shopName(i.merchant_id)}</Badge>
      </div>
    </PanelCard>
  );
}

export function Claim({ who, tone, children }: { who: string; tone: 'danger' | 'success'; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-2 rounded-2xl bg-[var(--sys-surface-sunken)] px-3 py-2">
      <Badge tone={tone} size="xs" className="shrink-0">{who}</Badge>
      <span className="ds-text-p-sm min-w-0 break-words text-text-primary">{children}</span>
    </div>
  );
}

/** A page with one window: 16px from the screen edges, content kept to a readable width. */
export function PageWindow({ icon, title, trailing, width = 760, children }: { icon: ReactNode; title: string; trailing?: ReactNode; width?: number; children: ReactNode }) {
  return (
    <PageFrame>
      <div className="absolute inset-0">
        <ScrollContainer framed elevated surface="tinted" radius="window" padding="md" className="h-full"
          header={<div className="mx-auto w-full" style={{ maxWidth: width }}><ColumnHead icon={icon} title={title} trailing={trailing} /></div>}>
          <div className="mx-auto flex w-full min-w-0 flex-col gap-2" style={{ maxWidth: width }}>{children}</div>
        </ScrollContainer>
      </div>
    </PageFrame>
  );
}

/** What happened to one caught mistake, as a trail. */
export function trail(status: Incident['status']): StepTrailStep[] {
  switch (status) {
    case 'self_corrected':
      return [{ label: 'Stopped', state: 'done' }, { label: 'Fixed itself', state: 'done' }];
    case 'open':
      return [{ label: 'Stopped', state: 'done' }, { label: 'Fixing', state: 'active', tone: 'info' }];
    case 'contained':
    case 'awaiting_approval':
      return [{ label: 'Stopped', state: 'done' }, { label: 'Paused', state: 'done' }, { label: 'Waiting for approval', state: 'active', tone: 'warning' }];
    case 'fixed':
      return [{ label: 'Stopped', state: 'done' }, { label: 'Paused', state: 'done' }, { label: 'Approved', state: 'done' }];
    case 'rejected':
      return [{ label: 'Stopped', state: 'done' }, { label: 'Paused', state: 'done' }, { label: 'Rejected', state: 'active', tone: 'danger' }];
    default:
      return [{ label: 'Stopped', state: 'done' }];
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

/** A ring that fades in and out around a card that just arrived (the card itself never moves for it). */
function AttentionRing({ on }: { on: boolean }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <AnimatePresence>
      {on && (
        <motion.span aria-hidden className="pointer-events-none absolute -inset-1 rounded-[30px] border-2 border-[var(--ds-bg-states-error-solid-default)]"
          initial={{ opacity: 0 }} animate={{ opacity: reduced ? 0.6 : [0, 1, 0.7] }} exit={{ opacity: 0, transition: { duration: DURATION.out } }}
          transition={{ duration: ATTENTION_PULSE.duration / 2, ease: ATTENTION_PULSE.ease }} />
      )}
    </AnimatePresence>
  );
}
