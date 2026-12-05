"use client";

import Link from "next/link";
import { api } from "@/lib/api";
import { usePoll } from "@/lib/usePoll";
import { Card, Empty, ErrorBox, Loading, PageHeader, StatusBadge, Time } from "@/components/ui";

export default function Runs() {
  const runs = usePoll(() => api.runs(100));
  return (
    <>
      <PageHeader title="Runs" intro="One run = one purchase the agent made (or tried to make) for a user, under one signed mandate." />
      <ErrorBox error={runs.error} />
      <Card>
        {runs.loading && !runs.data ? (
          <Loading />
        ) : !runs.data?.length ? (
          <Empty>No runs yet. Start one with <code>uv run gaia-agent demo</code> in the agent folder.</Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Run</th>
                  <th>Stage</th>
                  <th>Chosen offer</th>
                  <th>Method</th>
                  <th>Started</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {runs.data.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/runs/${r.id}`} className="mono">{r.id}</Link>
                      <div className="muted mono" style={{ fontSize: 12 }}>{r.order_id}</div>
                    </td>
                    <td><StatusBadge status={r.stage} /></td>
                    <td className="mono">{r.chosen_offer_id ?? <span className="muted">—</span>}</td>
                    <td>{r.method ?? <span className="muted">—</span>}{r.term_months ? ` · ${r.term_months} mo` : ""}</td>
                    <td><Time at={r.created_at} /></td>
                    <td><Time at={r.updated_at} /></td>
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
