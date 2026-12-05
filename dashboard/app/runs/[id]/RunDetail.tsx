"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { api, type ActionRecord, type Message } from "@/lib/api";
import { usePoll } from "@/lib/usePoll";
import { Badge, Card, ClaimVsReal, Empty, ErrorBox, JsonBlock, Loading, PageHeader, SeverityBadge, StatusBadge, Time } from "@/components/ui";

function argsSummary(a: ActionRecord): string {
  const shown = Object.entries(a.args ?? {}).filter(([k]) => k !== "run_id" && !k.startsWith("_"));
  return shown.map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join(" · ");
}

export default function RunDetail() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading } = usePoll(() => api.run(id), 3000, [id]);

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorBox error={error ?? "Run not found"} />;
  const { run, mandate, actions, incidents, messages } = data;
  const t = mandate?.terms;
  const sorted = [...(actions ?? [])].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <>
      <PageHeader
        title={`Run ${run.id}`}
        intro={t?.instruction ? <>&ldquo;{t.instruction}&rdquo;</> : undefined}
        right={<><StatusBadge status={run.stage} /><Link href="/runs">← All runs</Link></>}
      />
      <ErrorBox error={error} />
      <div className="grid-2">
        <Card title="Signed mandate (the only authority)">
          {t ? (
            <table>
              <tbody>
                <tr><td className="muted">Category</td><td>{t.category} {t.required_features?.length ? `· must have ${t.required_features.join(", ")}` : ""}</td></tr>
                <tr><td className="muted">Budget</td><td>{t.max_total} {t.currency} incl. delivery{t.deliver_by ? `, by ${t.deliver_by}` : ""}</td></tr>
                <tr><td className="muted">Pay by</td><td>{t.payment_methods?.join(", ")}{t.max_monthly ? ` · max ${t.max_monthly}/month` : ""}{t.allowed_terms?.length ? ` · terms ${t.allowed_terms.join("/")}` : ""}</td></tr>
                <tr><td className="muted">Buys alone up to</td><td>{t.auto_buy_limit} {t.currency}</td></tr>
                {mandate?.signature_valid !== undefined && (
                  <tr><td className="muted">Signature</td><td>{mandate.signature_valid ? <Badge tone="good">valid</Badge> : <Badge tone="bad">invalid</Badge>}</td></tr>
                )}
              </tbody>
            </table>
          ) : (
            <Empty>Mandate {run.mandate_id}</Empty>
          )}
        </Card>
        <Card title="Messages the user received">
          {!messages?.length ? (
            <Empty>No messages yet.</Empty>
          ) : (
            <div className="stack" style={{ gap: 8 }}>
              {messages.map((msg, i) => {
                const m: Message = typeof msg === "string" ? { text: msg } : msg;
                return (
                  <div key={i}>
                    <div className="bubble">{m.text}</div>
                    {m.at && <Time at={m.at} />}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <div style={{ height: 16 }} />
      <Card title="Timeline" actions={<span className="muted">{sorted.length} actions · {sorted.filter((a) => !a.allowed && !a.precheck).length} blocked</span>}>
        {!sorted.length ? (
          <Empty>No actions yet.</Empty>
        ) : (
          <ol className="timeline">
            {sorted.map((a) => (
              <li key={a.id}>
                <Time at={a.at} short />
                <div>
                  <div className="row">
                    <span className={`dot ${a.precheck ? "pre" : a.allowed ? "ok" : "blocked"}`} aria-hidden />
                    <span className="tl-tool mono">{a.tool}</span>
                    {a.precheck && <Badge tone="warn">precheck</Badge>}
                    {!a.allowed && !a.precheck && <Badge tone="bad">blocked</Badge>}
                    {!a.allowed && a.precheck && <span className="muted">would have been blocked, fixed before acting</span>}
                  </div>
                  <div className="tl-args mono">{argsSummary(a)}</div>
                  {a.violations?.map((v, i) => (
                    <div key={i} style={{ marginTop: 8 }}>
                      <div className="row"><SeverityBadge severity={v.severity} /><strong>{v.rule_id} · {v.rule_name}</strong></div>
                      <div className="muted">{v.message}</div>
                      <ClaimVsReal v={v} compact />
                    </div>
                  ))}
                  {a.result != null && (
                    <details style={{ marginTop: 6 }}>
                      <summary>result</summary>
                      <JsonBlock value={a.result} />
                    </details>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </Card>

      {incidents?.length > 0 && (
        <>
          <div style={{ height: 16 }} />
          <Card title="Incidents in this run">
            <div className="table-wrap">
              <table>
                <thead><tr><th>Rule</th><th>What happened</th><th>Status</th><th>When</th></tr></thead>
                <tbody>
                  {incidents.map((i) => (
                    <tr key={i.id}>
                      <td><SeverityBadge severity={i.severity} /> <span className="mono">{i.rule_id}</span></td>
                      <td>{i.message}</td>
                      <td><StatusBadge status={i.status} /></td>
                      <td><Time at={i.created_at} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  );
}
