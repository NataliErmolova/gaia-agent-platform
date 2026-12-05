"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { usePoll } from "@/lib/usePoll";
import { Badge, Card, Empty, ErrorBox, JsonBlock, Loading, PageHeader, Time } from "@/components/ui";

export default function Audit() {
  const [runId, setRunId] = useState("");
  const { data, error, loading } = usePoll(() => api.audit({ run_id: runId || undefined, limit: 200 }), 5000, [runId]);
  const verify = usePoll(api.verifyAudit, 10000);

  return (
    <>
      <PageHeader
        title="Audit log"
        intro="Everything the agent, the Control Tower, the bank and people did, in order. Each entry is chained to the previous one by a SHA-256 hash, so any edit or deletion breaks the chain."
        right={
          <>
            {verify.data && (verify.data.intact
              ? <Badge tone="good">Chain intact · {verify.data.entries} entries</Badge>
              : <Badge tone="bad">Chain broken at #{verify.data.broken_at}</Badge>)}
            <input value={runId} onChange={(e) => setRunId(e.target.value)} placeholder="filter by run id" aria-label="Run id" />
          </>
        }
      />
      <ErrorBox error={error ?? verify.error} />
      <Card>
        {loading && !data ? (
          <Loading />
        ) : !data?.length ? (
          <Empty>No entries.</Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>#</th><th>When</th><th>Actor</th><th>What</th><th>Run</th><th>Details</th></tr></thead>
              <tbody>
                {data.map((e) => (
                  <tr key={e.seq}>
                    <td className="mono">{e.seq}</td>
                    <td><Time at={e.at} /></td>
                    <td>{e.actor.startsWith("human") ? <Badge tone="warn">{e.actor}</Badge> : <span className="mono">{e.actor}</span>}</td>
                    <td className="mono">{e.kind}</td>
                    <td>{e.run_id ? <Link className="mono" href={`/runs/${e.run_id}`}>{e.run_id}</Link> : <span className="muted">—</span>}</td>
                    <td style={{ maxWidth: 420 }}>
                      <details>
                        <summary>payload · <span className="hash mono">{e.hash.slice(0, 12)}…</span></summary>
                        <JsonBlock value={e.payload} />
                        <div className="hash mono">prev {e.prev_hash.slice(0, 16)}… → {e.hash.slice(0, 16)}…</div>
                      </details>
                    </td>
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
