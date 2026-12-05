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
import { capabilityName, day, shopName, time } from '@/lib/words';

type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';

const TOOL: Record<string, string> = {
  search_offers: 'Agent searched the shops',
  choose_offer: 'Agent chose a product',
  quote_installment: 'Agent got installment quotes',
  ask_user: 'Agent asked the customer',
  create_payment: 'Agent paid by card',
  get_payment_status: 'Agent checked the payment',
  create_installment: 'Agent applied for installments',
  send_signing_link: 'Agent sent the signing link',
  get_installment_status: 'Agent checked the application',
  send_message: 'Agent wrote to the customer',
  get_context: 'Agent read the purchase',
  share_buyer_data: 'Agent asked to send the buyer’s details',
};

function words(e: AuditEntry): { title: string; tone: Tone } {
  const p = (e.payload ?? {}) as Record<string, unknown>;
  const who = e.actor.replace(/^human:/, '');
  switch (e.kind) {
    case 'mandate_signed': return { title: 'Customer signed the mandate', tone: 'primary' };
    case 'run_started': return { title: 'Purchase started', tone: 'neutral' };
    case 'action': return { title: TOOL[String(p.tool)] ?? `Agent: ${String(p.tool)}`, tone: 'neutral' };
    case 'blocked': {
      const v = (p.violations as { rule_id: string; rule_name: string }[] | undefined)?.[0];
      return { title: `Stopped · ${v ? `${v.rule_id} ${v.rule_name}` : 'a rule'}`, tone: 'danger' };
    }
    case 'payment_created': return { title: `Card payment created · ${String(p.amount)} GEL`, tone: 'neutral' };
    case 'payment_status': return { title: `TBC says payment ${String(p.status)}`, tone: 'success' };
    case 'installment_created': return { title: `Installment application · ${String(p.term)} months`, tone: 'neutral' };
    case 'installment_status': return { title: `TBC says ${String(p.words ?? p.status)}`, tone: 'success' };
    case 'breaker_paused': return { title: `Paused ${capabilityName(String(p.capability))} · ${shopName(String(p.merchant_id))}`, tone: 'warning' };
    case 'breaker_resumed': return { title: `${who} resumed ${capabilityName(String(p.capability))}`, tone: 'success' };
    case 'fix_proposed': return { title: `Fix proposed · new rule ${String(p.rule)}`, tone: 'primary' };
    case 'fix_approved': return { title: `${who} approved rule ${String(p.rule)}`, tone: 'success' };
    case 'fix_rejected': return { title: `${who} rejected rule ${String(p.rule)}`, tone: 'danger' };
    case 'user_approved': return { title: 'Customer approved the purchase', tone: 'primary' };
    case 'user_rejected': return { title: 'Customer declined the purchase', tone: 'warning' };
    case 'sim_product_added': return { title: `Red-team product planted · ${String(p.name)}`, tone: 'danger' };
    case 'data_shared': return { title: `Buyer’s ${((p.fields as string[] | undefined) ?? []).join(', ') || 'details'} sent to ${shopName(String(p.merchant_id))}`, tone: 'primary' };
    case 'auto_confirm': return { title: 'Shop confirmed stock', tone: 'neutral' };
    default: return { title: e.kind.replace(/_/g, ' '), tone: 'neutral' };
  }
}

const DOT: Record<Tone, string> = { neutral: 'bg-muted-foreground/50', primary: 'bg-primary', success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger' };

interface Group { key: string; title: string; items: { seq: number; title: string; tone: Tone; at: string; hash: string }[] }

export default function AuditPage() {
  const log = usePoll(() => api.audit({ limit: 300 }), 5000);
  const [check, setCheck] = useState<{ intact: boolean; entries: number } | null>(null);
  const [checking, setChecking] = useState(false);

  const groups = useMemo<Group[]>(() => {
    const out: Group[] = [];
    for (const e of log.data ?? []) {
      // Consecutive entries of one purchase share a group, so the log stays in time order.
      const key = e.run_id ?? 'system';
      let g = out[out.length - 1];
      if (!g || !g.key.startsWith(`${key}#`)) {
        g = { key: `${key}#${e.seq}`, title: e.run_id ? `Purchase ${e.run_id.replace('run_', '')} · ${day(e.at)}` : 'Mandates and rules', items: [] };
        out.push(g);
      }
      const w = words(e);
      g.items.push({ seq: e.seq, title: w.title, tone: w.tone, at: e.at, hash: e.hash });
    }
    return out;
  }, [log.data]);

  const verify = async () => {
    setChecking(true);
    try {
      const r = await api.verifyAudit();
      setCheck(r);
      if (r.intact) toast.success('Every entry matches its hash');
      else toast.error(`Broken at entry ${r.broken_at}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The check didn’t run');
    } finally {
      setChecking(false);
    }
  };

  return (
    <PageWindow icon={<Fingerprint />} title="Audit log" width={820}
      trailing={check ? <StatusPill tone={check.intact ? 'success' : 'danger'}>{check.intact ? 'Chain intact' : 'Chain broken'}</StatusPill> : <Badge>Append only</Badge>}>
      <Card>
        <CardHeader icon={<Lock />} title="Tamper check" actions={<Button size="sm" loading={checking} onClick={() => void verify()}><RotateCw />Verify</Button>} />
        <Stats items={[
          { label: 'Entries', value: check?.entries ?? log.data?.length ?? 0, icon: <Fingerprint />, loading: log.loading },
          { label: 'Each linked to the last', value: 'SHA-256', icon: <Link2 /> },
          { label: 'Chain', value: check ? (check.intact ? 'Intact' : 'Broken') : 'Not checked', tone: check ? (check.intact ? 'success' : 'danger') : 'neutral' },
        ]} />
      </Card>
      {log.loading ? <Skeleton className="h-64 w-full rounded-2xl" />
        : log.error ? <EmptyState kind="error" onRetry={() => void log.reload()} />
          : groups.length === 0 ? <EmptyState title="Nothing logged yet" />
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
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{time(i.at)}</span>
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
