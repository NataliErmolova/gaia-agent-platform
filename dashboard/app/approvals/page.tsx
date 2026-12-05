"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, capabilityLabel, isUnchecked, orderEvidence, type FixProposal, type Incident } from "@/lib/api";
import { useOperator, usePoll } from "@/lib/usePoll";
import { Badge, Card, ClaimVsReal, Empty, ErrorBox, Loading, OperatorField, PageHeader, StatusBadge, Time } from "@/components/ui";

const TEMPLATE_TEXT: Record<string, string> = {
  claim_requires_cited_status: "Value X must match source Y",
  term_must_be_quoted: "Value must be in an allowed set",
  numbers_only_from_placeholders: "Value X must match source Y",
  precheck_required: "Check before acting",
};

function useDetail(id: string) {
  const [detail, setDetail] = useState<FixProposal | null>(null);
  useEffect(() => {
    let alive = true;
    api.fix(id).then((d) => alive && setDetail(d)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [id]);
  return detail;
}

function ApprovalCard({ fix, operator, onDone }: { fix: FixProposal; operator: string; onDone: () => void }) {
  const detail = useDetail(fix.id);
  const evidence: Incident[] = orderEvidence(detail?.evidence ?? detail?.incidents ?? []);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const pending = fix.status === "pending";
  const unchecked = evidence.filter(isUnchecked).length;
  const falseOnes = evidence.length - unchecked;

  const act = async (approve: boolean) => {
    if (!operator.trim()) {
      setErr("Enter your name as operator first: every decision is recorded under it.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      if (approve) await api.approveFix(fix.id, operator.trim());
      else await api.rejectFix(fix.id, operator.trim(), note);
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title={<>Approval needed · {fix.merchant_id === "*" ? "All merchants" : fix.merchant_id} · {capabilityLabel(fix.capability)}</>}
      actions={<div className="row"><StatusBadge status={fix.status} /><Time at={fix.created_at} /></div>}
    >
      <div className="approval">
        <div>
          <h3>What happened</h3>
          <p style={{ margin: 0 }}>
            {fix.summary ||
              `The same mistake happened ${fix.incident_ids.length}× (${fix.trigger_rule_id}).`}{" "}
            {evidence.length > 0 && unchecked > 0 && falseOnes > 0 && (
              <>The first {falseOnes === 1 ? "time it was" : `${falseOnes} times it was`} plainly wrong; {unchecked === 1 ? "once" : `${unchecked} times`} the agent never checked and happened to be right, by luck. </>
            )}
            {capabilityLabel(fix.capability)} {pending ? "are paused" : "were paused"} for {fix.merchant_id === "*" ? "all merchants" : `${fix.merchant_id} only`}.
          </p>
        </div>

        <div>
          <h3>Agent&apos;s claim vs real data</h3>
          {!detail ? (
            <Loading />
          ) : evidence.length === 0 ? (
            <Empty>No evidence attached.</Empty>
          ) : (
            evidence.map((i, n) => (
              <div key={i.id} className={n > 0 ? "evidence-secondary" : ""} style={{ marginTop: n ? 10 : 0 }}>
                <div className="row muted" style={{ fontSize: 12.5 }}>
                  <span>{n === 0 ? "Main example" : "Repeat"} · {i.rule_id}</span>
                  <Time at={i.created_at} />
                  <Link href={`/runs/${i.run_id}`}>run</Link>
                </div>
                <ClaimVsReal v={i} compact={n > 0} />
              </div>
            ))
          )}
        </div>

        <div>
          <h3>Proposed fix (data + rule, no code)</h3>
          <div className="fix-box">
            <div className="row">
              <strong className="mono">+ {fix.rule.id}</strong>
              <strong>{fix.rule.name}</strong>
              <Badge tone="good">✓ Stricter only</Badge>
            </div>
            <div>
              New check from template <code>{fix.rule.template}</code>
              {TEMPLATE_TEXT[fix.rule.template] && <> (&ldquo;{TEMPLATE_TEXT[fix.rule.template]}&rdquo;)</>}
              {fix.rule.merchant_scope ? ` · only for ${fix.rule.merchant_scope}` : " · all merchants"}
            </div>
            {detail?.template_description && <div className="muted">{detail.template_description}</div>}
            {fix.rule.params && Object.keys(fix.rule.params).length > 0 && (
              <div className="muted mono">{JSON.stringify(fix.rule.params)}</div>
            )}
            <div className="muted">Automation may only propose rules that make checks stricter. Loosening always needs a person.</div>
          </div>
        </div>

        <div>
          <h3>Replay</h3>
          <div className="replay">
            Checked {fix.replay.checked} past action{fix.replay.checked === 1 ? "" : "s"}: would have blocked{" "}
            <span style={{ color: "var(--good)" }}>{fix.replay.would_block_bad} bad</span>,{" "}
            <span style={{ color: fix.replay.would_block_good ? "var(--bad)" : "var(--good)" }}>{fix.replay.would_block_good} good</span>.
          </div>
          {fix.replay.would_block_good > 0 && (
            <div className="notice" style={{ marginTop: 8 }}>This rule would also have blocked {fix.replay.would_block_good} legitimate action(s). Check before approving.</div>
          )}
        </div>

        {err && <div className="error-box">{err}</div>}
        {pending ? (
          <div className="spread">
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional, for rejecting)" style={{ flex: 1, minWidth: 200 }} />
            <div className="row">
              <button onClick={() => act(false)} disabled={busy}>Reject</button>
              <button className="primary" onClick={() => act(true)} disabled={busy}>Approve</button>
            </div>
          </div>
        ) : (
          <div className={fix.status === "approved" ? "ok-box" : "notice"}>
            {fix.status === "approved"
              ? `Approved by ${fix.decided_by ?? "?"}: rule ${fix.rule.id} is live, the mistakes are saved as test cases, and the capability is running again.`
              : `Rejected by ${fix.decided_by ?? "?"}. The capability stays paused until someone resumes it on the Kill switch page.`}
          </div>
        )}
      </div>
    </Card>
  );
}

export default function Approvals() {
  const [operator, setOperator] = useOperator();
  const [show, setShow] = useState<"pending" | "">("pending");
  const { data, error, loading, reload } = usePoll(() => api.fixes(show || undefined), 4000, [show]);

  return (
    <>
      <PageHeader
        title="Approvals"
        intro="When the same mistake repeats, the system pauses only that capability for only that merchant, writes a stricter rule from a template, and tests it on past actions. You decide with one click; you don't investigate."
        right={
          <>
            <select value={show} onChange={(e) => setShow(e.target.value as "pending" | "")} aria-label="Show">
              <option value="pending">Waiting</option>
              <option value="">All</option>
            </select>
            <OperatorField value={operator} onChange={setOperator} />
          </>
        }
      />
      <ErrorBox error={error} />
      {loading && !data ? (
        <Loading />
      ) : !data?.length ? (
        <Card><Empty>{show === "pending" ? "Nothing waiting for approval." : "No fix proposals yet."}</Empty></Card>
      ) : (
        <div className="stack">
          {data.map((f) => <ApprovalCard key={f.id} fix={f} operator={operator} onDone={reload} />)}
        </div>
      )}
    </>
  );
}
