'use client';

import { UserCheck } from 'lucide-react';
import Link from 'next/link';
import { BarList, Claim, Row, StepTrail } from '@/components/app/blocks';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Collapsible } from '@/components/ui/collapsible';
import { Skeleton } from '@/components/ui/skeleton';
import { api, orderEvidence, type ActionRecord, type Incident } from '@/lib/api';
import { usePoll } from '@/lib/usePoll';
import { agentClaim, capabilityName, realFact, ruleName, shopName, time } from '@/lib/words';

/*
  The operator's card for a paused capability: the trail on top, then what the agent got wrong (from the fix
  proposal's own evidence), what is paused and for whom, the proposed rule with its replay, and one-click Approve.
  The catches of this run that led here fold inside, so the column says it once.
*/

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** What a pause means for the customer, per capability. */
const BLOCKED: Record<string, string> = {
  choice: 'no product can be chosen until approved',
  messages: 'no purchase message can be sent until approved',
  card_payments: 'no card payment can be made until approved',
  installments: 'no installment can be applied for until approved',
  status: 'no status can be checked until approved',
};

type FixDetail = { fix: { id: string; rule: { id: string; name: string }; replay: { checked: number; would_block_bad: number; would_block_good: number } }; evidence?: Incident[] };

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

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid min-w-0 grid-cols-[64px_1fr] items-start gap-2 text-sm">
      <span className="pt-0.5 text-xs font-medium text-muted-foreground">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function ApprovalCard({ merchantId, capability, fixId, folded, actions, busy, onApproveFix, onResume }: ApprovalCardProps) {
  const detail = usePoll<FixDetail | null>(() => (fixId ? (api.fix(fixId) as unknown as Promise<FixDetail>) : Promise.resolve(null)), 10000, [fixId]);
  const d = detail.data;
  const evidence = orderEvidence(d?.evidence ?? []);
  const first = evidence[0];
  const same = first ? evidence.filter(e => e.rule_id === first.rule_id) : [];
  const replay = d?.fix.replay;
  const what = capabilityName(capability);

  return (
    <Card tone="warning">
      <CardHeader icon={<UserCheck />} title="Needs approval" actions={<Badge>{shopName(merchantId)}</Badge>} />
      <StepTrail label="Where it stands" steps={[
        { label: 'Same mistake twice', state: 'done' },
        { label: `${what} paused`, state: 'done' },
        { label: 'Your approval', state: 'active', tone: 'warning' },
      ]} />
      {fixId && !d ? <Skeleton className="h-28 w-full" /> : first ? (
        <section className="flex min-w-0 flex-col gap-2" aria-label="What went wrong">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <span className="min-w-0 text-sm font-semibold">{first.message}</span>
            <Badge tone="danger" size="xs">{span(same)}</Badge>
          </div>
          <Claim who="Agent" tone="danger">{agentClaim(first, first.action_id ? actions.get(first.action_id) : undefined)}</Claim>
          <Claim who="Real data" tone="success">{realFact(first)}</Claim>
        </section>
      ) : null}

      <Line label="Paused">
        <span className="flex min-w-0 flex-col">
          <span className="font-medium">{what} · {shopName(merchantId).toLowerCase()}</span>
          <span className="text-xs text-muted-foreground">{cap(BLOCKED[capability] ?? 'this step waits until approved')}</span>
        </span>
      </Line>

      {d && (
        <Line label="Fix">
          <div className="flex min-w-0 flex-col gap-2">
            <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5 font-medium">
              New rule: {ruleName(d.fix.rule.name)}
              <Badge tone="success" size="xs">Stricter only</Badge>
            </span>
            {replay && (
              <BarList label="Replayed on past actions" max={Math.max(replay.checked, 1)} items={[
                { key: 'bad', label: 'Mistakes it would block', value: replay.would_block_bad, display: `${replay.would_block_bad} of ${replay.checked}` },
                { key: 'good', label: 'Good actions it would block', value: replay.would_block_good, display: `${replay.would_block_good}`, tone: 'muted' },
              ]} />
            )}
          </div>
        </Line>
      )}

      {folded.length > 0 && (
        <Collapsible trigger={`${folded.length} ${folded.length === 1 ? 'catch' : 'catches'} in this run`}>
          <div className="flex min-w-0 flex-col">
            {folded.map(i => (
              <Row key={i.id} title={ruleName(i.rule_name)} description={agentClaim(i, i.action_id ? actions.get(i.action_id) : undefined)}
                leading={<Badge size="xs">{i.rule_id}</Badge>} trailing={<span className="text-xs tabular-nums text-muted-foreground">{time(i.created_at)}</span>} />
            ))}
          </div>
        </Collapsible>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {fixId && onApproveFix ? (
          <span data-demo="approve-fix"><Button size="sm" loading={busy} onClick={() => onApproveFix(fixId)}><UserCheck />Approve</Button></span>
        ) : onResume ? (
          <Button size="sm" loading={busy} onClick={() => onResume(merchantId, capability)}>Resume</Button>
        ) : null}
        <Button variant="outline" size="sm" asChild><Link href="/approvals">Details</Link></Button>
      </div>
    </Card>
  );
}
