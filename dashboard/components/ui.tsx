"use client";

import type { ReactNode } from "react";
import { capabilityLabel, isUnchecked, type Incident, type Severity, type Violation } from "@/lib/api";

export function PageHeader({ title, intro, right }: { title: string; intro?: ReactNode; right?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {intro && <p className="muted intro">{intro}</p>}
      </div>
      {right && <div className="page-header-right">{right}</div>}
    </header>
  );
}

export function Card({ title, children, actions, className = "" }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: "good" | "bad" | "warn" }) {
  return (
    <div className={`stat ${tone ?? ""}`}>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
      {hint && <div className="stat-hint muted">{hint}</div>}
    </div>
  );
}

const SEV_TONE: Record<string, string> = { critical: "bad", high: "warn", medium: "info", info: "neutral" };

export function SeverityBadge({ severity }: { severity: Severity | string }) {
  return <span className={`badge ${SEV_TONE[severity] ?? "neutral"}`}>{severity}</span>;
}

const STATUS_TONE: Record<string, string> = {
  open: "bad", contained: "warn", awaiting_approval: "warn", self_corrected: "good", fixed: "good", rejected: "neutral",
  pending: "warn", approved: "good", active: "good", proposed: "warn", disabled: "neutral",
  completed: "good", failed: "bad", awaiting_bank: "info", awaiting_user_approval: "warn",
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${STATUS_TONE[status] ?? "neutral"}`}>{status.replaceAll("_", " ")}</span>;
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Capability({ c }: { c: string }) {
  return <span className="cap">{capabilityLabel(c)}</span>;
}

export function Time({ at, short = false }: { at?: string | null; short?: boolean }) {
  if (!at) return <span className="muted">—</span>;
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return <span>{at}</span>;
  return (
    <time dateTime={at} title={at} className="time">
      {short
        ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" })
        : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })}
    </time>
  );
}

export function Loading() {
  return <p className="muted">Loading…</p>;
}

export function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <div className="error-box" role="alert">
      <strong>Couldn&apos;t load data.</strong> {error}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty muted">{children}</p>;
}

/** The agent's claim next to the real data, the core of every incident. */
export function ClaimVsReal({ v, compact = false }: { v: Pick<Violation, "actual" | "expected" | "message"> & Partial<Incident>; compact?: boolean }) {
  const unchecked = isUnchecked({ expected: v.expected });
  return (
    <div className={`claim ${compact ? "compact" : ""}`}>
      <div className="claim-side agent">
        <span className="claim-label">Agent</span>
        <span>{v.actual}</span>
      </div>
      <div className={`claim-side real ${unchecked ? "unchecked" : ""}`}>
        <span className="claim-label">{unchecked ? "What the agent had checked" : "Real data"}</span>
        <span>{v.expected}</span>
      </div>
    </div>
  );
}

export function OperatorField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="operator">
      <span className="muted">Operator</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="your name" aria-label="Operator name" />
    </label>
  );
}

export function JsonBlock({ value }: { value: unknown }) {
  return <pre className="json">{JSON.stringify(value, null, 2)}</pre>;
}
