// BF_PORTAL_SCHEDULED_EMAIL_CANCEL_v1 (Todd 2026-12-13) - my scheduled emails, each with Cancel (deletes the waiting
// Outlook draft, so it never goes out). Server: BF-Server /api/o365/mail/scheduled (BF_SERVER_BLOCK_v705).
import { useCallback, useEffect, useState } from "react";
import { api } from "@/api";

type Row = { id: string; subject: string | null; to_preview: string | null; send_at: string; silo?: string | null };
const when = (s: string) => new Date(s).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export async function cancelScheduledEmail(id: string): Promise<void> {
  await api.delete(`/api/o365/mail/scheduled/${encodeURIComponent(id)}`);
}

export function ScheduledEmails(): JSX.Element {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => {
    api.get<{ items?: Row[] }>("/api/o365/mail/scheduled").then((r) => setRows(r?.items ?? [])).catch(() => setRows([]));
  }, []);
  useEffect(() => { load(); }, [load]);
  const cancel = async (r: Row) => {
    if (!window.confirm(`Cancel "${r.subject || "(no subject)"}" to ${r.to_preview || "-"}? It will not be sent.`)) return;
    try { await cancelScheduledEmail(r.id); setMsg(`Cancelled "${r.subject || "(no subject)"}". It won't be sent.`); load(); }
    catch { setMsg("Could not cancel it. If it is in the next minute it may already be going out."); }
  };
  return (
    <div style={{ padding: 16 }} data-testid="scheduled-emails">
      <h2 style={{ fontSize: 16, margin: "0 0 4px" }}>Scheduled emails</h2>
      <p style={{ fontSize: 12, color: "var(--ui-text-muted)", margin: "0 0 12px" }}>Emails you scheduled that haven't gone out yet. Cancel one and it won't be sent.</p>
      {msg && <p role="status" style={{ fontSize: 13, margin: "0 0 8px" }}>{msg}</p>}
      {!rows ? <p style={{ fontSize: 13 }}>Loading...</p> : rows.length === 0 ? <p style={{ fontSize: 13 }}>Nothing scheduled.</p> : (
        <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
          <thead><tr style={{ textAlign: "left", color: "var(--ui-text-muted)" }}><th>Sends</th><th>To</th><th>Subject</th><th /></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} style={{ borderTop: "1px solid var(--ui-border)" }}>
              <td style={{ padding: "6px 4px", whiteSpace: "nowrap" }}>{when(r.send_at)}</td>
              <td>{r.to_preview || "-"}</td>
              <td>{r.subject || "(no subject)"}</td>
              <td style={{ textAlign: "right" }}><button type="button" onClick={() => void cancel(r)} style={{ border: "1px solid var(--ui-border)", borderRadius: 6, padding: "4px 10px", background: "transparent", color: "var(--ui-text)", cursor: "pointer" }}>Cancel</button></td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}
