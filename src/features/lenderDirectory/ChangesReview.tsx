// BF_PORTAL_LENDER_DIRECTORY_v1 - proposed changes: what research, a new workbook version or a lender itself wants to
// change, field by field (was -> new). Nothing reaches the directory until an Admin accepts it.
// BF_PORTAL_LENDER_DIRECTORY_BATCHES_v1 - every waiting batch is listed with its size (a research run can send
// thousands of changes); open a batch to see its changes; Accept all / Reject all act on the whole batch.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { dirApi, productLabel, type Change, type ChangeSet } from "./api";
import { btn, card } from "./shared";

const KIND: Record<Change["kind"], string> = { new_lender: "New lender", update_lender: "Lender details", new_product: "New product", update_product: "Product limits", remove_product: "Remove product" };
const SOURCE: Record<string, string> = { research: "Research", import: "Workbook", lender: "From the lender", staff: "Staff" };
const show = (v: unknown) => v === null || v === undefined || v === "" ? "—" : Array.isArray(v) ? v.join(", ") : typeof v === "number" ? v.toLocaleString("en-US") : String(v);
const field = (k: string) => k.replace(/_/g, " ").replace(/\bmusd\b/, "($M)");
const PREVIEW = 300;

function BatchChanges({ set, isAdmin, busy, onAct }: { set: ChangeSet; isAdmin: boolean; busy: boolean; onAct: (kind: "apply" | "reject", ids: string[]) => void }) {
  const q = useQuery({ queryKey: ["lender-directory-set", set.set_id, set.pending], queryFn: () => dirApi.setChanges(set.set_id, PREVIEW) });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const rows = q.data?.rows ?? [];
  const toggle = (id: string, on: boolean) => setPicked((p) => { const n = new Set(p); if (on) n.add(id); else n.delete(id); return n; });
  if (q.isLoading) return <div style={{ padding: 8 }}>Loading…</div>;
  return (
    <>
      {isAdmin && picked.size ? (
        <div style={{ display: "flex", gap: 6, margin: "8px 0" }}>
          <button type="button" style={btn(true)} disabled={busy} onClick={() => { onAct("apply", [...picked]); setPicked(new Set()); }}>Accept selected ({picked.size})</button>
          <button type="button" style={btn()} disabled={busy} onClick={() => { onAct("reject", [...picked]); setPicked(new Set()); }}>Reject selected</button>
        </div>
      ) : null}
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8, fontSize: 13 }}>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} style={{ borderTop: "1px solid var(--ui-border)", verticalAlign: "top" }}>
              {isAdmin ? <td style={{ padding: "6px 4px", width: 24 }}><input type="checkbox" aria-label={`Select ${c.company ?? c.lender_id}`} checked={picked.has(c.id)} onChange={(e) => toggle(c.id, e.target.checked)} /></td> : null}
              <td style={{ padding: "6px 4px", width: "28%" }}><div style={{ fontWeight: 600 }}>{c.company ?? c.lender_id}</div>
                <div style={{ color: "var(--ui-text-muted)", fontSize: 12 }}>{KIND[c.kind]}{c.product ? `: ${productLabel(c.product)}` : ""}</div></td>
              <td style={{ padding: "6px 4px" }}>
                {c.kind === "remove_product" ? <div><strong>Remove this product</strong>{c.before.min_amount != null || c.before.max_amount != null ? <span style={{ color: "var(--ui-text-muted)" }}> (was {show(c.before.min_amount)} – {show(c.before.max_amount)})</span> : null}</div> : Object.keys(c.after).map((k) => (
                  <div key={k}><span style={{ color: "var(--ui-text-muted)" }}>{field(k)}:</span>{" "}
                    {c.kind.startsWith("update") ? <><s style={{ color: "var(--ui-text-muted)" }}>{show(c.before[k])}</s> → </> : null}<strong>{show(c.after[k])}</strong></div>
                ))}
                {c.source_url ? <div><a href={c.source_url} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>Source</a></div> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {set.pending > rows.length ? <div style={{ fontSize: 12, color: "var(--ui-text-muted)", marginTop: 6 }}>Showing {rows.length} of {set.pending.toLocaleString()}. "Accept all" covers every change in the batch.</div> : null}
    </>
  );
}

export default function ChangesReview({ isAdmin, onChanged }: { isAdmin: boolean; onChanged: () => void }) {
  const q = useQuery({ queryKey: ["lender-directory-change-sets"], queryFn: dirApi.changeSets });
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const sets = q.data?.rows ?? [];
  const act = async (kind: "apply" | "reject", ids: string[], setIds: string[] = []) => {
    setBusy(true); setMsg(null);
    try {
      if (kind === "apply") { const r = await dirApi.apply(ids, setIds); setMsg(`Accepted ${r.applied.toLocaleString()}${r.failed ? `, ${r.failed} could not be written` : ""}.`); }
      else { const r = await dirApi.reject(ids, setIds); setMsg(`Rejected ${r.rejected.toLocaleString()}.`); }
      await q.refetch(); onChanged();
    } catch (e) { setMsg(e instanceof Error ? e.message : "That didn't work."); }
    finally { setBusy(false); }
  };
  if (q.isLoading) return <div>Loading…</div>;
  if (!sets.length) return <div style={card}>{msg ? `${msg} ` : ""}Nothing waiting. Research batches, new workbook versions and lenders' own updates appear here for review.</div>;
  return (
    <div data-testid="dir-changes">
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <strong>{(q.data?.total ?? 0).toLocaleString()} changes waiting in {sets.length} batch{sets.length === 1 ? "" : "es"}</strong>
        {!isAdmin ? <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>An Admin accepts or rejects changes.</span> : null}
        {msg ? <span role="status" style={{ fontSize: 13 }}>{msg}</span> : null}
      </div>
      {sets.map((s) => (
        <div key={s.set_id} style={{ ...card, marginBottom: 10 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" onClick={() => setOpen(open === s.set_id ? null : s.set_id)} aria-expanded={open === s.set_id}
              style={{ background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer", color: "var(--ui-text)", fontWeight: 600, fontSize: 15 }}>
              {open === s.set_id ? "▾" : "▸"} {s.title ?? "Changes"}
            </button>
            <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>
              {SOURCE[s.source] ?? s.source} · {new Date(s.created_at).toLocaleString()}{s.submitted_email ? ` · ${s.submitted_name} <${s.submitted_email}>` : ""}
              {" · "}{s.pending.toLocaleString()} change{s.pending === 1 ? "" : "s"}
              {[s.new_lenders ? `${s.new_lenders} new lenders` : "", s.lender_updates ? `${s.lender_updates} lender updates` : "", s.product_changes ? `${s.product_changes} product changes` : ""].filter(Boolean).map((x) => ` · ${x}`).join("")}
            </span>
            {isAdmin ? <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
              <button type="button" style={btn()} disabled={busy} onClick={() => act("apply", [], [s.set_id])}>Accept all</button>
              <button type="button" style={btn()} disabled={busy} onClick={() => act("reject", [], [s.set_id])}>Reject all</button>
            </span> : null}
          </div>
          {open === s.set_id ? <BatchChanges set={s} isAdmin={isAdmin} busy={busy} onAct={(k, ids) => act(k, ids)} /> : null}
        </div>
      ))}
    </div>
  );
}
