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
import { useT } from '@/lib/i18n';
import { agentClaim, realFact } from '@/lib/words';

/** Every decision is recorded in the audit log under this name. */
const OPERATOR = 'Demo operator';

type FixDetail = { fix: FixProposal; evidence: Incident[]; template_description?: string };

export default function ApprovalsPage() {
  const pending = usePoll(async () => {
    const list = await api.fixes('pending');
    return Promise.all(list.map(f => api.fix(f.id) as unknown as Promise<FixDetail>));
  }, 3000);
  const all = usePoll(() => api.fixes(), 6000);
  // Decided cards leave at once; the next poll confirms it.
  const [gone, setGone] = useState<Set<string>>(new Set());
  const shown = (pending.data ?? []).filter(d => !gone.has(d.fix.id));
  const decided = (all.data ?? []).filter(f => f.status !== 'pending');
  const waiting = shown.length;
  const tt = useT();
  const { t } = tt;

  return (
    <PageWindow icon={<ListChecks />} title={t.approvals}
      trailing={<StatusPill tone={waiting ? 'warning' : 'success'}>{waiting ? t.nWaiting(waiting) : t.allClear}</StatusPill>}>
      {pending.loading ? <Skeleton className="h-48 w-full rounded-2xl" />
        : pending.error ? <EmptyState kind="error" onRetry={() => void pending.reload()} />
          : waiting === 0 ? <EmptyState icon={<Check />} title={t.nothingToApprove} description={t.nothingToApproveHint} />
            : (
              <Feed>
                {shown.map(d => (
                  <FeedItem key={d.fix.id}><FixCard d={d} onDone={() => { setGone(g => new Set(g).add(d.fix.id)); void pending.reload(); void all.reload(); }} /></FeedItem>
                ))}
              </Feed>
            )}

      {decided.length > 0 && (
        <Card>
          <CardHeader icon={<History />} title={t.decided} count={decided.length} />
          <Collapsible trigger={t.showDecisions}>
            <div className="flex flex-col">
              {decided.map(f => (
                <Row key={f.id} title={`${f.rule.id} · ${tt.rule(f.rule.id, f.rule.name, f.rule.template)}`} meta={<Badge size="xs">{tt.shop(f.merchant_id)}</Badge>}
                  trailing={<>
                    <span className="hidden text-xs text-muted-foreground sm:inline">{(f.decided_by ?? '').replace(/^human:/, '').replace('Demo operator', t.operator)} · {tt.day(f.decided_at)} {tt.time(f.decided_at)}</span>
                    <StatusPill tone={f.status === 'approved' ? 'success' : 'danger'}>{f.status === 'approved' ? t.approved : t.rejected}</StatusPill>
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
  const tt = useT();
  const { t } = tt;

  const decide = async (kind: 'approve' | 'reject') => {
    setBusy(kind);
    try {
      if (kind === 'approve') await api.approveFix(fix.id, OPERATOR);
      else await api.rejectFix(fix.id, OPERATOR, 'Rejected in the demo');
      toast.success(kind === 'approve' ? t.toastApproved : t.toastRejected);
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t.didntGoThrough);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card tone="warning">
      <CardHeader icon={<Pause />} title={t.capPaused(tt.capability(fix.capability))} actions={<Badge>{tt.shop(fix.merchant_id)}</Badge>} />
      {first && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge size="xs">{first.rule_id}</Badge>
            <span className="text-sm font-medium">{tt.rule(first.rule_id, first.rule_name)}</span>
            {evidence.length > 1 && <Badge size="xs" tone="danger">{evidence.length}×</Badge>}
          </div>
          <Claim who={t.claimAgent} tone="danger">{agentClaim(first, undefined, tt)}</Claim>
          <Claim who={t.claimReal} tone="success">{realFact(first, tt)}</Claim>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="info"><ShieldCheck />{t.newRuleId(fix.rule.id, tt.rule(fix.rule.id, fix.rule.name, fix.rule.template))}</Badge>
        <Badge tone="success">{t.stricterOnly}</Badge>
        {d.template_description && (
          <Tooltip content={tt.ruleDescription(fix.rule.id, d.template_description, fix.rule.template)}><button type="button" aria-label={t.aboutRule} className="text-muted-foreground hover:text-foreground"><Info className="size-4" /></button></Tooltip>
        )}
      </div>
      <Stats items={[
        { label: t.pastReplayed, value: fix.replay.checked },
        { label: t.mistakesStops, value: fix.replay.would_block_bad, tone: 'success' },
        { label: t.goodStops, value: fix.replay.would_block_good, tone: fix.replay.would_block_good ? 'danger' : 'success' },
      ]} />
      <div className="flex justify-end gap-2">
        <Button variant="danger" disabled={busy !== null} loading={busy === 'reject'} onClick={() => void decide('reject')}>{t.reject}</Button>
        <Button disabled={busy !== null} loading={busy === 'approve'} onClick={() => void decide('approve')}>{t.approve}</Button>
      </div>
    </Card>
  );
}
