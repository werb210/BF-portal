// BF_PORTAL_v849_KS_SILO - Keystone dashboard: GET /api/ops/dashboard (+ GET /api/ops/watchlist).
// BF_PORTAL_SILO_DASHBOARDS_v1 - a movable board (see SiloBoard): each block is a card that can be moved, resized,
// removed and added back. The figures still come from KS-Ops; only the layout (and the Keystone email flows card,
// which is a BF-Server CRM flow) come from BF-Server.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/api";
import SiloBoard, { cardLink, FlowsTable, MUTED, Num, numGrid, type BoardSection, type FlowRow } from "@/pages/dashboard/SiloBoard";
import TeamMessagesCard from "@/pages/dashboard/TeamMessagesCard";
import { ksApi, type KsMrrReport, type KsMrrRow } from "./ksApi";
import { Badge, Button, confirmAction, date, ErrorBox, Loading, money } from "./ksUi";
import { isInternalCode } from "@/utils/labels";

function useKsFlows() {
  const [flows, setFlows] = useState<FlowRow[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    api<{ flows?: FlowRow[] }>("/api/crm/flows", { headers: { "X-Silo": "KS" } } as any)
      .then((r) => setFlows(Array.isArray(r?.flows) ? r.flows : []))
      .catch(() => setError(true));
  }, []);
  return { flows, error };
}

export default function KsDashboard() {
  const dash = useQuery({ queryKey: ["ks", "dashboard"], queryFn: ksApi.dashboard });
  const watch = useQuery({ queryKey: ["ks", "watchlist"], queryFn: ksApi.watchlist });
  const backfill = useMutation({ mutationFn: ksApi.pgiBackfill });
  const mrr = useQuery({ queryKey: ["ks", "mrr"], queryFn: ksApi.mrrReport }); // BF_PORTAL_KS_BILLING_TOOLS_v1
  const flows = useKsFlows();

  if (dash.isLoading) return <Loading what="the Keystone dashboard" />;
  if (dash.error || !dash.data) return <ErrorBox error={dash.error ?? new Error("No dashboard data.")} />;
  const d = dash.data;
  const cur = d.currency || "CAD";
  const statuses = Object.entries(d.by_status ?? {}).sort((a, b) => b[1] - a[1]);

  const sections: BoardSection[] = [
    {
      key: "ks_dash_kpis", title: "Key numbers", size: "full", description: "MRR, licensees, seats, past due, open tickets and requests.",
      render: () => (
        <div style={numGrid}>
          <Num label="MRR" value={money(d.mrr, cur)} hint="Active and past-due licensees" />
          <Num label="Licensees" value={d.licensees} hint={`${d.trials_active} on trial`} />
          <Num label="Seats" value={d.seats} hint="Trial, active and past due" />
          <Num label="Past due" value={d.past_due} tone={d.past_due > 0 ? "warn" : undefined} hint={`${d.overdue_invoices} overdue invoices, ${money(d.overdue_amount, cur)}`} />
          <Num label="Open tickets" value={<Link to="/silo/ks/crm/support" style={cardLink}>{d.open_tickets}</Link>} hint="Open or waiting" />
          <Num label="Open requests" value={<Link to="/silo/ks/requests" style={cardLink}>{d.open_requests}</Link>} hint="Upgrade and storage" />
        </div>
      ),
    },
    {
      // BF_PORTAL_KS_BILLING_TOOLS_v1 (Todd 2026-12-01, HubSpot parity) - the MRR report from KS-Ops.
      key: "ks_dash_mrr", title: "MRR report", size: "full", description: "MRR by plan, new and lost this month, paused and past-due billing, and the trend.",
      render: () => mrr.error ? <ErrorBox error={mrr.error} /> : !mrr.data ? <Loading what="the MRR report" /> : <MrrReport r={mrr.data} />,
    },
    {
      key: "ks_dash_status", title: "Licensees by status", size: "half", description: "How many licensees are in each status.",
      render: () => statuses.length ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          {statuses.map(([status, n]) => (
            <Link key={status} to={`/silo/ks/crm/licensees?status=${status}`} style={{ textDecoration: "none", display: "inline-flex", gap: 6, alignItems: "center", color: "inherit" }}>
              <Badge value={status} /> <strong>{n}</strong>
            </Link>
          ))}
        </div>
      ) : <p style={{ margin: 0, color: MUTED }}>No licensees yet.</p>,
    },
    {
      key: "ks_dash_watchlist", title: "Shared fraud watchlist", size: "half", description: "Licensees sharing, files and entries.",
      render: () => watch.error ? <ErrorBox error={watch.error} /> : watch.data ? (
        <p style={{ margin: 0 }}>{watch.data.opted_in_licensees} licensees sharing, {watch.data.files} files, {watch.data.entries} entries.</p>
      ) : <Loading what="watchlist totals" />,
    },
    {
      key: "ks_dash_flows", title: "Email flows", size: "full", description: "People in each Keystone email flow, emailed, opened and clicked.",
      render: () => <FlowsTable flows={flows.flows} error={flows.error} />,
    },
    {
      key: "ks_dash_purges", title: `Data purges (${d.data_purges_due} due)`, size: "full", description: "Cancelled licensees and when their data is purged.",
      render: () => d.data_purges?.length ? (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead><tr>{["Licensee", "Cancelled", "Purge on", ""].map((h) => <th key={h} style={{ textAlign: "left", padding: "4px 6px", color: MUTED }}>{h}</th>)}</tr></thead>
          <tbody>
            {d.data_purges.map((p) => (
              <tr key={p.id} style={{ borderTop: "1px solid #E4EAF2" }}>
                <td style={{ padding: 6 }}><Link to={`/silo/ks/crm/licensees/${p.id}`} style={cardLink}>{p.company_name}</Link>{p.company_code && !isInternalCode(p.company_code) ? ` (${p.company_code})` : ""}</td>
                <td style={{ padding: 6 }}>{date(p.cancelled_at)}</td>
                <td style={{ padding: 6 }}>{p.data_purge_on}</td>
                <td style={{ padding: 6 }}>{p.due ? <><Badge value="past_due" /> Due</> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p style={{ margin: 0, color: MUTED }}>No data purges scheduled.</p>,
    },
    {
      key: "ks_dash_pgi", title: "PGI referral sources", size: "half", description: "Every live licensee linked to Boreal Risk Management.",
      render: () => (
        <div>
          <p style={{ margin: "0 0 8px", color: MUTED, fontSize: 13 }}>Every live licensee is a PGI referral source at Boreal Risk Management; the link is refreshed automatically every 5 minutes.</p>
          <Button disabled={backfill.isPending} onClick={() => { void confirmAction("Link every live licensee to Boreal Risk Management again (fresh PGI referral credentials) on the next pass?").then((ok) => { if (ok) backfill.mutate(); }); }}>Relink all live licensees</Button>
          {backfill.error ? <ErrorBox error={backfill.error} /> : null}
          {backfill.data ? <p style={{ margin: "8px 0 0" }}>{backfill.data.queued} licensees queued for relinking.</p> : null}
        </div>
      ),
    },
    { key: "dash_team", title: "New team messages", size: "full", description: "Team conversations with unread messages.", standard: false, render: () => <TeamMessagesCard /> },
  ];

  const actions = (
    <>
      <Link to="/silo/ks/crm/licensees" style={{ fontWeight: 600, textDecoration: "underline", color: "inherit" }}>Licensees</Link>
      <Link to="/silo/ks/crm/support" style={{ fontWeight: 600, textDecoration: "underline", color: "inherit" }}>Support</Link>
      <Link to="/silo/ks/requests" style={{ fontWeight: 600, textDecoration: "underline", color: "inherit" }}>Requests</Link>
    </>
  );
  return <SiloBoard silo="KS" title="Keystone operations" sections={sections} actions={actions} />;
}

// BF_PORTAL_KS_BILLING_TOOLS_v1 - the MRR report card.
function MrrList({ title, rows, cur, extra }: { title: string; rows: Array<KsMrrRow & { since?: string | null; resume_on?: string | null }>; cur: string; extra?: (r: KsMrrRow & { since?: string | null; resume_on?: string | null }) => string }) {
  return (
    <div>
      <strong style={{ fontSize: 13 }}>{title} ({rows.length})</strong>
      {rows.length ? (
        <ul style={{ margin: "4px 0 0", paddingLeft: 18, fontSize: 13 }}>
          {rows.map((r) => <li key={r.id}><Link to={`/silo/ks/crm/licensees/${r.id}`} style={cardLink}>{r.company_name}</Link> · {money(r.mrr, cur)}{extra ? extra(r) : ""}</li>)}
        </ul>
      ) : <p style={{ margin: "4px 0 0", color: MUTED, fontSize: 13 }}>None.</p>}
    </div>
  );
}

function MrrTrend({ points, cur }: { points: KsMrrReport["trend"]; cur: string }) {
  if (points.length < 2) return <p style={{ margin: 0, color: MUTED, fontSize: 13 }}>The trend fills in as daily snapshots are taken.</p>;
  const w = 600; const h = 80; const max = Math.max(1, ...points.map((p) => p.mrr));
  const xy = points.map((p, i) => `${(i / (points.length - 1)) * w},${h - (p.mrr / max) * (h - 6) - 3}`).join(" ");
  const last = points[points.length - 1]!;
  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label={`MRR from ${points[0]!.day} to ${last.day}, now ${money(last.mrr, cur)}`}>
        <polyline points={xy} fill="none" stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption style={{ color: MUTED, fontSize: 12 }}>{points[0]!.day} to {last.day}</figcaption>
    </figure>
  );
}

export function MrrReport({ r }: { r: KsMrrReport }) {
  const cur = r.currency || "CAD";
  return (
    <div style={{ display: "grid", gap: 12 }} data-testid="ks-mrr-report">
      <div style={numGrid}>
        <Num label="MRR" value={money(r.mrr, cur)} hint={`${r.paying} paying`} />
        <Num label="ARR" value={money(r.arr, cur)} hint="MRR × 12" />
        {r.by_plan.map((p) => <Num key={p.plan} label={p.plan.charAt(0).toUpperCase() + p.plan.slice(1)} value={money(p.mrr, cur)} hint={`${p.licensees} licensee${p.licensees === 1 ? "" : "s"}`} />)}
      </div>
      <MrrTrend points={r.trend} cur={cur} />
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
        <MrrList title="New this month" rows={r.new_this_month} cur={cur} />
        <MrrList title="Lost this month" rows={r.lost_this_month} cur={cur} />
        <MrrList title="Billing paused" rows={r.paused} cur={cur} extra={(x) => (x.resume_on ? `, resumes ${x.resume_on}` : "")} />
        <MrrList title="Past due" rows={r.past_due} cur={cur} extra={(x) => (x.since ? `, since ${date(x.since)}` : "")} />
      </div>
    </div>
  );
}
