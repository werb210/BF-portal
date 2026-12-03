// BF_PORTAL_LENDER_DIRECTORY_v1 - pieces shared by the directory page and the application card tab.
import { useState } from "react";
import { BROKER_LABELS, OCC_LABELS, TYPE_LABELS, dirApi, money, productLabel, type DirRow } from "./api";

export const REGIONS: Array<{ code: string; name: string; country: "US" | "CA" }> = [
  ...[["AB", "Alberta"], ["BC", "British Columbia"], ["MB", "Manitoba"], ["NB", "New Brunswick"], ["NL", "Newfoundland and Labrador"], ["NS", "Nova Scotia"],
    ["NT", "Northwest Territories"], ["NU", "Nunavut"], ["ON", "Ontario"], ["PE", "Prince Edward Island"], ["QC", "Quebec"], ["SK", "Saskatchewan"], ["YT", "Yukon"]]
    .map(([code, name]) => ({ code: code!, name: name!, country: "CA" as const })),
  ...[["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"], ["CO", "Colorado"], ["CT", "Connecticut"], ["DE", "Delaware"],
    ["DC", "District of Columbia"], ["FL", "Florida"], ["GA", "Georgia"], ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"], ["IA", "Iowa"],
    ["KS", "Kansas"], ["KY", "Kentucky"], ["LA", "Louisiana"], ["ME", "Maine"], ["MD", "Maryland"], ["MA", "Massachusetts"], ["MI", "Michigan"], ["MN", "Minnesota"],
    ["MS", "Mississippi"], ["MO", "Missouri"], ["MT", "Montana"], ["NE", "Nebraska"], ["NV", "Nevada"], ["NH", "New Hampshire"], ["NJ", "New Jersey"],
    ["NM", "New Mexico"], ["NY", "New York"], ["NC", "North Carolina"], ["ND", "North Dakota"], ["OH", "Ohio"], ["OK", "Oklahoma"], ["OR", "Oregon"],
    ["PA", "Pennsylvania"], ["PR", "Puerto Rico"], ["RI", "Rhode Island"], ["SC", "South Carolina"], ["SD", "South Dakota"], ["TN", "Tennessee"], ["TX", "Texas"],
    ["UT", "Utah"], ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"], ["WV", "West Virginia"], ["WI", "Wisconsin"], ["WY", "Wyoming"]]
    .map(([code, name]) => ({ code: code!, name: name!, country: "US" as const })),
];

export const card: React.CSSProperties = { border: "1px solid var(--ui-border)", borderRadius: 10, padding: 14, background: "var(--ui-surface)", color: "var(--ui-text)" }; // every card uses the theme text colour, not the page's white
export const input: React.CSSProperties = { width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid var(--ui-border)", background: "var(--ui-surface)", color: "var(--ui-text)", fontSize: 14 };
export const label: React.CSSProperties = { display: "block", fontSize: 12, color: "var(--ui-text-muted)", marginBottom: 4 };
export const btn = (primary = false): React.CSSProperties => ({ padding: "7px 12px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
  border: primary ? "1px solid var(--accent, #1E3A8A)" : "1px solid var(--ui-border)", background: primary ? "var(--accent, #1E3A8A)" : "var(--ui-surface)", color: primary ? "#fff" : "var(--ui-text)" });

const reasonColor = { pass: "#15803d", unknown: "var(--ui-text-muted)", fail: "#b91c1c" } as const;
const reasonMark = { pass: "✓", unknown: "?", fail: "✕" } as const;

function amountRange(row: DirRow): string {
  const mins = row.products.map((p) => p.min_amount).filter((x): x is number => x != null);
  const maxs = row.products.map((p) => p.max_amount).filter((x): x is number => x != null);
  const cur = row.products.find((p) => p.currency)?.currency ?? null;
  if (!mins.length && !maxs.length) return "Amounts not known";
  if (mins.length && maxs.length) return `${money(Math.min(...mins), cur)} – ${money(Math.max(...maxs), cur)}`;
  return maxs.length ? `Up to ${money(Math.max(...maxs), cur)}` : `${money(Math.min(...mins), cur)}+`;
}

/** One lender in a result list: why it fits, what it does, who to contact, and what staff can do. */
export function LenderResult({ row, isNew, onOutcome }: { row: DirRow; isNew?: boolean; onOutcome?: (row: DirRow, outcome: string) => void }) {
  const [open, setOpen] = useState(false);
  const [bfId, setBfId] = useState<string | null>(row.bf_portal_lender_id);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const products = [...new Set(row.products.map((p) => p.product))];
  const email = row.broker_submission_contact && /@/.test(row.broker_submission_contact) ? row.broker_submission_contact : row.contact.email;
  const add = async () => {
    setBusy(true); setMsg(null);
    try { const r = await dirApi.addToBf(row.lender_id); setBfId(r.lender_id); setMsg(r.existed ? "Already in your lenders." : "Added to your lenders."); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Could not add."); }
    finally { setBusy(false); }
  };
  const copyLink = async () => {
    try { const d = await dirApi.lender(row.lender_id); await navigator.clipboard.writeText(d.update_url); setMsg("Update link copied. Send it to the lender."); }
    catch { setMsg("Could not copy the link."); }
  };
  return (
    <div data-testid={`dir-row-${row.lender_id}`} style={{ ...card, marginBottom: 8 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
        <span title="Match score" style={{ fontWeight: 700, minWidth: 34, color: row.score >= 60 ? "#15803d" : "var(--ui-text)" }}>{row.score}</span>
        <button type="button" onClick={() => setOpen(!open)} style={{ background: "none", border: 0, padding: 0, fontWeight: 600, fontSize: 15, color: "var(--ui-text)", cursor: "pointer", textAlign: "left" }}>{row.company}</button>
        {isNew ? <span style={{ fontSize: 11, fontWeight: 700, color: "#fff", background: "#2563eb", borderRadius: 999, padding: "1px 8px" }}>New</span> : null}
        <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>{[TYPE_LABELS[row.type ?? ""] ?? row.type, row.hq_state, row.country].filter(Boolean).join(" · ")}</span>
        {row.occ_1194_eligible ? <span style={{ fontSize: 11, border: "1px solid var(--ui-border)", borderRadius: 999, padding: "1px 8px", marginLeft: "auto" }}>{OCC_LABELS[row.occ_1194_eligible] ?? row.occ_1194_eligible}</span> : null}
        <span style={{ fontSize: 12, marginLeft: row.occ_1194_eligible ? 8 : "auto" }}>{BROKER_LABELS[row.accepts_broker_deals ?? "unknown"] ?? row.accepts_broker_deals}</span>
      </div>
      <div style={{ fontSize: 13, marginTop: 4 }}>{products.map(productLabel).join(", ") || "Products not known"} · {amountRange(row)}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px", marginTop: 6 }}>
        {row.reasons.map((r) => <span key={r.label} style={{ fontSize: 12, color: reasonColor[r.status] }}>{reasonMark[r.status]} {r.label}</span>)}
      </div>
      {open ? (
        <div style={{ marginTop: 10, fontSize: 13, display: "grid", gap: 4 }}>
          {row.website ? <div>Website: <a href={/^https?:/i.test(row.website) ? row.website : `https://${row.website}`} target="_blank" rel="noreferrer">{row.website}</a></div> : null}
          {row.contact.name || row.contact.email || row.contact.phone ? <div>Contact: {[row.contact.name, row.contact.title, row.contact.email, row.contact.phone].filter(Boolean).join(" · ")}</div> : null}
          {row.broker_submission ? <div>Broker files: {row.broker_submission}{row.broker_submission_contact ? ` – ${row.broker_submission_contact}` : ""}</div> : null}
          {row.lends_in.length ? <div>Lends in: {row.lends_in.join(", ").replace(/NATIONAL_US/g, "all of the US").replace(/NATIONAL_CA/g, "all of Canada").replace(/NATIONAL_BOTH/g, "US and Canada")}</div> : null}
          {row.products.map((p) => (
            <div key={p.product} style={{ color: "var(--ui-text-muted)" }}>
              {productLabel(p.product)}: {[p.min_amount != null || p.max_amount != null ? `${money(p.min_amount, p.currency) || "?"} – ${money(p.max_amount, p.currency) || "?"}` : null,
                p.min_credit_score ? `credit ${p.min_credit_score}+` : null, p.min_time_in_business_months != null ? `${p.min_time_in_business_months}+ months in business` : null,
                p.min_annual_revenue ? `revenue ${money(p.min_annual_revenue, p.currency)}+` : null, p.rate_from != null ? `rate from ${p.rate_from}%` : null,
                p.time_to_fund_days ? `funds in ~${p.time_to_fund_days} days` : null].filter(Boolean).join(" · ") || "no limits on file"}
            </div>
          ))}
        </div>
      ) : null}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
        {email ? <a style={{ ...btn(), textDecoration: "none" }} href={`mailto:${email}`}>Email lender</a> : null}
        {bfId ? <span style={{ fontSize: 12, color: "#15803d", alignSelf: "center" }}>In your lenders</span>
          : <button type="button" style={btn()} disabled={busy} onClick={add}>Add to my lenders</button>}
        <button type="button" style={btn()} onClick={copyLink}>Copy update link</button>
        {onOutcome ? (
          <select aria-label="Record what happened" defaultValue="" style={{ ...input, width: "auto" }} onChange={(e) => { if (e.target.value) onOutcome(row, e.target.value); e.target.value = ""; }}>
            <option value="">Record outcome…</option>
            <option value="submitted">Sent the file</option>
            <option value="declined">Declined</option>
            <option value="approved">Approved</option>
            <option value="funded">Funded</option>
            <option value="no_response">No response</option>
          </select>
        ) : null}
        {msg ? <span style={{ fontSize: 12, color: "var(--ui-text-muted)", alignSelf: "center" }}>{msg}</span> : null}
      </div>
    </div>
  );
}
