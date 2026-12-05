"use client";

import { useState } from "react";
import { api, type RuleInfo } from "@/lib/api";
import { useOperator, usePoll } from "@/lib/usePoll";
import { Badge, Card, Empty, ErrorBox, Loading, OperatorField, PageHeader, SeverityBadge, StatusBadge } from "@/components/ui";

function isTemplate(r: RuleInfo) {
  return (r.kind ?? r.source ?? "").includes("template") || !!r.template;
}

export default function Rules() {
  const [operator, setOperator] = useOperator();
  const { data, error, loading, reload } = usePoll(api.rules, 8000);
  const [err, setErr] = useState<string | null>(null);

  const disable = async (r: RuleInfo) => {
    if (!operator.trim()) return setErr("Enter your name as operator first.");
    const reason = window.prompt(`Disable ${r.id} "${r.name}"?\nThis LOOSENS the checks and is recorded in the audit log. Reason:`);
    if (!reason) return;
    try {
      await api.disableRule(r.id, operator.trim(), reason);
      setErr(null);
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const builtIn = (data ?? []).filter((r) => !isTemplate(r));
  const fromTemplates = (data ?? []).filter(isTemplate);

  const table = (rows: RuleInfo[]) => (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Rule</th><th>What it checks</th><th>Severity</th><th>Status</th><th /></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td style={{ minWidth: 200 }}>
                <span className="mono">{r.id}</span> <strong>{r.name}</strong>
                {r.template && <div className="muted mono" style={{ fontSize: 12 }}>{r.template}{r.merchant_scope ? ` · ${r.merchant_scope}` : ""}</div>}
              </td>
              <td className="muted">{r.description}</td>
              <td>{r.severity && <SeverityBadge severity={r.severity} />}</td>
              <td><StatusBadge status={r.status ?? "active"} /></td>
              <td>
                {(r.status ?? "active") === "active" && (
                  <button className="small" onClick={() => disable(r)} title="Loosening: human only, audited">Disable</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <PageHeader
        title="Rules"
        intro="All checks are plain code: the same input always gets the same answer. No AI judges the agent. Template rules were proposed by automation after repeated mistakes and approved by a person."
        right={<OperatorField value={operator} onChange={setOperator} />}
      />
      <ErrorBox error={error} />
      {err && <div className="error-box">{err}</div>}
      {loading && !data ? (
        <Loading />
      ) : (
        <div className="stack">
          <Card title={<>From fix templates <Badge tone="info">{fromTemplates.length}</Badge></>}>
            {fromTemplates.length ? table(fromTemplates) : <Empty>None yet. They appear after an approved fix.</Empty>}
          </Card>
          <Card title={<>Built in <Badge>{builtIn.length}</Badge></>}>
            {builtIn.length ? table(builtIn) : <Empty>No rules returned.</Empty>}
          </Card>
        </div>
      )}
    </>
  );
}
