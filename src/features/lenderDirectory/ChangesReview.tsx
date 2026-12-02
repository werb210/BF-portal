// BF_PORTAL_LENDER_DIRECTORY_v1 - proposed changes: what research, a new workbook version or a lender itself wants to
// change, field by field (was -> new). Nothing reaches the directory until an Admin accepts it.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { dirApi, productLabel, type Change } from "./api";
import { btn, card } from "./shared";

const KIND: Record<Change["kind"], string> = { new_lender: "New lender", update_lender: "Lender details", new_product: "New product", update_product: "Product limits" };
const SOURCE: Record<string, string> = { research: "Research", import: "Workbook", lender: "From the lender", staff: "Staff" };
const show = (v: unknown) => v === null || v === undefined || v === "" ? "—" : Array.isArray(v) ? v.join(", ") : typeof v === "number" ? v.toLocaleString("en-US") : String(v);
const field = (k: string) => k.replace(/_/g, " ").replace(/\bmusd\b/, "($M)");

export default function ChangesReview({ isAdmin, onChanged }: { isAdmin: boolean; onChanged: () => void }) {
  const q = useQuery({ queryKey: ["lender-directory-changes"], queryFn: () => dirApi.changes("pending") });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const rows = q.data?.rows ?? [];
  const sets = useMemo(() => {
    const m = new Map<string, Change[]>();
    for (const r of rows) m.set(r.set_id, [...(m.get(r.set_id) ?? []), r]);
    return [...m.values()];
  }, [rows]);
  const toggle = (ids: string[], on: boolean) => setPicked((p) => { const n = new Set(p); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });
  const act = async (kind: "apply" | "reject", ids: string[]) => {
    if (!ids.length) return;
    setBusy(true); setMsg(null);
    try {
      if (kind === "apply") { const r = await dirApi.apply(ids); setMsg(`Accepted ${r.applied}${r.failed ? `, ${r.failed} could not be written` : ""}.`); }
      else { const r = await dirApi.reject(ids); setMsg(`Rejected ${r.rejected}.`); }
      setPicked(new Set()); await q.refetch(); onChanged();
    } catch (e) { setMsg(e instanceof Error ? e.message : "That didn't work."); }
    finally { setBusy(false); }
  };
  if (q.isLoading) return <div>Loading…</div>;
  if (!rows.length) return <div style={card}>Nothing waiting. Research batches, new workbook versions and lenders' own updates appear here for review.</div>;
  return (
    <div data-testid="dir-changes">
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <strong>{rows.length} change{rows.length === 1 ? "" : "s"} waiting</strong>
        {isAdmin ? <>
          <button type="button" style={btn(true)} disabled={busy || !picked.size} onClick={() => act("apply", [...picked])}>Accept selected ({picked.size})</button>
          <button type="button" style={btn()} disabled={busy || !picked.size} onClick={() => act("reject", [...picked])}>Reject selected</button>
        </> : <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>An Admin accepts or rejects changes.</span>}
        {msg ? <span style={{ fontSize: 13 }}>{msg}</span> : null}
      </div>
      {sets.map((set) => {
        const head = set[0]!;
        const ids = set.map((c) => c.id);
        return (
          <div key={head.set_id} style={{ ...card, marginBottom: 12 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              {isAdmin ? <input type="checkbox" aria-label="Select the whole batch" checked={ids.every((id) => picked.has(id))} onChange={(e) => toggle(ids, e.target.checked)} /> : null}
              <strong>{head.title ?? "Changes"}</strong>
              <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>{SOURCE[head.source] ?? head.source} · {new Date(head.created_at).toLocaleString()}{head.submitted_email ? ` · ${head.submitted_name} <${head.submitted_email}>` : ""} · {set.length} change{set.length === 1 ? "" : "s"}</span>
              {isAdmin ? <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                <button type="button" style={btn()} disabled={busy} onClick={() => act("apply", ids)}>Accept all</button>
                <button type="button" style={btn()} disabled={busy} onClick={() => act("reject", ids)}>Reject all</button>
              </span> : null}
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8, fontSize: 13 }}>
              <tbody>
                {set.slice(0, 300).map((c) => (
                  <tr key={c.id} style={{ borderTop: "1px solid var(--ui-border)", verticalAlign: "top" }}>
                    {isAdmin ? <td style={{ padding: "6px 4px", width: 24 }}><input type="checkbox" aria-label={`Select ${c.company ?? c.lender_id}`} checked={picked.has(c.id)} onChange={(e) => toggle([c.id], e.target.checked)} /></td> : null}
                    <td style={{ padding: "6px 4px", width: "28%" }}><div style={{ fontWeight: 600 }}>{c.company ?? c.lender_id}</div>
                      <div style={{ color: "var(--ui-text-muted)", fontSize: 12 }}>{KIND[c.kind]}{c.product ? `: ${productLabel(c.product)}` : ""}</div></td>
                    <td style={{ padding: "6px 4px" }}>
                      {Object.keys(c.after).map((k) => (
                        <div key={k}><span style={{ color: "var(--ui-text-muted)" }}>{field(k)}:</span>{" "}
                          {c.kind.startsWith("update") ? <><s style={{ color: "var(--ui-text-muted)" }}>{show(c.before[k])}</s> → </> : null}<strong>{show(c.after[k])}</strong></div>
                      ))}
                      {c.source_url ? <div><a href={c.source_url} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>Source</a></div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {set.length > 300 ? <div style={{ fontSize: 12, color: "var(--ui-text-muted)", marginTop: 6 }}>Showing 300 of {set.length}. "Accept all" covers every change in the batch.</div> : null}
          </div>
        );
      })}
    </div>
  );
}
