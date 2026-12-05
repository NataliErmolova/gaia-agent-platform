'use client';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Badge, BarChart, BarList, ListRow, PanelCard, PanelGrid, Skeleton, StateBlock, StatStrip, StatusPill } from '@/components/system';
import { faBan, faCheck, faClock, faGaugeHigh, faPause, faShieldHalved, faUserShield, faWandMagicSparkles, faStore, faScaleBalanced, faChartColumn } from '@/components/system/icons';
import { api } from '@/lib/api';
import { usePoll } from '@/lib/usePoll';
import { capabilityName, ruleName, shopName } from '@/lib/words';
import { PageWindow } from '@/components/demo/RunView';

const fa = (i: Parameters<typeof FontAwesomeIcon>[0]['icon']) => <FontAwesomeIcon icon={i} />;

export default function OverviewPage() {
  const { data: m, error, loading, reload } = usePoll(() => api.metrics(), 3000);
  const breakers = usePoll(() => api.breakers(), 3000);
  const paused = (breakers.data ?? []).filter(b => b.paused);

  // The minute buckets, from the first minute anything happened.
  const timeline = m?.timeline ?? [];
  const firstBusy = timeline.findIndex(t => t.allowed + t.blocked > 0);
  const buckets = firstBusy < 0 ? timeline.slice(-15) : timeline.slice(Math.max(0, Math.min(firstBusy, timeline.length - 15)));

  return (
    <PageWindow icon={fa(faGaugeHigh)} title="Overview" width={1040}
      trailing={paused.length ? <StatusPill tone="warning">{paused.length} paused</StatusPill> : <StatusPill tone="success">Nothing paused</StatusPill>}>
      {error && !m ? (
        <StateBlock kind="error" frame="surface" onRetry={() => void reload()} />
      ) : (
        <>
          <StatStrip items={[
            { label: 'Checks run', value: m?.checks_run ?? 0, icon: fa(faShieldHalved), loading },
            { label: 'Actions allowed', value: m?.allowed ?? 0, icon: fa(faCheck), loading },
            { label: 'Stopped', value: m?.blocked ?? 0, icon: fa(faBan), tone: 'danger', loading },
            { label: 'Fixed itself', value: m ? `${Math.round(m.self_corrected_pct)}%` : '', icon: fa(faWandMagicSparkles), tone: 'success', loading },
            { label: 'Fixed by people', value: m?.fixed_by_people ?? 0, icon: fa(faUserShield), loading },
            { label: 'Median to fix', value: m?.median_seconds_to_fix != null ? `${m.median_seconds_to_fix}s` : '—', icon: fa(faClock), loading },
          ]} />

          <PanelCard size="sm" title="Every action, checked" icon={fa(faChartColumn)} actions={<Badge size="sm">Per minute</Badge>}>
            {loading ? <Skeleton className="h-40 w-full" /> : (
              <BarChart label="Actions per minute" height={180}
                series={[{ id: 'allowed', label: 'Allowed', color: 0 }, { id: 'blocked', label: 'Stopped', color: 1 }]}
                points={buckets.map(b => ({
                  key: b.minute,
                  label: new Date(b.minute).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  values: [b.allowed, b.blocked],
                }))} />
            )}
          </PanelCard>

          <PanelGrid min={320}>
            <PanelCard size="sm" title="Caught by rule" icon={fa(faScaleBalanced)}>
              {(m?.by_rule ?? []).length === 0 ? <StateBlock kind="empty" size="line" title="Nothing caught yet" /> : (
                <BarList label="Mistakes by rule" items={(m?.by_rule ?? []).map(r => ({ key: r.rule_id, label: `${r.rule_id} · ${ruleName(r.rule_name)}`, value: r.count }))} />
              )}
            </PanelCard>
            <PanelCard size="sm" title="Caught by shop" icon={fa(faStore)}>
              {(m?.by_merchant ?? []).length === 0 ? <StateBlock kind="empty" size="line" title="Nothing caught yet" /> : (
                <BarList label="Mistakes by shop" items={(m?.by_merchant ?? []).map(r => ({ key: r.merchant_id, label: shopName(r.merchant_id), value: r.count, color: 1 }))} />
              )}
            </PanelCard>
          </PanelGrid>

          {paused.length > 0 && (
            <PanelCard size="sm" tone="warning" title="Paused now" icon={fa(faPause)} count={paused.length}>
              <div className="flex flex-col gap-1">
                {paused.map(b => (
                  <ListRow key={`${b.merchant_id}|${b.capability}`} density="compact" title={capabilityName(b.capability)}
                    meta={<Badge size="xs">{shopName(b.merchant_id)}</Badge>} trailing={b.rule_id ? <Badge size="xs" tone="danger">{b.rule_id}</Badge> : undefined} />
                ))}
              </div>
            </PanelCard>
          )}
        </>
      )}
    </PageWindow>
  );
}
