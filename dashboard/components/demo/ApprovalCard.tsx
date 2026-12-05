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
import { useT } from '@/lib/i18n';
import { agentClaim, realFact } from '@/lib/words';

/*
  The operator's card for a paused capability: the trail on top, then what the agent got wrong (from the fix
  proposal's own evidence), what is paused and for whom, the proposed rule with its replay, and one-click Approve.
  The catches of this run that led here fold inside, so the column says it once.
*/

type FixDetail = { fix: { id: string; rule: { id: string; name: string; template?: string }; replay: { checked: number; would_block_bad: number; would_block_good: number } }; evidence?: Incident[] };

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

function span(items: Incident[], t: ReturnType<typeof useT>['t']): string {
  if (items.length < 2) return t.once;
  const ts = items.map(i => Date.parse(i.created_at)).filter(Number.isFinite);
  const min = Math.max(1, Math.ceil((Math.max(...ts) - Math.min(...ts)) / 60000));
  return t.timesIn(items.length, min);
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 text-sm">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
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
  const tt = useT();
  const { t } = tt;
  const what = tt.capability(capability);

  return (
    <Card tone="warning">
      <CardHeader icon={<UserCheck />} title={t.needsApproval} actions={<Badge>{tt.shop(merchantId)}</Badge>} />
      <StepTrail label={t.needsApproval} steps={[
        { label: t.sameTwice, state: 'done' },
        { label: t.capPaused(what), state: 'done' },
        { label: t.yourApproval, state: 'active', tone: 'warning' },
      ]} />
      {fixId && !d ? <Skeleton className="h-28 w-full" /> : first ? (
        <section className="flex min-w-0 flex-col gap-2" aria-label={t.sameTwice}>
          <div className="flex min-w-0 items-start justify-between gap-2">
            <span className="min-w-0 text-sm font-semibold">{tt.lang === 'ka' ? tt.rule(first.rule_id, first.rule_name) : first.message}</span>
            <Badge tone="danger" size="xs">{span(same, t)}</Badge>
          </div>
          <Claim who={t.claimAgent} tone="danger">{agentClaim(first, first.action_id ? actions.get(first.action_id) : undefined, tt)}</Claim>
          <Claim who={t.claimReal} tone="success">{realFact(first, tt)}</Claim>
        </section>
      ) : null}

      <Line label={t.paused}>
        <span className="flex min-w-0 flex-col">
          <span className="font-medium">{what} · {tt.shop(merchantId)}</span>
          <span className="text-xs text-muted-foreground">{t.blocked[capability] ?? t.blockedDefault}</span>
        </span>
      </Line>

      {d && (
        <Line label={t.fix}>
          <div className="flex min-w-0 flex-col gap-2">
            <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5 font-medium">
              {t.newRule(tt.rule(d.fix.rule.id, d.fix.rule.name, d.fix.rule.template))}
              <Badge tone="success" size="xs">{t.stricterOnly}</Badge>
            </span>
            {replay && (
              <BarList label={t.replayed} max={Math.max(replay.checked, 1)} items={[
                { key: 'bad', label: t.wouldBlockBad, value: replay.would_block_bad, display: t.nOfM(replay.would_block_bad, replay.checked) },
                { key: 'good', label: t.wouldBlockGood, value: replay.would_block_good, display: `${replay.would_block_good}`, tone: 'muted' },
              ]} />
            )}
          </div>
        </Line>
      )}

      {folded.length > 0 && (
        <Collapsible trigger={t.catchesInRun(folded.length)}>
          <div className="flex min-w-0 flex-col">
            {folded.map(i => (
              <Row key={i.id} title={tt.rule(i.rule_id, i.rule_name)} description={agentClaim(i, i.action_id ? actions.get(i.action_id) : undefined, tt)}
                leading={<Badge size="xs">{i.rule_id}</Badge>} trailing={<span className="text-xs tabular-nums text-muted-foreground">{tt.time(i.created_at)}</span>} />
            ))}
          </div>
        </Collapsible>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {fixId && onApproveFix ? (
          <span data-demo="approve-fix"><Button size="sm" loading={busy} onClick={() => onApproveFix(fixId)}><UserCheck />{t.approve}</Button></span>
        ) : onResume ? (
          <Button size="sm" loading={busy} onClick={() => onResume(merchantId, capability)}>{t.resume}</Button>
        ) : null}
        <Button variant="outline" size="sm" asChild><Link href="/approvals">{t.details}</Link></Button>
      </div>
    </Card>
  );
}
