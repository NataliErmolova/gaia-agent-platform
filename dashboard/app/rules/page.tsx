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
import { useT } from '@/lib/i18n';

const STATUS_TONE: Record<string, Tone> = { active: 'success', proposed: 'warning', disabled: 'neutral', rejected: 'danger' };

export default function RulesPage() {
  const rules = usePoll(() => api.rules(), 6000);
  const tt = useT();
  const { t } = tt;
  const metrics = usePoll(() => api.metrics(), 6000);
  const fired = useMemo(() => new Map((metrics.data?.by_rule ?? []).map(r => [r.rule_id, r.count])), [metrics.data]);
  const list = rules.data ?? [];
  const builtIn = list.filter(r => r.kind !== 'template');
  const added = list.filter(r => r.kind === 'template');

  const row = (r: RuleInfo) => {
    const st = r.status ?? 'active';
    const s = { label: t.ruleStatus[st] ?? st, tone: STATUS_TONE[st] ?? ('neutral' as const) };
    const about = tt.ruleDescription(r.id, r.description);
    const n = fired.get(r.id) ?? 0;
    return (
      <Row key={r.id} leading={<Badge className="w-12 justify-center">{r.id}</Badge>} title={tt.rule(r.id, r.name, r.template)}
        meta={r.merchant_scope ? <Badge size="xs">{tt.shop(r.merchant_scope)}</Badge> : undefined}
        trailing={<>
          {n > 0 && <Badge size="xs" tone="danger"><Ban />{n}</Badge>}
          {r.status && r.status !== 'active' && <StatusPill tone={s.tone}>{s.label}</StatusPill>}
          {about && <Tooltip content={about} side="left"><button type="button" aria-label={t.about(r.id)} className="text-muted-foreground hover:text-foreground"><Info className="size-4" /></button></Tooltip>}
        </>} />
    );
  };
  const skeleton = <div className="flex flex-col gap-2"><Skeleton className="h-9" /><Skeleton className="h-9" /><Skeleton className="h-9" /></div>;

  return (
    <PageWindow icon={<Scale />} title={t.rules} width={820} trailing={<Badge>{t.plainCode}</Badge>}>
      <Stats items={[
        { label: t.builtIn, value: builtIn.length, icon: <ShieldCheck />, loading: rules.loading },
        { label: t.addedByFixes, value: added.length, icon: <Sparkles />, loading: rules.loading },
        { label: t.timesStopped, value: metrics.data?.blocked ?? 0, icon: <Ban />, tone: 'danger', loading: metrics.loading },
      ]} />
      {rules.error && !rules.data ? <EmptyState kind="error" onRetry={() => void rules.reload()} /> : (
        <>
          <Card className="gap-2">
            <CardHeader icon={<ShieldCheck />} title={t.builtIn} count={builtIn.length} />
            {rules.loading ? skeleton : <div className="flex flex-col">{builtIn.map(row)}</div>}
          </Card>
          <Card className="gap-2">
            <CardHeader icon={<Sparkles />} title={t.addedByFixes} count={added.length} />
            {added.length === 0 && !rules.loading ? <EmptyState compact title={t.noneYet} description={t.noneYetHint} /> : <div className="flex flex-col">{added.map(row)}</div>}
          </Card>
        </>
      )}
    </PageWindow>
  );
}
