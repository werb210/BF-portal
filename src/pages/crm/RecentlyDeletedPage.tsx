// BF_PORTAL_CRM_HISTORY_RECYCLE_v1 (Todd 2026-12-01) - Recently deleted: contacts and companies deleted in the last
// 30 days in this silo, with a Restore button. Restoring brings back the record, the notes and other rows that were
// deleted with it, and re-links the calls, emails, tasks and contacts that pointed at it.
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { api } from "@/api";
import { useCrmBase } from "@/pages/crm/crmBase";
import { formatDateTimeShort } from "@/utils/labels";

export type DeletedRow = {
  id: string;
  entity: "contact" | "company";
  record_id: string;
  label: string | null;
  email: string | null;
  detail: string | null;
  source: string | null;
  deleted_at: string;
  deleted_by_name: string | null;
  purge_at: string;
};

const cell: CSSProperties = { padding: "10px 8px", borderBottom: "1px solid var(--ui-border-soft)", fontSize: 14, verticalAlign: "top" };
const head: CSSProperties = { ...cell, fontSize: 12, fontWeight: 600, color: "var(--ui-text-muted)", textAlign: "left" };

export function daysLeft(purgeAt: string, now = Date.now()): number {
  const t = new Date(purgeAt).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.ceil((t - now) / 86_400_000));
}

// BF_PORTAL_BI_HISTORY_RECYCLE_v1 - apiBase "/api/v1/bi/crm" lists the BI silo's deleted records from BI-Server.
export default function RecentlyDeletedPage({ apiBase = "/api/crm", base: baseOverride }: { apiBase?: string; base?: string } = {}) {
  const ctxBase = useCrmBase();
  const base = baseOverride ?? ctxBase;
  const [rows, setRows] = useState<DeletedRow[] | null>(null);
  const [entity, setEntity] = useState<"" | "contact" | "company">("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; to?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    const params = new URLSearchParams();
    if (entity) params.set("entity", entity);
    if (q.trim()) params.set("q", q.trim());
    setError(null);
    api.get<{ data: DeletedRow[] }>(`${apiBase}/recycle-bin${params.toString() ? `?${params}` : ""}`)
      .then((r) => setRows(Array.isArray(r?.data) ? r.data : []))
      .catch(() => setError("Could not load recently deleted records."));
  }, [entity, q, apiBase]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const restore = async (row: DeletedRow) => {
    setBusy(row.id);
    setMessage(null);
    setError(null);
    try {
      await api.post(`${apiBase}/recycle-bin/${row.id}/restore`, {});
      setMessage({
        text: `${row.label ?? "The record"} is back in the CRM.`,
        to: `${base}/${row.entity === "contact" ? "contacts" : "companies"}/${row.record_id}`,
      });
      setRows((prev) => (prev ?? []).filter((r) => r.id !== row.id));
    } catch (e: any) {
      const status = e?.status ?? e?.response?.status;
      setError(status === 409 ? "That record is already back in the CRM." : "Could not restore it. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div data-testid="recently-deleted" style={{ padding: "16px 24px", color: "var(--ui-text)" }}>
      <h2 style={{ margin: "0 0 4px", fontSize: 20 }}>Recently deleted</h2>
      <p style={{ margin: "0 0 12px", color: "var(--ui-text-muted)", fontSize: 14 }}>
        Contacts and companies deleted in the last 30 days. Restore brings back the record with its notes, and links its
        calls, emails and tasks back to it. After 30 days they are gone for good.
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email" aria-label="Search deleted records"
          style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid var(--ui-border-soft)", background: "var(--ui-surface)", color: "var(--ui-text)", minWidth: 220 }} />
        <select value={entity} onChange={(e) => setEntity(e.target.value as typeof entity)} aria-label="Type"
          style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid var(--ui-border-soft)", background: "var(--ui-surface)", color: "var(--ui-text)" }}>
          <option value="">Contacts and companies</option>
          <option value="contact">Contacts</option>
          <option value="company">Companies</option>
        </select>
      </div>
      {message ? (
        <div role="status" style={{ marginBottom: 12, padding: "8px 12px", borderRadius: 8, background: "#ecfdf5", color: "#065f46", border: "1px solid #a7f3d0" }}>
          {message.text} {message.to ? <Link to={message.to}>Open it</Link> : null}
        </div>
      ) : null}
      {error ? <div role="alert" style={{ marginBottom: 12, color: "var(--ui-danger, #b91c1c)" }}>{error}</div> : null}
      {!rows ? <div style={{ color: "var(--ui-text-muted)" }}>Loading…</div> : rows.length === 0 ? (
        <div data-testid="recently-deleted-empty" style={{ color: "var(--ui-text-muted)" }}>Nothing deleted in the last 30 days.</div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={head}>Name</th>
                <th style={head}>Type</th>
                <th style={head}>Deleted</th>
                <th style={head}>Gone for good in</th>
                <th style={head} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} data-testid="deleted-row">
                  <td style={cell}>
                    <div style={{ fontWeight: 600 }}>{r.label ?? "(no name)"}</div>
                    <div style={{ color: "var(--ui-text-muted)", fontSize: 12 }}>{[r.email, r.detail].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td style={cell}>{r.entity === "contact" ? "Contact" : "Company"}</td>
                  <td style={cell}>
                    {formatDateTimeShort(r.deleted_at)}
                    <div style={{ color: "var(--ui-text-muted)", fontSize: 12 }}>
                      {r.deleted_by_name ? `by ${r.deleted_by_name}` : r.source === "merge" ? "merged into another record" : "automatically"}
                    </div>
                  </td>
                  <td style={cell}>{daysLeft(r.purge_at)} days</td>
                  <td style={{ ...cell, textAlign: "right" }}>
                    <button type="button" onClick={() => void restore(r)} disabled={busy === r.id}
                      style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid var(--ui-border-soft)", background: "var(--ui-surface)", color: "var(--ui-text)", cursor: "pointer", fontWeight: 600 }}>
                      {busy === r.id ? "Restoring…" : "Restore"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
