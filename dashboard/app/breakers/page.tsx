"use client";

import { useState } from "react";
import { api, CAPABILITIES, capabilityLabel } from "@/lib/api";
import { useOperator, usePoll } from "@/lib/usePoll";
import { Badge, Card, Empty, ErrorBox, Loading, OperatorField, PageHeader, Time } from "@/components/ui";

export default function Breakers() {
  const [operator, setOperator] = useOperator();
  const { data, error, loading, reload } = usePoll(api.breakers);
  const catalog = usePoll(() => fetchMerchants(), 60000);
  const [merchant, setMerchant] = useState("*");
  const [capability, setCapability] = useState("*");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>) => {
    if (!operator.trim()) {
      setErr("Enter your name as operator first: every switch is recorded under it.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await fn();
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const paused = (data ?? []).filter((b) => b.paused);
  const history = (data ?? []).filter((b) => !b.paused);

  return (
    <>
      <PageHeader
        title="Kill switch"
        intro="Pause one capability for one merchant, or everything at once. Pausing makes the system stricter, so anyone may do it, and automation does it by itself when a mistake repeats. Resuming loosens it, so only a person can, and it is audited."
        right={<OperatorField value={operator} onChange={setOperator} />}
      />
      <ErrorBox error={error} />
      {err && <div className="error-box">{err}</div>}

      <Card title="Pause">
        <div className="row">
          <select value={merchant} onChange={(e) => setMerchant(e.target.value)} aria-label="Merchant">
            <option value="*">All merchants</option>
            {(catalog.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <select value={capability} onChange={(e) => setCapability(e.target.value)} aria-label="Capability">
            {Object.entries(CAPABILITIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" style={{ flex: 1, minWidth: 200 }} />
          <button className="danger" disabled={busy} onClick={() => run(() => api.pause(merchant, capability, operator.trim(), reason || "manual pause"))}>
            Pause
          </button>
        </div>
        {merchant === "*" && capability === "*" && <p className="muted" style={{ marginBottom: 0 }}>This stops every agent action everywhere.</p>}
      </Card>

      <div style={{ height: 16 }} />
      <Card title={`Paused now (${paused.length})`}>
        {loading && !data ? (
          <Loading />
        ) : !paused.length ? (
          <Empty>Nothing is paused.</Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Merchant</th><th>Capability</th><th>Why</th><th>By</th><th>Since</th><th /></tr></thead>
              <tbody>
                {paused.map((b) => (
                  <tr key={`${b.merchant_id}|${b.capability}`}>
                    <td>{b.merchant_id === "*" ? "All merchants" : b.merchant_id}</td>
                    <td>{capabilityLabel(b.capability)}</td>
                    <td>{b.reason}{b.rule_id && <span className="muted"> ({b.rule_id})</span>}</td>
                    <td>{b.changed_by.startsWith("automation") ? <Badge tone="info">automation</Badge> : b.changed_by}</td>
                    <td><Time at={b.changed_at} /></td>
                    <td>
                      <button className="small" disabled={busy} title="Loosening: recorded as a human decision"
                        onClick={() => run(() => api.resume(b.merchant_id, b.capability, operator.trim()))}>
                        Resume (human)
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {history.length > 0 && (
        <>
          <div style={{ height: 16 }} />
          <Card title="Running again">
            <div className="table-wrap">
              <table>
                <thead><tr><th>Merchant</th><th>Capability</th><th>Last change</th><th>By</th><th>When</th></tr></thead>
                <tbody>
                  {history.map((b) => (
                    <tr key={`${b.merchant_id}|${b.capability}`}>
                      <td>{b.merchant_id === "*" ? "All merchants" : b.merchant_id}</td>
                      <td>{capabilityLabel(b.capability)}</td>
                      <td>{b.reason}</td>
                      <td>{b.changed_by}</td>
                      <td><Time at={b.changed_at} /></td>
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

async function fetchMerchants(): Promise<{ id: string; name: string }[]> {
  const { API_URL } = await import("@/lib/api");
  const r = await fetch(`${API_URL}/api/catalog`, { cache: "no-store" });
  if (!r.ok) return [];
  const j = await r.json();
  return (j.merchants ?? []).map((m: { id: string; name: string }) => ({ id: m.id, name: m.name }));
}
