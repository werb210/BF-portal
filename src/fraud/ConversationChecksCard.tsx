// BF_PORTAL_CONVERSATION_CHECKS_v1 - "Things to double-check from calls": after a client call or Teams meeting Maya
// lists what was said that does not match the file, with the exact quote and the record it conflicts with. Not a
// lie detector and not a finding: a prompt for a follow-up question. Staff only (never in the lender package).
import { useCallback, useEffect, useState } from "react";
import { api } from "@/api";
import { fraudApi, type ConversationCheck } from "@/fraud/fraudApi";
import { card, muted, secondaryButton } from "@/fraud/ui";
import { formatDateTimeShort } from "@/utils/labels";

/** silo "bi": a PGI application on BI-Server (BI_SERVER_MAYA_BI_v1); otherwise a BF file. */
export default function ConversationChecksCard({ applicationId, silo = "bf" }: { applicationId: string; silo?: "bf" | "bi" }) {
  const biBase = `/api/v1/bi/applications/${encodeURIComponent(applicationId)}/conversation-checks`;
  const [checks, setChecks] = useState<ConversationCheck[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const r = silo === "bi" ? await api<{ data?: ConversationCheck[] }>(biBase) : await fraudApi.conversationChecks(applicationId);
      setChecks(Array.isArray(r?.data) ? r.data : []);
    }
    catch { setChecks([]); }
  }, [applicationId, silo, biBase]);
  useEffect(() => { void load(); }, [load]);
  if (!checks || !checks.length) return null;
  const open = checks.filter((c) => !c.reviewed_at).reduce((n, c) => n + c.flags.length, 0);
  const toggle = async (c: ConversationCheck) => {
    setBusy(c.id);
    try {
      if (silo === "bi") await api(`${biBase}/${encodeURIComponent(c.id)}/reviewed`, { method: "POST", body: { reviewed: !c.reviewed_at } });
      else await fraudApi.markReviewed(applicationId, c.id, !c.reviewed_at);
      await load();
    } finally { setBusy(null); }
  };
  return (
    <section style={card} data-testid="conversation-checks">
      <h3 style={{ fontSize: 15, margin: 0, color: "var(--ui-text)" }}>Things to double-check from calls{open ? ` (${open})` : ""}</h3>
      <p style={muted}>What the client said on a call or meeting that does not match the file. Ask about it; it is not a finding. Only staff see this.</p>
      {checks.map((c) => (
        <div key={c.id} style={{ marginTop: 12, opacity: c.reviewed_at ? 0.6 : 1 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13, color: "var(--ui-text-muted)" }}>
            <span>{c.source === "meeting" ? "Teams meeting" : "Call"} · {formatDateTimeShort(c.source_at ?? c.created_at)}</span>
            <span style={{ flex: 1 }} />
            {c.reviewed_at && <span>Asked about{c.reviewed_by ? ` by ${c.reviewed_by}` : ""}</span>}
            <button type="button" style={secondaryButton} disabled={busy === c.id} onClick={() => void toggle(c)}>
              {c.reviewed_at ? "Undo" : "Mark asked about"}
            </button>
          </div>
          <ul style={{ listStyle: "none", margin: "6px 0 0", padding: 0 }}>
            {c.flags.map((f, i) => (
              <li key={i} style={{ padding: "8px 0", borderTop: "1px solid var(--ui-border)", fontSize: 14, color: "var(--ui-text)" }}>
                <strong>{f.topic}</strong>{f.severity === "major" ? <span style={{ marginLeft: 6, fontSize: 12, color: "var(--ui-danger, #b42318)" }}>big difference</span> : null}
                <div>Said: “{f.said}”</div>
                <div style={{ color: "var(--ui-text-muted)" }}>On file ({f.source}): {f.on_file}</div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
