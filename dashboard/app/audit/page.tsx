'use client';

import { useMemo, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Badge, Button, PanelCard, SkeletonRow, StateBlock, StatStrip, StatusPill, Timeline, toast, type TimelineGroup, type TimelineTone } from '@/components/system';
import { faFingerprint, faLink, faLock, faRotateRight } from '@/components/system/icons';
import { api, type AuditEntry } from '@/lib/api';
import { usePoll } from '@/lib/usePoll';
import { capabilityName, day, shopName, time } from '@/lib/words';
import { PageWindow } from '@/components/demo/RunView';

const fa = (i: Parameters<typeof FontAwesomeIcon>[0]['icon']) => <FontAwesomeIcon icon={i} />;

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
};

function words(e: AuditEntry): { title: string; tone: TimelineTone } {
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
    case 'auto_confirm': return { title: 'Shop confirmed stock', tone: 'neutral' };
    default: return { title: e.kind.replace(/_/g, ' '), tone: 'neutral' };
  }
}

export default function AuditPage() {
  const log = usePoll(() => api.audit({ limit: 300 }), 5000);
  const [check, setCheck] = useState<{ intact: boolean; entries: number } | null>(null);
  const [checking, setChecking] = useState(false);

  const groups = useMemo<TimelineGroup[]>(() => {
    const out: TimelineGroup[] = [];
    for (const e of log.data ?? []) {
      // Consecutive entries of one purchase share a group, so the log stays in time order.
      const key = e.run_id ?? 'system';
      let g = out[out.length - 1];
      if (!g || !g.key.startsWith(`${key}#`)) {
        g = { key: `${key}#${e.seq}`, title: e.run_id ? `Purchase ${e.run_id.replace('run_', '')} · ${day(e.at)}` : 'Mandates and rules', items: [] };
        out.push(g);
      }
      const w = words(e);
      g.items.push({
        key: String(e.seq), tone: w.tone, title: w.title, time: time(e.at),
        body: <span className="ds-text-p-xs font-mono text-text-tertiary">#{e.seq} · {e.hash.slice(0, 12)}…</span>,
      });
    }
    return out;
  }, [log.data]);

  const verify = async () => {
    setChecking(true);
    try {
      const r = await api.verifyAudit();
      setCheck(r);
      toast(r.intact ? 'Every entry matches its hash' : `Broken at entry ${r.broken_at}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'The check didn’t run');
    } finally {
      setChecking(false);
    }
  };

  return (
    <PageWindow icon={fa(faFingerprint)} title="Audit log" width={820}
      trailing={check ? <StatusPill tone={check.intact ? 'success' : 'danger'}>{check.intact ? 'Chain intact' : 'Chain broken'}</StatusPill> : <Badge size="sm">Append only</Badge>}>
      <PanelCard size="sm" title="Tamper check" icon={fa(faLock)}
        actions={<Button intent="filledPrimary" size="sm" shape="pill" iconLeft={fa(faRotateRight)} loading={checking} onClick={() => void verify()} ai={{ label: 'Verify the chain', effect: 'view' }}>Verify</Button>}>
        <StatStrip items={[
          { label: 'Entries', value: check?.entries ?? log.data?.length ?? 0, icon: fa(faFingerprint), loading: log.loading },
          { label: 'Each linked to the last', value: 'SHA-256', icon: fa(faLink) },
          { label: 'Chain', value: check ? (check.intact ? 'Intact' : 'Broken') : 'Not checked', tone: check ? (check.intact ? 'success' : 'danger') : 'neutral' },
        ]} />
      </PanelCard>
      {log.loading ? (
        <PanelCard size="sm"><SkeletonRow /><SkeletonRow /><SkeletonRow /></PanelCard>
      ) : log.error ? (
        <StateBlock kind="error" frame="surface" onRetry={() => void log.reload()} />
      ) : groups.length === 0 ? (
        <StateBlock kind="empty" frame="surface" title="Nothing logged yet" />
      ) : (
        <PanelCard size="sm"><Timeline groups={groups} label="Audit log" /></PanelCard>
      )}
    </PageWindow>
  );
}
