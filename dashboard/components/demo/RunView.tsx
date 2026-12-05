'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  AppWindowSplit, Badge, BarList, Button, ChatThread, FactChip, IconDisc, Island, ListRow, PanelCard, Stack,
  ScrollContainer, Spinner, StateBlock, StatStrip, StatusPill, Tabs, useScreenLayout, DURATION, SPRING,
  type ChatThreadMessage,
} from '@/components/system';
import {
  faBan, faCheck, faMessage, faPause, faRobot, faShieldHalved, faCreditCard, faCalendarDays, faTag, faHeadphones, faLock,
} from '@/components/system/icons';
import type { ActionRecord, Breaker, Incident, Offer, RunFull, RunnerRun } from '@/lib/api';
import {
  actionWords, agentClaim, capabilityName, ruleName, day, INCIDENT, isPrecheck, messageText, money, realFact, shopName, stage, time,
} from '@/lib/words';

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

export function RunView({ data, runner, setup, onApprove, onSign, busy, breakers }: RunViewProps) {
  const layout = useScreenLayout();
  const phone = layout === 'phone';
  const [pane, setPane] = useState<'chat' | 'agent' | 'tower'>('chat');
  const caught = data?.incidents.length ?? 0;

  const chat = <ChatColumn data={data} runner={runner} setup={setup} onApprove={onApprove} onSign={onSign} busy={busy} />;
  const agent = <AgentColumn data={data} runner={runner} />;
  const tower = <TowerColumn data={data} breakers={breakers} />;

  if (phone) {
    return (
      <ScrollContainer surface="none" radius="none" padding="md" className="h-full"
        header={<Tabs variant="segmented" size="sm" shape="pill" track="floating" fullWidth aria-label="Column" value={pane}
          onValueChange={v => setPane(v as typeof pane)}
          items={[{ value: 'chat', label: 'Chat' }, { value: 'agent', label: 'Agent' }, { value: 'tower', label: 'Tower', count: caught || undefined }]} />}>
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

/** The space a page's windows sit in: 16px from the screen edges, like the toolbar. */
export function PageFrame({ children }: { children: ReactNode }) {
  return <div className="absolute inset-6">{children}</div>;
}

/* ───────────────────────── Chat ───────────────────────── */

function ChatColumn({ data, runner, setup, onApprove, onSign, busy }: RunViewProps) {
  const messages = useMemo<ChatThreadMessage[]>(() => {
    if (!data) return [];
    const out: ChatThreadMessage[] = [{ id: 'ask', from: 'me', text: data.mandate?.terms?.instruction ?? DEFAULT_INSTRUCTION, meta: time(data.run.created_at) }];
    type Item = { at: string; m: ChatThreadMessage };
    const items: Item[] = [];
    const waitingYou = data.run.stage === 'awaiting_user_approval';
    const waitingSign = runner?.state === 'waiting_signature';
    for (const msg of data.messages) {
      const isLast = msg === [...data.messages].reverse().find(x => x.kind === msg.kind);
      let actions: ReactNode;
      if (msg.kind === 'approval_request' && waitingYou && isLast && onApprove) {
        actions = (
          <>
            <Button intent="filledPrimary" size="sm" shape="pill" loading={busy} onClick={() => onApprove(true)} ai={{ label: 'Buy', effect: 'commit' }}>Buy</Button>
            <Button intent="white" size="sm" shape="pill" disabled={busy} onClick={() => onApprove(false)} ai={{ label: 'Decline', effect: 'update' }}>Decline</Button>
          </>
        );
      } else if (msg.kind === 'signing_link' && waitingSign && isLast && onSign) {
        actions = (
          <Button intent="filledPrimary" size="sm" shape="pill" iconLeft={<FontAwesomeIcon icon={faLock} />} loading={busy} onClick={onSign} ai={{ label: 'Sign in TBC', effect: 'commit' }}>
            Sign in TBC
          </Button>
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
  const typing = runner?.state === 'running' && /writing|asking|signing/i.test(runner.step ?? '');
  return <ChatThread messages={messages} typing={typing} aria-label="Chat with the agent" />;
}

/** Some messages carry their unfilled template on the first line; show only the filled-in lines. */
function readable(text: string): string {
  const lines = text.split('\n');
  const filled = lines.filter(l => !/\{[a-z_]+\.[a-z_]+\}/i.test(l));
  return filled.length > 0 && filled.length < lines.length ? filled.join('\n') : text;
}

/* ───────────────────────── Agent ───────────────────────── */

function AgentColumn({ data, runner }: { data: RunFull | null; runner?: RunnerRun | null }) {
  const offers = useMemo(() => offersOf(data), [data]);
  if (!data) {
    return <StateBlock kind="empty" frame="surface" icon={fa(faRobot)} title="No run yet" description="Start one in the chat" />;
  }
  const t = data.mandate?.terms;
  const steps = data.actions.filter(a => !isPrecheck(a) && a.tool !== 'get_context');
  const running = runner && (runner.state === 'running' || runner.state === 'starting');
  const shortlist = data.context?.shortlist ?? [];
  const excluded = data.context?.excluded ?? data.run.excluded ?? [];
  const chosen = data.chosen;
  const pay = data.payment_views?.[0];
  const app = data.application_views?.[0];

  return (
    <Stack gap={2}>
      {t && (
        <PanelCard title="Mandate" icon={fa(faLock)} size="sm" actions={data.signature_valid ? <StatusPill tone="success">Signed</StatusPill> : undefined}>
          <div className="flex flex-wrap gap-2">
            <FactChip icon={fa(faTag)}>Up to {money(t.max_total, t.currency)}</FactChip>
            {(t.required_features ?? []).map(f => <FactChip key={f} icon={fa(faHeadphones)}>{f.charAt(0).toUpperCase() + f.slice(1)}</FactChip>)}
            {t.deliver_by && <FactChip icon={fa(faCalendarDays)}>By {day(t.deliver_by)}</FactChip>}
            <FactChip icon={fa(faCreditCard)}>{(t.payment_methods ?? []).map(m => (m === 'card' ? 'Card' : 'Installments')).join(' or ')}</FactChip>
            {t.auto_buy_limit != null && <FactChip icon={fa(faCheck)}>Asks above {money(t.auto_buy_limit, t.currency)}</FactChip>}
          </div>
        </PanelCard>
      )}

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
  return (
    <ListRow density="compact"
      leading={<IconDisc size={32} icon={fa(a.allowed ? faCheck : faBan)} />}
      title={actionWords(a, offers)}
      trailing={a.allowed ? <span className="ds-text-p-xs tabular-nums text-text-tertiary">{time(a.at)}</span> : <StatusPill tone="danger">Stopped</StatusPill>} />
  );
}

/* ───────────────────────── Control Tower ───────────────────────── */

function TowerColumn({ data, breakers }: { data: RunFull | null; breakers?: Breaker[] }) {
  if (!data) {
    return <StateBlock kind="empty" frame="surface" icon={fa(faShieldHalved)} title="Watching" description="Every step is checked here" />;
  }
  const checked = data.actions.length;
  const stopped = data.actions.filter(a => !a.allowed).length;
  // Count stopped actions that the agent fixed itself (one action can break two rules).
  const selfFixed = new Set(data.incidents.filter(i => i.status === 'self_corrected').map(i => i.action_id)).size;
  const byAction = new Map(data.actions.map(a => [a.id, a]));
  const paused = (breakers ?? []).filter(b => b.paused);
  return (
    <Stack gap={2}>
      {paused.map(b => (
        <PanelCard key={`${b.merchant_id}|${b.capability}`} size="sm" tone="warning" title={`${capabilityName(b.capability)} paused`} icon={fa(faPause)}
          actions={<Badge size="sm">{shopName(b.merchant_id)}</Badge>}>
          <div className="flex items-center justify-between gap-3">
            <span className="ds-text-p-sm text-text-secondary">Same mistake twice · waits for a person</span>
            {b.fix_id && <Link href="/approvals"><Button intent="accentPrimary" size="sm" shape="pill" ai={{ label: 'Review the fix', effect: 'view' }}>Review fix</Button></Link>}
          </div>
        </PanelCard>
      ))}
      <StatStrip items={[
        { label: 'Checked', value: checked, icon: fa(faShieldHalved) },
        { label: 'Stopped', value: stopped, icon: fa(faBan), tone: stopped ? 'danger' : 'neutral' },
        { label: 'Fixed itself', value: selfFixed, icon: fa(faCheck), tone: selfFixed ? 'success' : 'neutral' },
      ]} />
      {data.incidents.length === 0 ? (
        <StateBlock kind="empty" frame="surface" icon={fa(faCheck)} title="Nothing caught" description="Every action matched the real data" />
      ) : (
        <Feed>
          {data.incidents.slice().sort((a, b) => a.created_at.localeCompare(b.created_at)).map(i => (
            <FeedItem key={i.id} id={i.id}>
              <IncidentCard incident={i} action={i.action_id ? byAction.get(i.action_id) : undefined} />
            </FeedItem>
          ))}
        </Feed>
      )}
    </Stack>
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
      <div className="flex flex-wrap items-center gap-2">
        <Badge size="xs">{capabilityName(i.capability)}</Badge>
        <Badge size="xs">{shopName(i.merchant_id)}</Badge>
        {i.status === 'awaiting_approval' && (
          <Link href="/approvals"><Button intent="accentPrimary" size="sm" shape="pill" ai={{ label: 'Review the fix', effect: 'view' }}>Review fix</Button></Link>
        )}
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
      <div className="absolute -inset-2">
        <ScrollContainer framed elevated surface="tinted" radius="window" padding="md" className="h-full"
          header={<div className="mx-auto w-full" style={{ maxWidth: width }}><ColumnHead icon={icon} title={title} trailing={trailing} /></div>}>
          <div className="mx-auto flex w-full min-w-0 flex-col gap-2" style={{ maxWidth: width }}>{children}</div>
        </ScrollContainer>
      </div>
    </PageFrame>
  );
}
