'use client';

import { Ban, BarChart3, Check, Clock, Gauge, Pause, Scale, ShieldCheck, Sparkles, Store, UserCheck } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarList, EmptyState, PageWindow, Row, Stats } from '@/components/app/blocks';
import { Badge, StatusPill } from '@/components/ui/badge';
import { Card, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { usePoll } from '@/lib/usePoll';
import { capabilityName, ruleName, shopName } from '@/lib/words';

export default function OverviewPage() {
  const { data: m, error, loading, reload } = usePoll(() => api.metrics(), 3000);
  const breakers = usePoll(() => api.breakers(), 3000);
  const paused = (breakers.data ?? []).filter(b => b.paused);

  // The minute buckets, from the first minute anything happened.
  const timeline = m?.timeline ?? [];
  const firstBusy = timeline.findIndex(t => t.allowed + t.blocked > 0);
  const buckets = (firstBusy < 0 ? timeline.slice(-15) : timeline.slice(Math.max(0, Math.min(firstBusy, timeline.length - 15))))
    .map(b => ({ ...b, label: new Date(b.minute).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }));

  return (
    <PageWindow icon={<Gauge />} title="Overview" width={1040}
      trailing={paused.length ? <StatusPill tone="warning">{paused.length} paused</StatusPill> : <StatusPill tone="success">Nothing paused</StatusPill>}>
      {error && !m ? <EmptyState kind="error" onRetry={() => void reload()} /> : (
        <>
          <Stats items={[
            { label: 'Checks run', value: m?.checks_run ?? 0, icon: <ShieldCheck />, loading },
            { label: 'Actions allowed', value: m?.allowed ?? 0, icon: <Check />, loading },
            { label: 'Stopped', value: m?.blocked ?? 0, icon: <Ban />, tone: 'danger', loading },
            { label: 'Fixed itself', value: m ? `${Math.round(m.self_corrected_pct)}%` : '', icon: <Sparkles />, tone: 'success', loading },
            { label: 'Fixed by people', value: m?.fixed_by_people ?? 0, icon: <UserCheck />, loading },
            { label: 'Median to fix', value: m?.median_seconds_to_fix != null ? `${m.median_seconds_to_fix}s` : '—', icon: <Clock />, loading },
          ]} />

          <Card>
            <CardHeader icon={<BarChart3 />} title="Every action, checked" actions={<Badge>Per minute</Badge>} />
            {loading ? <Skeleton className="h-[200px] w-full" /> : (
              <div className="h-[220px] w-full" role="img" aria-label="Allowed and stopped actions per minute">
                <ResponsiveContainer>
                  <BarChart data={buckets} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                    <CartesianGrid vertical={false} stroke="rgb(var(--border))" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} stroke="rgb(var(--muted-foreground))" />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={11} stroke="rgb(var(--muted-foreground))" />
                    <Tooltip cursor={{ fill: 'rgb(var(--muted))' }} contentStyle={{ background: 'rgb(var(--card))', border: '1px solid rgb(var(--border))', borderRadius: 12, fontSize: 12 }} />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="allowed" name="Allowed" stackId="a" fill="rgb(var(--primary))" />
                    <Bar dataKey="blocked" name="Stopped" stackId="a" fill="rgb(var(--danger))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <div className="grid gap-3 md:grid-cols-2">
            <Card>
              <CardHeader icon={<Scale />} title="Caught by rule" />
              {(m?.by_rule ?? []).length === 0 ? <EmptyState compact title="Nothing caught yet" /> : (
                <BarList label="Mistakes by rule" items={(m?.by_rule ?? []).map(r => ({ key: r.rule_id, label: `${r.rule_id} · ${ruleName(r.rule_name)}`, value: r.count }))} />
              )}
            </Card>
            <Card>
              <CardHeader icon={<Store />} title="Caught by shop" />
              {(m?.by_merchant ?? []).length === 0 ? <EmptyState compact title="Nothing caught yet" /> : (
                <BarList label="Mistakes by shop" items={(m?.by_merchant ?? []).map(r => ({ key: r.merchant_id, label: shopName(r.merchant_id), value: r.count, tone: 'accent' as const }))} />
              )}
            </Card>
          </div>

          {paused.length > 0 && (
            <Card tone="warning">
              <CardHeader icon={<Pause />} title="Paused now" count={paused.length} />
              <div className="flex flex-col">
                {paused.map(b => (
                  <Row key={`${b.merchant_id}|${b.capability}`} title={capabilityName(b.capability)} meta={<Badge size="xs">{shopName(b.merchant_id)}</Badge>}
                    trailing={b.rule_id ? <Badge size="xs" tone="danger">{b.rule_id}</Badge> : undefined} />
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </PageWindow>
  );
}
