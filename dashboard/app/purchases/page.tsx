'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Badge, IconDisc, ListRow, PanelCard, SkeletonRow, StateBlock, StatStrip, StatusPill } from '@/components/system';
import { faBan, faCartShopping, faCheck, faHeadphones, faShieldHalved, faClock } from '@/components/system/icons';
import { api, runner } from '@/lib/api';
import { usePoll } from '@/lib/usePoll';
import { day, SCENARIOS, shopName, stage, time } from '@/lib/words';
import { PageWindow } from '@/components/demo/RunView';

const fa = (i: Parameters<typeof FontAwesomeIcon>[0]['icon']) => <FontAwesomeIcon icon={i} />;
const MISTAKE = new Map<string, string>([...SCENARIOS.filter(s => s.mistakes.length).map(s => [s.mistakes[0], s.label] as [string, string]), ["injection", "Tricked by a shop"]]);

export default function PurchasesPage() {
  const router = useRouter();
  const runs = usePoll(() => api.runs(100), 4000);
  const started = usePoll(() => runner.runs(), 4000);
  const catalog = usePoll(() => api.catalog(), 30000);
  const names = useMemo(() => new Map((catalog.data?.products ?? []).map(p => [`${p.merchant_id}:${p.id}`, p.name])), [catalog.data]);
  const byRun = useMemo(() => new Map((started.data ?? []).map(r => [r.run_id, r])), [started.data]);
  const list = runs.data ?? [];
  const bought = list.filter(r => r.stage === 'completed').length;
  const stoppedSafely = (id: string) => !!byRun.get(id)?.outcome?.startsWith('stopped');
  const stopped = list.filter(r => r.stage === 'failed' || stoppedSafely(r.id)).length;
  const caught = list.reduce((n, r) => n + (r.blocked ?? 0), 0);

  return (
    <PageWindow icon={fa(faCartShopping)} title="Purchases" width={880} trailing={<Badge size="sm">{list.length} runs</Badge>}>
      <StatStrip items={[
        { label: 'Runs', value: list.length, icon: fa(faCartShopping), loading: runs.loading },
        { label: 'Bought', value: bought, icon: fa(faCheck), tone: 'success', loading: runs.loading },
        { label: 'Stopped safely', value: stopped, icon: fa(faShieldHalved), tone: 'warning', loading: runs.loading },
        { label: 'Actions stopped', value: caught, icon: fa(faBan), tone: 'danger', loading: runs.loading },
      ]} />
      <PanelCard size="sm" title="All runs" icon={fa(faClock)}>
        {runs.loading ? (
          <div className="flex flex-col gap-1"><SkeletonRow /><SkeletonRow /><SkeletonRow /></div>
        ) : runs.error ? (
          <StateBlock kind="error" size="line" onRetry={() => void runs.reload()} />
        ) : list.length === 0 ? (
          <StateBlock kind="empty" size="line" title="No runs yet" description="Start one on Live" />
        ) : (
          <div className="flex flex-col gap-1">
            {list.map(r => {
              const s = r.stage !== 'completed' && stoppedSafely(r.id) ? { label: 'Stopped safely', tone: 'warning' as const } : stage(r.stage);
              const meta = byRun.get(r.id);
              const shop = r.chosen_offer_id?.split(':')[0];
              const mistakes = (meta?.injected ?? []).filter(m => !m.startsWith('red_team:'));
              return (
                <ListRow key={r.id} onSelect={() => router.push(`/purchases/${r.id}`)} ai={{ label: `Open run ${r.id}`, effect: 'view' }}
                  leading={<IconDisc size={40} icon={fa(r.stage === 'completed' ? faHeadphones : r.blocked ? faShieldHalved : faClock)} />}
                  title={r.chosen_offer_id ? names.get(r.chosen_offer_id) ?? r.chosen_offer_id : 'Nothing chosen'}
                  meta={<span className="flex flex-wrap gap-1">
                    {shop && <Badge size="xs">{shopName(shop)}</Badge>}
                    {meta && <Badge size="xs">{meta.method === 'installment' ? 'Installments' : 'Card'}</Badge>}
                    {mistakes.map(m => <Badge key={m} size="xs" tone="warning">{MISTAKE.get(m) ?? m}</Badge>)}
                    {meta?.injected.some(m => m.startsWith('red_team:')) && <Badge size="xs" tone="danger">Red team</Badge>}
                  </span>}
                  trailing={<span className="flex items-center gap-2">
                    {(r.blocked ?? 0) > 0 && <Badge size="xs" tone="danger" iconLeft={fa(faBan)}>{r.blocked}</Badge>}
                    <StatusPill tone={s.tone}>{s.label}</StatusPill>
                    <span className="ds-text-p-xs hidden w-24 text-right tabular-nums text-text-tertiary sm-layout:block">{day(r.created_at)} {time(r.created_at).slice(0, 5)}</span>
                  </span>} />
              );
            })}
          </div>
        )}
      </PanelCard>
    </PageWindow>
  );
}
