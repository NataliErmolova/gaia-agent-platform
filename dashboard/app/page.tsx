"use client";

import Link from "next/link";
import { api } from "@/lib/api";
import { usePoll } from "@/lib/usePoll";
import { Capability, Card, ClaimVsReal, Empty, ErrorBox, Loading, PageHeader, SeverityBadge, Stat, StatusBadge, Time, Badge } from "@/components/ui";

export default function Overview() {
  const metrics = usePoll(api.metrics);
  const incidents = usePoll(() => api.incidents({ limit: 6 }));
  const fixes = usePoll(() => api.fixes("pending"));
  const health = usePoll(api.health, 10000);
  const m = metrics.data;
  const maxRule = Math.max(1, ...(m?.by_rule ?? []).map((r) => r.count));

  return (
    <>
      <PageHeader
        title="Overview"
        intro="Every action the agent tries is checked against real data (TBC, the catalog, the user's mandate) before it happens. This is what was caught and what is waiting for you."
        right={
          health.data && (
            <div className="row">
              <Badge tone={health.data.status === "ok" ? "good" : "bad"}>API {health.data.status}</Badge>
              {health.data.payments && <Badge tone="info">payments: {health.data.payments}</Badge>}
              {health.data.installments && <Badge tone="info">installments: {health.data.installments}</Badge>}
            </div>
          )
        }
      />
      <ErrorBox error={metrics.error} />

      {(fixes.data?.length ?? 0) > 0 && (
        <div className="notice" style={{ marginBottom: 16 }}>
          {fixes.data!.length} fix{fixes.data!.length > 1 ? "es" : ""} waiting for one click. <Link href="/approvals">Open approvals →</Link>
        </div>
      )}

      {metrics.loading && !m ? (
        <Loading />
      ) : m ? (
        <div className="stats">
          <Stat label="Runs" value={m.runs} />
          <Stat label="Agent actions" value={m.actions} />
          <Stat label="Blocked before harm" value={m.blocked} tone={m.blocked ? "warn" : undefined} />
          <Stat label="Mistakes per 100 actions" value={m.errors_per_100_actions.toFixed(1)} hint="lower is better; tracked per model and prompt" />
          <Stat label="Self-corrected, no human" value={`${m.self_corrected_pct.toFixed(0)}%`} tone="good" />
          <Stat label="Median time to fix" value={m.median_seconds_to_fix == null ? "—" : `${m.median_seconds_to_fix.toFixed(1)}s`} />
          <Stat label="Open incidents" value={m.incidents_open} tone={m.incidents_open ? "bad" : "good"} />
        </div>
      ) : null}

      <div className="grid-2">
        <Card title="Paused right now" actions={<Link href="/breakers">Kill switch →</Link>}>
          {!m?.paused?.length ? (
            <Empty>Nothing is paused. All capabilities are running.</Empty>
          ) : (
            <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0, gap: 8 }}>
              {m.paused.map((p) => (
                <li key={`${p.merchant_id}|${p.capability}`} className="spread">
                  <span>
                    <Capability c={p.capability} /> <span className="muted">for {p.merchant_id === "*" ? "all merchants" : p.merchant_id}</span>
                  </span>
                  <Badge tone="warn">paused</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Caught, by rule">
          {!m?.by_rule?.length ? (
            <Empty>No mistakes caught yet.</Empty>
          ) : (
            m.by_rule.map((r) => (
              <div className="bar-row" key={r.rule_id}>
                <span className="mono">{r.rule_id}</span>
                <div className="bar" style={{ width: `${(100 * r.count) / maxRule}%` }} />
                <span>{r.count}</span>
              </div>
            ))
          )}
        </Card>
      </div>

      <div style={{ height: 16 }} />
      <Card title="Latest incidents" actions={<Link href="/incidents">All incidents →</Link>}>
        <ErrorBox error={incidents.error} />
        {!incidents.data?.length ? (
          <Empty>No incidents. When the agent makes a mistake it shows up here, next to the real data.</Empty>
        ) : (
          <div className="stack">
            {incidents.data.map((i) => (
              <div key={i.id}>
                <div className="spread">
                  <div className="row">
                    <SeverityBadge severity={i.severity} />
                    <strong>{i.rule_id} · {i.rule_name}</strong>
                    <span className="muted">{i.merchant_id}</span>
                  </div>
                  <div className="row">
                    <StatusBadge status={i.status} />
                    <Time at={i.created_at} />
                    <Link href={`/runs/${i.run_id}`}>run →</Link>
                  </div>
                </div>
                <div className="muted" style={{ marginTop: 4 }}>{i.message}</div>
                <ClaimVsReal v={i} compact />
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
