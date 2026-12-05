'use client';

import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  Badge, Button, Confirm, FactChip, Help, Input, ListRow, PanelCard, Skeleton, StateBlock, StatStrip, StatusPill, toast,
} from '@/components/system';
import { faCheck, faListCheck, faPause, faShieldHalved, faClockRotateLeft } from '@/components/system/icons';
import { api, orderEvidence, type FixProposal, type Incident } from '@/lib/api';
import { useOperator, usePoll } from '@/lib/usePoll';
import { agentClaim, capabilityName, day, realFact, ruleName, shopName, time } from '@/lib/words';
import { Claim, Feed, FeedItem, PageWindow } from '@/components/demo/RunView';

type FixDetail = { fix: FixProposal; evidence: Incident[]; template_description?: string };

export default function ApprovalsPage() {
  const pending = usePoll(async () => {
    const list = await api.fixes('pending');
    return Promise.all(list.map(f => api.fix(f.id) as unknown as Promise<FixDetail>));
  }, 3000);
  const all = usePoll(() => api.fixes(), 6000);
  const [operator, setOperator] = useOperator();
  const decided = (all.data ?? []).filter(f => f.status !== 'pending');

  return (
    <PageWindow icon={<FontAwesomeIcon icon={faListCheck} />} title="Approvals"
      trailing={<StatusPill tone={pending.data?.length ? 'warning' : 'success'}>{pending.data?.length ? `${pending.data.length} waiting` : 'All clear'}</StatusPill>}>
      {pending.loading ? (
        <PanelCard size="sm" title={<Skeleton className="h-4 w-40" />}><Skeleton className="h-24 w-full" /></PanelCard>
      ) : pending.error ? (
        <StateBlock kind="error" frame="surface" onRetry={() => void pending.reload()} />
      ) : (pending.data ?? []).length === 0 ? (
        <StateBlock kind="empty" frame="surface" icon={<FontAwesomeIcon icon={faCheck} />} title="Nothing to approve" description="Fixes that need a person show up here" />
      ) : (
        <Feed>
          {(pending.data ?? []).map(d => (
            <FeedItem key={d.fix.id} id={d.fix.id}>
              <FixCard d={d} operator={operator} setOperator={setOperator} onDone={() => { void pending.reload(); void all.reload(); }} />
            </FeedItem>
          ))}
        </Feed>
      )}

      {decided.length > 0 && (
        <PanelCard size="sm" title="Decided" icon={<FontAwesomeIcon icon={faClockRotateLeft} />} count={decided.length} collapsible defaultOpen={false}>
          <div className="flex flex-col gap-1">
            {decided.map(f => (
              <ListRow key={f.id} density="compact" title={`${f.rule.id} · ${ruleName(f.rule.name)}`}
                meta={<Badge size="xs">{shopName(f.merchant_id)}</Badge>}
                trailing={<span className="flex items-center gap-2">
                  <span className="ds-text-p-xs text-text-tertiary">{(f.decided_by ?? '').replace(/^human:/, '')} · {day(f.decided_at)} {time(f.decided_at)}</span>
                  <StatusPill tone={f.status === 'approved' ? 'success' : 'danger'}>{f.status === 'approved' ? 'Approved' : 'Rejected'}</StatusPill>
                </span>} />
            ))}
          </div>
        </PanelCard>
      )}
    </PageWindow>
  );
}

function FixCard({ d, operator, setOperator, onDone }: { d: FixDetail; operator: string; setOperator: (v: string) => void; onDone: () => void }) {
  const { fix } = d;
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [askReject, setAskReject] = useState(false);
  const evidence = orderEvidence(d.evidence ?? []);
  const first = evidence[0];
  const needName = operator.trim() ? undefined : 'Type your name first: every decision is signed';

  const decide = async (kind: 'approve' | 'reject') => {
    setBusy(kind);
    try {
      if (kind === 'approve') await api.approveFix(fix.id, operator.trim());
      else await api.rejectFix(fix.id, operator.trim(), 'Rejected in the demo');
      toast(kind === 'approve' ? 'Fix is live · capability back on' : 'Rejected · capability stays paused');
      onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'That didn’t go through');
    } finally {
      setBusy(null);
      setAskReject(false);
    }
  };

  return (
    <PanelCard size="sm" tone="warning" title={`${capabilityName(fix.capability)} paused`} icon={<FontAwesomeIcon icon={faPause} />}
      actions={<Badge size="sm">{shopName(fix.merchant_id)}</Badge>}>
      {first && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <Badge size="xs">{first.rule_id}</Badge>
            <span className="ds-text-p-sm font-medium text-text-primary">{first.rule_name}</span>
            {evidence.length > 1 && <Badge size="xs" tone="danger">{evidence.length}×</Badge>}
          </div>
          <Claim who="Agent" tone="danger">{agentClaim(first)}</Claim>
          <Claim who="Real data" tone="success">{realFact(first)}</Claim>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <FactChip icon={<FontAwesomeIcon icon={faShieldHalved} />}>New rule {fix.rule.id} · {ruleName(fix.rule.name)}</FactChip>
        <Badge size="sm" tone="success">Stricter only</Badge>
        {d.template_description && <Help>{d.template_description}</Help>}
      </div>

      <StatStrip items={[
        { label: 'Past actions replayed', value: fix.replay.checked },
        { label: 'Mistakes it stops', value: fix.replay.would_block_bad, tone: 'success' },
        { label: 'Good ones it stops', value: fix.replay.would_block_good, tone: fix.replay.would_block_good ? 'danger' : 'success' },
      ]} />

      <div className="flex flex-col gap-2 sm-layout:flex-row sm-layout:items-center">
        <Input layout="labelInside" label="Your name" value={operator} onChange={e => setOperator(e.target.value)} containerClassName="min-w-0 flex-1"
          ai={{ label: 'Operator name' }} />
        <div className="flex gap-2">
          <Button intent="white" tone="danger" shape="pill" disabled={!!needName || busy !== null} title={needName} loading={busy === 'reject'}
            onClick={() => setAskReject(true)} ai={{ label: 'Reject the fix', effect: 'update' }}>Reject</Button>
          <Button intent="filledPrimary" shape="pill" disabled={!!needName || busy !== null} title={needName} loading={busy === 'approve'}
            onClick={() => void decide('approve')} ai={{ label: 'Approve the fix', effect: 'commit' }}>Approve</Button>
        </div>
      </div>
      <Confirm open={askReject} onClose={() => setAskReject(false)} title="Reject this fix?" description={`${capabilityName(fix.capability)} stays paused until someone resumes it.`}
        confirmLabel="Reject" tone="danger" onConfirm={() => void decide('reject')} />
    </PanelCard>
  );
}
