// BF_PORTAL_BI_MARKETING_REPORTS_v1 (Todd 2026-12-23: "We have no marketing reports" in the BI silo).
// Four Reports cards read from one BI-Server call (/api/v1/bi/reports/marketing): LinkedIn outreach, email campaigns,
// the outreach funnel and lender engagement.
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { api } from "@/api";

export const BI_MARKETING_KEYS = ["bi_mkt_linkedin", "bi_mkt_email", "bi_mkt_funnel", "bi_mkt_lenders"] as const;
export type BIMarketingKey = (typeof BI_MARKETING_KEYS)[number];
export const isBIMarketingKey = (k: string): k is BIMarketingKey => (BI_MARKETING_KEYS as readonly string[]).includes(k);

const th: CSSProperties = { textAlign: "left", padding: "4px 8px", color: "var(--ui-text-muted)", fontWeight: 600, fontSize: 12, whiteSpace: "nowrap" };
const thNum: CSSProperties = { ...th, textAlign: "right" };
const td: CSSProperties = { padding: "4px 8px", borderTop: "1px solid var(--ui-border)", color: "var(--ui-text)", fontSize: 13 };
const tdNum: CSSProperties = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" };
const muted: CSSProperties = { color: "var(--ui-text-muted)", fontSize: 13 };
const h4: CSSProperties = { margin: "14px 0 6px", fontSize: 13, color: "var(--ui-text)" };
const n = (v: unknown) => Number(v ?? 0).toLocaleString("en-CA");
const pct = (v: unknown) => `${Number(v ?? 0).toLocaleString("en-CA", { maximumFractionDigits: 1 })}%`;
const day = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString("en-CA", { month: "short", day: "numeric" }) : "-");

// The four cards on one board share one request per window.
const cache = new Map<number, Promise<any>>();
export function loadBIMarketing(days: number): Promise<any> {
  const hit = cache.get(days);
  if (hit) return hit;
  const p = api<any>(`/api/v1/bi/reports/marketing?days=${days}`).then((r) => r?.data ?? r);
  p.catch(() => cache.delete(days));
  cache.set(days, p);
  setTimeout(() => cache.delete(days), 60_000);
  return p;
}

function Table({ headers, numeric = [], rows }: { headers: string[]; numeric?: number[]; rows: ReactNode[][] }) {
  if (!rows.length) return <p style={muted}>Nothing in this period.</p>;
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>{headers.map((h, i) => <th key={h} style={numeric.includes(i) ? thNum : th}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={numeric.includes(j) ? tdNum : td}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Tiles({ items }: { items: Array<[string, string]> }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: 8 }}>
      {items.map(([label, value]) => (
        <div key={label} style={{ border: "1px solid var(--ui-border)", borderRadius: 8, padding: "8px 10px" }}>
          <div style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>{label}</div>
          <div style={{ fontSize: 20, fontWeight: 600, color: "var(--ui-text)", fontVariantNumeric: "tabular-nums" }}>{value}</div>
        </div>
      ))}
    </div>
  );
}

function LinkedIn({ d }: { d: any }) {
  const t = d.linkedin?.totals ?? {};
  const cols = [1, 2, 3, 4, 5];
  const row = (r: any, label: string) => [label, n(r.invites), n(r.accepted), pct(r.acceptance_rate), n(r.messages), n(r.replies)];
  return (
    <div data-testid="bi-mkt-linkedin">
      <Tiles items={[["Invites sent", n(t.invites)], ["Accepted", n(t.accepted)], ["Acceptance", pct(t.acceptance_rate)], ["Messages", n(t.messages)], ["Replies", n(t.replies)]]} />
      <h4 style={h4}>By person</h4>
      <Table headers={["Person", "Invites", "Accepted", "Rate", "Messages", "Replies"]} numeric={cols} rows={(d.linkedin?.byPerson ?? []).map((r: any) => row(r, r.name))} />
      <h4 style={h4}>By sequence</h4>
      <Table headers={["Sequence", "Invites", "Accepted", "Rate", "Messages", "Replies"]} numeric={cols} rows={(d.linkedin?.bySequence ?? []).map((r: any) => row(r, r.name))} />
    </div>
  );
}

function Email({ d }: { d: any }) {
  const t = d.email?.totals ?? {};
  return (
    <div data-testid="bi-mkt-email">
      <Tiles items={[["Campaigns", n(t.campaigns)], ["Sent", n(t.sent)], ["Open rate", pct(t.open_rate)], ["Click rate", pct(t.click_rate)], ["Bounced", n(t.bounced)], ["Unsubscribed", n(t.unsubscribed)]]} />
      <h4 style={h4}>Campaigns</h4>
      <Table headers={["Sent", "Subject", "Recipients", "Opened", "Clicked", "Bounced", "Unsubscribed"]} numeric={[2, 3, 4, 5, 6]}
        rows={(d.email?.campaigns ?? []).map((c: any) => [day(c.sent_at), c.subject, n(c.sent), `${n(c.opened)} (${pct(c.open_rate)})`, `${n(c.clicked)} (${pct(c.click_rate)})`, n(c.bounced), n(c.unsubscribed)])} />
    </div>
  );
}

function Funnel({ d }: { d: any }) {
  const t = d.funnel?.total ?? {};
  const steps: Array<[string, number]> = [
    ["Emailed", Number(t.sent ?? 0)], ["Opened", Number(t.opened ?? 0)], ["Clicked", Number(t.clicked ?? 0)], ["Replied", Number(t.replied ?? 0)],
    ["We answered", Number(t.responded ?? 0)], ["Initial call", Number(t.initial_call ?? 0)], ["Demo", Number(t.demo ?? 0)], ["Signed up", Number(t.signed_up ?? 0)],
  ];
  const top = Math.max(1, steps[0]?.[1] ?? 0);
  const leaks = d.funnel?.leaks ?? {};
  const hours = leaks.avg_reply_hours == null ? null : Number(leaks.avg_reply_hours);
  return (
    <div data-testid="bi-mkt-funnel">
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {steps.map(([label, v], i) => {
          const prev = i ? (steps[i - 1]?.[1] ?? 0) : 0;
          return (
            <div key={label} style={{ display: "grid", gridTemplateColumns: "110px 1fr 120px", gap: 8, alignItems: "center", fontSize: 13 }}>
              <span style={{ color: "var(--ui-text)" }}>{label}</span>
              <div style={{ background: "var(--ui-border)", borderRadius: 4, height: 14 }} aria-hidden="true">
                <div style={{ width: `${Math.max(v ? 1 : 0, Math.round((100 * v) / top))}%`, height: "100%", background: "var(--ui-accent-blue, #2563eb)", borderRadius: 4 }} />
              </div>
              <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums", color: "var(--ui-text)" }}>
                {n(v)}{i > 0 && prev > 0 ? <span style={{ color: "var(--ui-text-muted)" }}> ({pct(Math.round((1000 * v) / prev) / 10)})</span> : null}
              </span>
            </div>
          );
        })}
      </div>
      <p style={{ ...muted, margin: "10px 0 0" }}>
        PGI register entries in this period: <strong style={{ color: "var(--ui-text)" }}>{n(d.funnel?.registered)}</strong>.
        {" "}Replies waiting for an answer: <strong style={{ color: "var(--ui-text)" }}>{n(leaks.unanswered)}</strong>.
        {hours != null ? <> Usual answer time: <strong style={{ color: "var(--ui-text)" }}>{hours >= 48 ? `${Math.round(hours / 24)} days` : `${hours} hours`}</strong>.</> : null}
      </p>
      {(d.funnel?.byFlow ?? []).length ? <>
        <h4 style={h4}>By email flow</h4>
        <Table headers={["Flow", "Emailed", "Opened", "Replied", "Calls", "Signed up"]} numeric={[1, 2, 3, 4, 5]}
          rows={(d.funnel.byFlow as any[]).map((f) => [f.name, n(f.sent), n(f.opened), n(f.replied), n(f.initial_call), n(f.signed_up)])} />
      </> : null}
    </div>
  );
}

function Lenders({ d }: { d: any }) {
  return (
    <div data-testid="bi-mkt-lenders">
      <p style={{ ...muted, margin: "0 0 6px" }}>Lenders whose people opened, clicked or replied most, best first.</p>
      <Table headers={["Lender", "People", "Opened", "Clicked", "Replied", "Meetings", "Signed up", "Last activity"]} numeric={[1, 2, 3, 4, 5, 6]}
        rows={(d.lenders ?? []).map((l: any) => [l.company, n(l.contacts), n(l.opened), n(l.clicked), n(l.replied), n(l.meetings), n(l.signed_up), day(l.last_activity)])} />
    </div>
  );
}

export default function BIMarketingCard({ report, days }: { report: BIMarketingKey; days?: number }) {
  const win = days && days > 0 ? days : 30;
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let off = false;
    setD(null); setErr(false);
    loadBIMarketing(win).then((r) => { if (!off) setD(r); }).catch(() => { if (!off) setErr(true); });
    return () => { off = true; };
  }, [win]);
  if (err) return <p style={muted}>Could not load this report from Boreal Risk Management.</p>;
  if (!d) return <p style={muted}>Loading...</p>;
  return (
    <div>
      <p style={{ margin: "0 0 8px", fontSize: 12, color: "var(--ui-text-muted)" }}>Last {d.days ?? win} days.</p>
      {report === "bi_mkt_linkedin" ? <LinkedIn d={d} /> : report === "bi_mkt_email" ? <Email d={d} /> : report === "bi_mkt_funnel" ? <Funnel d={d} /> : <Lenders d={d} />}
    </div>
  );
}
