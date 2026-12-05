'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { AutoHeight, Badge, BarList, Button, GroupLabel, KeyValue, ListRow, PanelCard, Skeleton, StepTrail } from '@/components/system';
import { faChevronDown, faUserShield } from '@/components/system/icons';
import { api, orderEvidence, type ActionRecord, type Incident } from '@/lib/api';
import { usePoll } from '@/lib/usePoll';
import { agentClaim, capabilityName, realFact, ruleName, shopName, time } from '@/lib/words';
import { Claim } from './RunView';

/*
  The operator's card for a paused capability: the trail on top, then what the agent got wrong (from the
  fix proposal's own evidence), what is paused and for whom, the proposed rule with its replay, and the
  one-click Approve. The catches of this run that led here fold inside, so the column says it once.
*/

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const fa = (i: Parameters<typeof FontAwesomeIcon>[0]['icon']) => <FontAwesomeIcon icon={i} />;

/** What a pause means for the customer, per capability. */
const BLOCKED: Record<string, string> = {
  choice: 'no product can be chosen until approved',
  messages: 'no purchase message can be sent until approved',
  card_payments: 'no card payment can be made until approved',
  installments: 'no installment can be applied for until approved',
  status: 'no status can be checked until approved',
};

type FixDetail = { fix: { id: string; rule: { id: string; name: string }; replay: { checked: number; would_block_bad: number; would_block_good: number } }; evidence?: Incident[]; template_description?: string };

export interface ApprovalCardProps {
  merchantId: string;
  capability: string;
  fixId?: string | null;
  /** This run's catches behind the pause (folded inside the card). */
  folded: Incident[];
  actions: Map<string, ActionRecord>;
  busy?: boolean;
  onApproveFix?: (fixId: string) => void;
  onResume?: (merchantId: string, capability: string) => void;
}

function span(items: Incident[]): string {
  if (items.length < 2) return 'once';
  const ts = items.map(i => Date.parse(i.created_at)).filter(Number.isFinite);
  const min = Math.max(1, Math.ceil((Math.max(...ts) - Math.min(...ts)) / 60000));
  return `${items.length}× in ${min} min`;
}

export function ApprovalCard({ merchantId, capability, fixId, folded, actions, busy, onApproveFix, onResume }: ApprovalCardProps) {
  const detail = usePoll<FixDetail | null>(() => (fixId ? (api.fix(fixId) as unknown as Promise<FixDetail>) : Promise.resolve(null)), 10000, [fixId]);
  const d = detail.data;
  const evidence = orderEvidence(d?.evidence ?? []);
  const first = evidence[0];
  const same = first ? evidence.filter(e => e.rule_id === first.rule_id) : [];
  const replay = d?.fix.replay;
  const [open, setOpen] = useState(false);
  const what = capabilityName(capability);

  return (
    <PanelCard size="sm" tone="warning" title="Needs approval" icon={fa(faUserShield)} actions={<Badge size="sm">{shopName(merchantId)}</Badge>}>
      <StepTrail aria-label="Where it stands" steps={[
        { label: 'Same mistake twice', state: 'done' },
        { label: `${what} paused`, state: 'done' },
        { label: 'Your approval', state: 'active', tone: 'warning' },
      ]} />
      <AutoHeight>
        <div className="flex min-w-0 flex-col gap-3">
          {fixId && !d ? (
            <Skeleton className="h-28 w-full rounded-2xl" />
          ) : first ? (
            <section className="flex min-w-0 flex-col gap-2" aria-label="What went wrong">
              <div className="flex min-w-0 items-start justify-between gap-2">
                <span className="ds-text-p-sm min-w-0 font-semibold text-text-primary">{first.message}</span>
                <Badge tone="danger" size="xs" className="shrink-0">{span(same)}</Badge>
              </div>
              <Claim who="Agent" tone="danger">{agentClaim(first, first.action_id ? actions.get(first.action_id) : undefined)}</Claim>
              <Claim who="Real data" tone="success">{realFact(first)}</Claim>
            </section>
          ) : null}

          <section className="flex min-w-0 flex-col gap-1" aria-label="Paused">
            <KeyValue label="Paused" labelWidth={72}>
              <span className="flex min-w-0 flex-col">
                <span>{what} · {shopName(merchantId).toLowerCase()}</span>
                <span className="ds-text-p-xs font-normal text-text-secondary">{cap(BLOCKED[capability] ?? 'this step waits until approved')}</span>
              </span>
            </KeyValue>
          </section>

          {d && (
            <section className="flex min-w-0 flex-col gap-2" aria-label="Proposed fix">
              <KeyValue label="Fix" labelWidth={72}>
                <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
                  <span>New rule: {ruleName(d.fix.rule.name)}</span>
                  <Badge tone="success" size="xs">Stricter only</Badge>
                </span>
              </KeyValue>
              {replay && (
                <BarList label="Replayed on past actions" max={Math.max(replay.checked, 1)} items={[
                  { key: 'bad', label: 'Mistakes it would block', value: replay.would_block_bad, display: `${replay.would_block_bad} of ${replay.checked}` },
                  { key: 'good', label: 'Good actions it would block', value: replay.would_block_good, display: `${replay.would_block_good}`, color: 2 },
                ]} />
              )}
            </section>
          )}

          {folded.length > 0 && (
            <section className="flex min-w-0 flex-col gap-1" aria-label="Catches in this run">
              <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
                className="flex items-center gap-1.5 self-start rounded-full px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-stroke-focus,currentColor)]">
                <GroupLabel>{folded.length} {folded.length === 1 ? 'catch' : 'catches'} in this run</GroupLabel>
                <span className={`text-text-tertiary transition-transform duration-200 [&_svg]:size-3 ${open ? 'rotate-180' : ''}`}>{fa(faChevronDown)}</span>
              </button>
              {open && (
                <div className="flex min-w-0 flex-col">
                  {folded.map(i => (
                    <ListRow key={i.id} density="compact" title={ruleName(i.rule_name)} description={agentClaim(i, i.action_id ? actions.get(i.action_id) : undefined)} descriptionLines={1}
                      leading={<Badge size="xs">{i.rule_id}</Badge>}
                      trailing={<span className="ds-text-p-xs tabular-nums text-text-tertiary">{time(i.created_at)}</span>} />
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </AutoHeight>
      <div className="flex flex-wrap items-center gap-2">
        {fixId && onApproveFix ? (
          <span data-demo="approve-fix">
            <Button intent="filledPrimary" size="sm" shape="pill" iconLeft={fa(faUserShield)} loading={busy} onClick={() => onApproveFix(fixId)} ai={{ label: 'Approve the fix as operator', effect: 'commit' }}>Approve</Button>
          </span>
        ) : onResume ? (
          <Button intent="filledPrimary" size="sm" shape="pill" loading={busy} onClick={() => onResume(merchantId, capability)} ai={{ label: 'Resume as operator', effect: 'commit' }}>Resume</Button>
        ) : null}
        <Link href="/approvals"><Button intent="white" size="sm" shape="pill" ai={{ label: 'Open approvals', effect: 'view' }}>Details</Button></Link>
      </div>
    </PanelCard>
  );
}
