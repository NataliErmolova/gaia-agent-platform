"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { usePoll } from "@/lib/usePoll";
import { Capability, Card, ClaimVsReal, Empty, ErrorBox, Loading, PageHeader, SeverityBadge, StatusBadge, Time } from "@/components/ui";

const STATUSES = ["", "open", "contained", "awaiting_approval", "self_corrected", "fixed", "rejected"];

export default function Incidents() {
  const [status, setStatus] = useState("");
  const [merchant, setMerchant] = useState("");
  const { data, error, loading } = usePoll(() => api.incidents({ status: status || undefined, merchant: merchant || undefined, limit: 200 }), 4000, [status, merchant]);

  return (
    <>
      <PageHeader
        title="Incidents"
        intro="Every mistake the Control Tower blocked. Most correct themselves in seconds (the agent gets the real data and retries). Repeats pause that capability for that merchant and propose a fix."
        right={
          <div className="row">
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
              {STATUSES.map((s) => <option key={s} value={s}>{s ? s.replaceAll("_", " ") : "All statuses"}</option>)}
            </select>
            <input value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="merchant id" aria-label="Merchant" />
          </div>
        }
      />
      <ErrorBox error={error} />
      {loading && !data ? (
        <Loading />
      ) : !data?.length ? (
        <Card><Empty>No incidents match.</Empty></Card>
      ) : (
        <div className="stack">
          {data.map((i) => (
            <Card key={i.id}>
              <div className="spread">
                <div className="row">
                  <SeverityBadge severity={i.severity} />
                  <strong>{i.rule_id} · {i.rule_name}</strong>
                  <span className="muted">{i.merchant_id} · <Capability c={i.capability} /></span>
                </div>
                <div className="row">
                  <StatusBadge status={i.status} />
                  <Time at={i.created_at} />
                </div>
              </div>
              <p style={{ margin: "8px 0 0" }}>{i.message}</p>
              <ClaimVsReal v={i} />
              <div className="row muted" style={{ marginTop: 10, fontSize: 12.5 }}>
                <Link href={`/runs/${i.run_id}`}>Open run {i.run_id}</Link>
                {i.fix_id && <Link href="/approvals">Fix {i.fix_id}</Link>}
                {i.resolution && <span>· {i.resolution}</span>}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
