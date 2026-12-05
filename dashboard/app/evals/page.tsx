"use client";

import Link from "next/link";
import { useState } from "react";
import { api, type EvalRunResult } from "@/lib/api";
import { usePoll } from "@/lib/usePoll";
import { Card, Empty, ErrorBox, JsonBlock, Loading, PageHeader, Time } from "@/components/ui";

export default function Evals() {
  const { data, error, loading } = usePoll(api.evalCases, 8000);
  const [result, setResult] = useState<EvalRunResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const runAll = async () => {
    setBusy(true);
    setErr(null);
    try {
      setResult(await api.runEvalCases());
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Eval cases"
        intro="Every mistake a person approved a fix for becomes a regression case: this exact action, in this exact state, must stay blocked. They are re-run before any change to rules, prompts or the model."
        right={<button className="primary" onClick={runAll} disabled={busy}>{busy ? "Running…" : "Run all cases"}</button>}
      />
      <ErrorBox error={error ?? err} />
      {result && (
        <div className={result.still_blocked === result.total ? "ok-box" : "error-box"} style={{ marginBottom: 16 }}>
          {result.still_blocked}/{result.total} cases still blocked.
          {result.failures?.length > 0 && <JsonBlock value={result.failures} />}
        </div>
      )}
      <Card>
        {loading && !data ? (
          <Loading />
        ) : !data?.length ? (
          <Empty>No cases yet. Approving a fix saves its mistakes here.</Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Case</th><th>Rule</th><th>Tool</th><th>Expected</th><th>Note</th><th>Saved</th></tr></thead>
              <tbody>
                {data.map((c) => (
                  <tr key={c.id}>
                    <td className="mono">{c.id}<div className="muted" style={{ fontSize: 12 }}>from <Link href="/incidents">{c.incident_id}</Link></div></td>
                    <td className="mono">{c.rule_id}</td>
                    <td className="mono">{c.tool}</td>
                    <td>{c.expected_decision}</td>
                    <td className="muted">{c.note}</td>
                    <td><Time at={c.created_at} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
