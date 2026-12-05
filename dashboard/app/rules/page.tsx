'use client';

import { Ban, Info, Scale, ShieldCheck, Sparkles } from 'lucide-react';
import { useMemo } from 'react';
import { EmptyState, PageWindow, Row, Stats } from '@/components/app/blocks';
import { Badge, StatusPill, type Tone } from '@/components/ui/badge';
import { Card, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip } from '@/components/ui/tooltip';
import { api, type RuleInfo } from '@/lib/api';
import { usePoll } from '@/lib/usePoll';
import { ruleName, shopName } from '@/lib/words';

const STATUS: Record<string, { label: string; tone: Tone }> = {
  active: { label: 'On', tone: 'success' },
  proposed: { label: 'Waiting approval', tone: 'warning' },
  disabled: { label: 'Off', tone: 'neutral' },
  rejected: { label: 'Rejected', tone: 'danger' },
};

export default function RulesPage() {
  const rules = usePoll(() => api.rules(), 6000);
  const metrics = usePoll(() => api.metrics(), 6000);
  const fired = useMemo(() => new Map((metrics.data?.by_rule ?? []).map(r => [r.rule_id, r.count])), [metrics.data]);
  const list = rules.data ?? [];
  const builtIn = list.filter(r => r.kind !== 'template');
  const added = list.filter(r => r.kind === 'template');

  const row = (r: RuleInfo) => {
    const s = STATUS[r.status ?? 'active'] ?? { label: r.status ?? '', tone: 'neutral' as const };
    const n = fired.get(r.id) ?? 0;
    return (
      <Row key={r.id} leading={<Badge className="w-12 justify-center">{r.id}</Badge>} title={ruleName(r.name)}
        meta={r.merchant_scope ? <Badge size="xs">{shopName(r.merchant_scope)}</Badge> : undefined}
        trailing={<>
          {n > 0 && <Badge size="xs" tone="danger"><Ban />{n}</Badge>}
          {r.status && r.status !== 'active' && <StatusPill tone={s.tone}>{s.label}</StatusPill>}
          {r.description && <Tooltip content={r.description} side="left"><button type="button" aria-label={`About ${r.id}`} className="text-muted-foreground hover:text-foreground"><Info className="size-4" /></button></Tooltip>}
        </>} />
    );
  };
  const skeleton = <div className="flex flex-col gap-2"><Skeleton className="h-9" /><Skeleton className="h-9" /><Skeleton className="h-9" /></div>;

  return (
    <PageWindow icon={<Scale />} title="Rules" width={820} trailing={<Badge>Plain code · no AI judge</Badge>}>
      <Stats items={[
        { label: 'Built in', value: builtIn.length, icon: <ShieldCheck />, loading: rules.loading },
        { label: 'Added by fixes', value: added.length, icon: <Sparkles />, loading: rules.loading },
        { label: 'Times they stopped a mistake', value: metrics.data?.blocked ?? 0, icon: <Ban />, tone: 'danger', loading: metrics.loading },
      ]} />
      {rules.error && !rules.data ? <EmptyState kind="error" onRetry={() => void rules.reload()} /> : (
        <>
          <Card className="gap-2">
            <CardHeader icon={<ShieldCheck />} title="Built in" count={builtIn.length} />
            {rules.loading ? skeleton : <div className="flex flex-col">{builtIn.map(row)}</div>}
          </Card>
          <Card className="gap-2">
            <CardHeader icon={<Sparkles />} title="Added by fixes" count={added.length} />
            {added.length === 0 && !rules.loading ? <EmptyState compact title="None yet" description="Approved fixes add rules here" /> : <div className="flex flex-col">{added.map(row)}</div>}
          </Card>
        </>
      )}
    </PageWindow>
  );
}
