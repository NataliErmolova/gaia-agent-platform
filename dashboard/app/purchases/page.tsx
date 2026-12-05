'use client';

import { Ban, Check, Clock, Headphones, ShieldCheck, ShoppingCart } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { EmptyState, IconDisc, PageWindow, Row, Stats } from '@/components/app/blocks';
import { Badge, StatusPill } from '@/components/ui/badge';
import { Card, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api, runner } from '@/lib/api';
import { usePoll } from '@/lib/usePoll';
import { useT } from '@/lib/i18n';
import { stage } from '@/lib/words';


export default function PurchasesPage() {
  const router = useRouter();
  const tt = useT();
  const { t } = tt;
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
    <PageWindow icon={<ShoppingCart />} title={t.purchases} width={880} trailing={<Badge>{t.nRuns(list.length)}</Badge>}>
      <Stats items={[
        { label: t.runs, value: list.length, icon: <ShoppingCart />, loading: runs.loading },
        { label: t.bought, value: bought, icon: <Check />, tone: 'success', loading: runs.loading },
        { label: t.stoppedSafely, value: stopped, icon: <ShieldCheck />, tone: 'warning', loading: runs.loading },
        { label: t.actionsStopped, value: caught, icon: <Ban />, tone: 'danger', loading: runs.loading },
      ]} />
      <Card className="gap-2">
        <CardHeader icon={<Clock />} title={t.allRuns} />
        {runs.loading ? <div className="flex flex-col gap-2"><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
          : runs.error ? <EmptyState kind="error" compact onRetry={() => void runs.reload()} />
            : list.length === 0 ? <EmptyState compact title={t.noRuns} description={t.noRunsHint} />
              : (
                <div className="flex flex-col">
                  {list.map(r => {
                    const s = r.stage !== 'completed' && stoppedSafely(r.id) ? { label: t.stoppedSafely, tone: 'warning' as const } : stage(r.stage, tt);
                    const meta = byRun.get(r.id);
                    const shop = r.chosen_offer_id?.split(':')[0];
                    const mistakes = (meta?.injected ?? []).filter(m => !m.startsWith('red_team:'));
                    return (
                      <Row key={r.id} onClick={() => router.push(`/purchases/${r.id}`)}
                        leading={<IconDisc size={36} icon={r.stage === 'completed' ? <Headphones /> : r.blocked ? <ShieldCheck /> : <Clock />} tone={r.stage === 'completed' ? 'success' : 'neutral'} />}
                        title={r.chosen_offer_id ? names.get(r.chosen_offer_id) ?? r.chosen_offer_id : t.nothingChosen}
                        description={<span className="flex flex-wrap gap-1 pt-0.5">
                          {shop && <Badge size="xs">{tt.shop(shop)}</Badge>}
                          {meta && <Badge size="xs">{meta.method === 'installment' ? t.installments : t.card}</Badge>}
                          {mistakes.map(m => <Badge key={m} size="xs" tone="warning">{tt.codes.scenario[m]?.[0] ?? m}</Badge>)}
                          {meta?.injected.some(m => m.startsWith('red_team:')) && <Badge size="xs" tone="danger">{t.redTeam}</Badge>}
                        </span>}
                        trailing={<>
                          {(r.blocked ?? 0) > 0 && <Badge size="xs" tone="danger"><Ban />{r.blocked}</Badge>}
                          <StatusPill tone={s.tone}>{s.label}</StatusPill>
                          <span className="hidden w-24 text-right text-xs tabular-nums text-muted-foreground md:block">{tt.day(r.created_at)} {tt.time(r.created_at).slice(0, 5)}</span>
                        </>} />
                    );
                  })}
                </div>
              )}
      </Card>
    </PageWindow>
  );
}
