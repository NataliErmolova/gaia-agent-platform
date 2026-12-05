'use client';

import { Check, History, Info, ListChecks, Pause, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Claim, EmptyState, Feed, FeedItem, PageWindow, Row, Stats } from '@/components/app/blocks';
import { Badge, StatusPill } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Collapsible } from '@/components/ui/collapsible';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip } from '@/components/ui/tooltip';
import { api, orderEvidence, type FixProposal, type Incident } from '@/lib/api';
import { usePoll } from '@/lib/usePoll';
import { agentClaim, capabilityName, day, realFact, ruleName, shopName, time } from '@/lib/words';

/** Every decision is recorded in the audit log under this name. */
const OPERATOR = 'Demo operator';

type FixDetail = { fix: FixProposal; evidence: Incident[]; template_description?: string };

export default function ApprovalsPage() {
  const pending = usePoll(async () => {
    const list = await api.fixes('pending');
    return Promise.all(list.map(f => api.fix(f.id) as unknown as Promise<FixDetail>));
  }, 3000);
  const all = usePoll(() => api.fixes(), 6000);
  const decided = (all.data ?? []).filter(f => f.status !== 'pending');
  const waiting = pending.data?.length ?? 0;

  return (
    <PageWindow icon={<ListChecks />} title="Approvals"
      trailing={<StatusPill tone={waiting ? 'warning' : 'success'}>{waiting ? `${waiting} waiting` : 'All clear'}</StatusPill>}>
      {pending.loading ? <Skeleton className="h-48 w-full rounded-2xl" />
        : pending.error ? <EmptyState kind="error" onRetry={() => void pending.reload()} />
          : waiting === 0 ? <EmptyState icon={<Check />} title="Nothing to approve" description="Fixes that need a person show up here" />
            : (
              <Feed>
                {(pending.data ?? []).map(d => (
                  <FeedItem key={d.fix.id}><FixCard d={d} onDone={() => { void pending.reload(); void all.reload(); }} /></FeedItem>
                ))}
              </Feed>
            )}

      {decided.length > 0 && (
        <Card>
          <CardHeader icon={<History />} title="Decided" count={decided.length} />
          <Collapsible trigger="Show decisions">
            <div className="flex flex-col">
              {decided.map(f => (
                <Row key={f.id} title={`${f.rule.id} · ${ruleName(f.rule.name)}`} meta={<Badge size="xs">{shopName(f.merchant_id)}</Badge>}
                  trailing={<>
                    <span className="hidden text-xs text-muted-foreground sm:inline">{(f.decided_by ?? '').replace(/^human:/, '')} · {day(f.decided_at)} {time(f.decided_at)}</span>
                    <StatusPill tone={f.status === 'approved' ? 'success' : 'danger'}>{f.status === 'approved' ? 'Approved' : 'Rejected'}</StatusPill>
                  </>} />
              ))}
            </div>
          </Collapsible>
        </Card>
      )}
    </PageWindow>
  );
}

function FixCard({ d, onDone }: { d: FixDetail; onDone: () => void }) {
  const { fix } = d;
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const evidence = orderEvidence(d.evidence ?? []);
  const first = evidence[0];

  const decide = async (kind: 'approve' | 'reject') => {
    setBusy(kind);
    try {
      if (kind === 'approve') await api.approveFix(fix.id, OPERATOR);
      else await api.rejectFix(fix.id, OPERATOR, 'Rejected in the demo');
      toast.success(kind === 'approve' ? 'Fix is live · capability back on' : 'Rejected · capability stays paused');
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'That didn’t go through');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card tone="warning">
      <CardHeader icon={<Pause />} title={`${capabilityName(fix.capability)} paused`} actions={<Badge>{shopName(fix.merchant_id)}</Badge>} />
      {first && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge size="xs">{first.rule_id}</Badge>
            <span className="text-sm font-medium">{first.rule_name}</span>
            {evidence.length > 1 && <Badge size="xs" tone="danger">{evidence.length}×</Badge>}
          </div>
          <Claim who="Agent" tone="danger">{agentClaim(first)}</Claim>
          <Claim who="Real data" tone="success">{realFact(first)}</Claim>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="info"><ShieldCheck />New rule {fix.rule.id} · {ruleName(fix.rule.name)}</Badge>
        <Badge tone="success">Stricter only</Badge>
        {d.template_description && (
          <Tooltip content={d.template_description}><button type="button" aria-label="About this rule" className="text-muted-foreground hover:text-foreground"><Info className="size-4" /></button></Tooltip>
        )}
      </div>
      <Stats items={[
        { label: 'Past actions replayed', value: fix.replay.checked },
        { label: 'Mistakes it stops', value: fix.replay.would_block_bad, tone: 'success' },
        { label: 'Good ones it stops', value: fix.replay.would_block_good, tone: fix.replay.would_block_good ? 'danger' : 'success' },
      ]} />
      <div className="flex justify-end gap-2">
        <Button variant="danger" disabled={busy !== null} loading={busy === 'reject'} onClick={() => void decide('reject')}>Reject</Button>
        <Button disabled={busy !== null} loading={busy === 'approve'} onClick={() => void decide('approve')}>Approve</Button>
      </div>
    </Card>
  );
}
