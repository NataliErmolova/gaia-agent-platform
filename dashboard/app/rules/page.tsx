'use client';

import { useMemo } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Badge, Help, ListRow, PanelCard, SkeletonRow, StateBlock, StatStrip, StatusPill } from '@/components/system';
import { faScaleBalanced, faShieldHalved, faWandMagicSparkles, faBan } from '@/components/system/icons';
import { api, type RuleInfo } from '@/lib/api';
import { usePoll } from '@/lib/usePoll';
import { ruleName, shopName } from '@/lib/words';
import { PageWindow } from '@/components/demo/RunView';

const fa = (i: Parameters<typeof FontAwesomeIcon>[0]['icon']) => <FontAwesomeIcon icon={i} />;
const STATUS: Record<string, { label: string; tone: 'success' | 'warning' | 'neutral' | 'danger' }> = {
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
      <ListRow key={r.id} density="compact"
        leading={<Badge size="sm" className="w-12 justify-center">{r.id}</Badge>}
        title={ruleName(r.name)}
        meta={r.merchant_scope ? <Badge size="xs">{shopName(r.merchant_scope)}</Badge> : undefined}
        trailing={<span className="flex items-center gap-2">
          {n > 0 && <Badge size="xs" tone="danger" iconLeft={fa(faBan)}>{n}</Badge>}
          {r.status && r.status !== 'active' && <StatusPill tone={s.tone}>{s.label}</StatusPill>}
          {r.description && <Help side="left">{r.description}</Help>}
        </span>} />
    );
  };

  return (
    <PageWindow icon={fa(faScaleBalanced)} title="Rules" width={820} trailing={<Badge size="sm">Plain code · no AI judge</Badge>}>
      <StatStrip items={[
        { label: 'Built in', value: builtIn.length, icon: fa(faShieldHalved), loading: rules.loading },
        { label: 'Added by fixes', value: added.length, icon: fa(faWandMagicSparkles), loading: rules.loading },
        { label: 'Times they stopped a mistake', value: metrics.data?.blocked ?? 0, icon: fa(faBan), tone: 'danger', loading: metrics.loading },
      ]} />
      {rules.error && !rules.data ? <StateBlock kind="error" frame="surface" onRetry={() => void rules.reload()} /> : (
        <>
          <PanelCard size="sm" title="Built in" icon={fa(faShieldHalved)} count={builtIn.length}>
            <div className="flex flex-col gap-1">{rules.loading ? <><SkeletonRow /><SkeletonRow /><SkeletonRow /></> : builtIn.map(row)}</div>
          </PanelCard>
          <PanelCard size="sm" title="Added by fixes" icon={fa(faWandMagicSparkles)} count={added.length}>
            {added.length === 0 && !rules.loading ? <StateBlock kind="empty" size="line" title="None yet" description="Approved fixes add rules here" /> : (
              <div className="flex flex-col gap-1">{added.map(row)}</div>
            )}
          </PanelCard>
        </>
      )}
    </PageWindow>
  );
}
