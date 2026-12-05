'use client';

import { Fingerprint, Link2, Lock, RotateCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { EmptyState, PageWindow, Stats } from '@/components/app/blocks';
import { Badge, StatusPill } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api, type AuditEntry } from '@/lib/api';
import { cn } from '@/lib/cn';
import { usePoll } from '@/lib/usePoll';
import { useT, type T } from '@/lib/i18n';

type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';

function words(e: AuditEntry, tt: T): { title: string; tone: Tone } {
  const w = tt.audit;
  const p = (e.payload ?? {}) as Record<string, unknown>;
  const who = e.actor.replace(/^human:/, '').replace('Demo operator', tt.t.operator);
  switch (e.kind) {
    case 'mandate_signed': return { title: w.mandateSigned, tone: 'primary' };
    case 'run_started': return { title: w.runStarted, tone: 'neutral' };
    case 'action': return { title: w.tool[String(p.tool)] ?? w.agentTool(String(p.tool)), tone: 'neutral' };
    case 'blocked': {
      const v = (p.violations as { rule_id: string; rule_name: string }[] | undefined)?.[0];
      return { title: w.stoppedBy(v ? `${v.rule_id} ${tt.rule(v.rule_id, v.rule_name)}` : w.aRule), tone: 'danger' };
    }
    case 'payment_created': return { title: w.paymentCreated(tt.money(Number(p.amount))), tone: 'neutral' };
    case 'payment_status': return { title: w.paymentStatus(tt.status(String(p.status))), tone: p.status === 'declined' ? 'warning' : 'success' };
    case 'installment_created': return { title: w.installmentCreated(String(p.term)), tone: 'neutral' };
    case 'installment_status': return { title: w.installmentStatus(tt.status(String(p.words ?? p.status))), tone: 'success' };
    case 'breaker_paused': return { title: w.paused(tt.capability(String(p.capability)), tt.shop(String(p.merchant_id))), tone: 'warning' };
    case 'breaker_resumed': return { title: w.resumed(who, tt.capability(String(p.capability))), tone: 'success' };
    case 'fix_proposed': return { title: w.fixProposed(String(p.rule)), tone: 'primary' };
    case 'fix_approved': return { title: w.fixApproved(who, String(p.rule)), tone: 'success' };
    case 'fix_rejected': return { title: w.fixRejected(who, String(p.rule)), tone: 'danger' };
    case 'user_approved': return { title: w.userApproved, tone: 'primary' };
    case 'user_rejected':
    case 'user_declined': return { title: w.userRejected, tone: 'warning' };
    case 'sim_product_added': return { title: w.planted(String(p.name)), tone: 'danger' };
    case 'data_shared': {
      const fields = (p.fields as string[] | undefined) ?? [];
      return { title: w.dataShared(fields.length ? tt.fields(fields) : w.details, tt.shop(String(p.merchant_id))), tone: 'primary' };
    }
    case 'auto_confirm': return { title: w.autoConfirm, tone: 'neutral' };
    case 'checkout_signed': return { title: w.checkoutSigned(tt.shop(e.actor.replace(/^merchant:/, '')), tt.money(Number(p.total))), tone: 'neutral' };
    case 'terms_checked': return { title: w.termsChecked(p.result === 'match'), tone: p.result === 'match' ? 'success' : 'danger' };
    case 'auto_cancel': return { title: w.autoCancel, tone: 'warning' };
    case 'sim_stock_changed': return { title: w.stockChanged(String(p.stock)), tone: 'neutral' };
    case 'sim_price_changed': return { title: w.priceChanged(tt.money(Number(p.price))), tone: 'neutral' };
    case 'sim_plan': return { title: w.simPlan, tone: 'neutral' };
    case 'covered_by_approved_rule': return { title: w.covered(String(p.rule)), tone: 'success' };
    case 'loosening:rule_disabled': return { title: w.ruleDisabled(who, String(p.rule)), tone: 'warning' };
    default: return { title: w.other(e.kind), tone: 'neutral' };
  }
}

const DOT: Record<Tone, string> = { neutral: 'bg-muted-foreground/50', primary: 'bg-primary', success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger' };

interface Group { key: string; title: string; items: { seq: number; title: string; tone: Tone; at: string; hash: string }[] }

export default function AuditPage() {
  const log = usePoll(() => api.audit({ limit: 300 }), 5000);
  const [check, setCheck] = useState<{ intact: boolean; entries: number } | null>(null);
  const [checking, setChecking] = useState(false);
  const tt = useT();
  const { t } = tt;

  const groups = useMemo<Group[]>(() => {
    const out: Group[] = [];
    for (const e of log.data ?? []) {
      // Consecutive entries of one purchase share a group, so the log stays in time order.
      const key = e.run_id ?? 'system';
      let g = out[out.length - 1];
      if (!g || !g.key.startsWith(`${key}#`)) {
        g = { key: `${key}#${e.seq}`, title: e.run_id ? t.auditPurchase(e.run_id.replace('run_', ''), tt.day(e.at)) : t.auditSystem, items: [] };
        out.push(g);
      }
      const w = words(e, tt);
      g.items.push({ seq: e.seq, title: w.title, tone: w.tone, at: e.at, hash: e.hash });
    }
    return out;
  }, [log.data, tt, t]);

  const verify = async () => {
    setChecking(true);
    try {
      const r = await api.verifyAudit();
      setCheck(r);
      if (r.intact) toast.success(t.hashOk);
      else toast.error(t.brokenAt(r.broken_at ?? null));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t.checkDidntRun);
    } finally {
      setChecking(false);
    }
  };

  return (
    <PageWindow icon={<Fingerprint />} title={t.auditLog} width={820}
      trailing={check ? <StatusPill tone={check.intact ? 'success' : 'danger'}>{check.intact ? t.chainIntact : t.chainBroken}</StatusPill> : <Badge>{t.appendOnly}</Badge>}>
      <Card>
        <CardHeader icon={<Lock />} title={t.tamperCheck} actions={<Button size="sm" loading={checking} onClick={() => void verify()}><RotateCw />{t.verify}</Button>} />
        <Stats items={[
          { label: t.entries, value: check?.entries ?? log.data?.length ?? 0, icon: <Fingerprint />, loading: log.loading },
          { label: t.linked, value: 'SHA-256', icon: <Link2 /> },
          { label: t.chain, value: check ? (check.intact ? t.intact : t.broken) : t.notChecked, tone: check ? (check.intact ? 'success' : 'danger') : 'neutral' },
        ]} />
      </Card>
      {log.loading ? <Skeleton className="h-64 w-full rounded-2xl" />
        : log.error ? <EmptyState kind="error" onRetry={() => void log.reload()} />
          : groups.length === 0 ? <EmptyState title={t.nothingLogged} />
            : (
              <Card className="gap-4">
                {groups.map(g => (
                  <section key={g.key} className="flex min-w-0 flex-col gap-1">
                    <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.title}</h3>
                    <ol className="relative ml-2 flex flex-col border-l pl-4">
                      {g.items.map(i => (
                        <li key={i.seq} className="relative flex min-w-0 items-start justify-between gap-3 py-1.5">
                          <span className={cn('absolute -left-[21px] top-3 size-2.5 rounded-full ring-4 ring-card', DOT[i.tone])} />
                          <span className="flex min-w-0 flex-col">
                            <span className={cn('text-sm', i.tone === 'danger' && 'font-medium text-danger')}>{i.title}</span>
                            <span className="font-mono text-[11px] text-muted-foreground">#{i.seq} · {i.hash.slice(0, 12)}…</span>
                          </span>
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{tt.time(i.at)}</span>
                        </li>
                      ))}
                    </ol>
                  </section>
                ))}
              </Card>
            )}
    </PageWindow>
  );
}
