// BF_PORTAL_CRM_HISTORY_RECYCLE_v1 (Todd 2026-12-01) - the History tab on a contact or company: every field change,
// old value -> new value, who made it, when, and how (portal, import, merge, email, automatic).
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { api } from "@/api";
import { formatDateTimeShort } from "@/utils/labels";

export type HistoryRow = {
  id: string;
  field: string;
  label: string;
  old_value: string | null;
  new_value: string | null;
  source: string;
  source_label: string;
  changed_at: string;
  changed_by: string | null;
  changed_by_name: string | null;
};

/** How a stored value reads: empty is "(empty)", true/false read as Yes/No, arrays read as a list. */
export function showValue(v: string | null): string {
  if (v === null || v === undefined || v === "") return "(empty)";
  if (v === "true") return "Yes";
  if (v === "false") return "No";
  if (v.startsWith("[") && v.endsWith("]")) {
    try {
      const arr = JSON.parse(v);
      if (Array.isArray(arr)) return arr.length ? arr.join(", ") : "(empty)";
    } catch { /* not JSON - shown as is */ }
  }
  return v.length > 140 ? `${v.slice(0, 140)}…` : v;
}

const muted: CSSProperties = { color: "var(--ui-text-muted)", fontSize: 12 };

// BF_PORTAL_BI_HISTORY_RECYCLE_v1 - apiBase "/api/v1/bi/crm" reads the BI silo's history from BI-Server (same shape).
export default function RecordHistory({ entity, id, apiBase = "/api/crm" }: { entity: "contact" | "company"; id: string; apiBase?: string }) {
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [field, setField] = useState("");

  useEffect(() => {
    let alive = true;
    setRows(null);
    setError(null);
    api.get<{ data: HistoryRow[] }>(`${apiBase}/${entity === "contact" ? "contacts" : "companies"}/${id}/history`)
      .then((r) => { if (alive) setRows(Array.isArray(r?.data) ? r.data : []); })
      .catch(() => { if (alive) setError("Could not load the history."); });
    return () => { alive = false; };
  }, [entity, id, apiBase]);

  const fields = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rows ?? []) m.set(r.field, r.label);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows]);
  const shown = (rows ?? []).filter((r) => !field || r.field === field);

  if (error) return <div role="alert" style={{ padding: 12, color: "var(--ui-danger, #b91c1c)" }}>{error}</div>;
  if (!rows) return <div style={{ padding: 12, ...muted }}>Loading history…</div>;
  if (!rows.length) return <div data-testid="history-empty" style={{ padding: 12, ...muted }}>No changes recorded yet. Changes made from today on show here.</div>;

  return (
    <div data-testid="record-history" style={{ padding: "8px 0" }}>
      {fields.length > 1 ? (
        <label style={{ display: "inline-flex", gap: 8, alignItems: "center", fontSize: 13, marginBottom: 8 }}>
          Field
          <select value={field} onChange={(e) => setField(e.target.value)} aria-label="Show changes to"
            style={{ padding: "4px 8px", borderRadius: 6, border: "1px solid var(--ui-border-soft)", background: "var(--ui-surface)", color: "var(--ui-text)" }}>
            <option value="">All fields</option>
            {fields.map(([f, l]) => <option key={f} value={f}>{l}</option>)}
          </select>
        </label>
      ) : null}
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {shown.map((r) => (
          <li key={r.id} data-testid="history-row" style={{ padding: "10px 0", borderBottom: "1px solid var(--ui-border-soft)" }}>
            <div style={{ fontSize: 14 }}>
              <strong>{r.label}</strong>{" "}
              <span style={{ color: "var(--ui-text-muted)" }}>{showValue(r.old_value)}</span>
              {" → "}
              <span>{showValue(r.new_value)}</span>
            </div>
            <div style={muted}>
              {r.changed_by_name ?? "Someone"} · {r.source_label} · {formatDateTimeShort(r.changed_at)}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
