// BF_PORTAL_PRE_CALL_BRIEF_v1 (Todd 2026-12-27) - "Brief" beside Call: the file in a few lines and the questions the file
// cannot answer yet, so the call fills the gaps. From BF-Server GET /api/calls/brief (database only, instant).
import { useEffect, useState } from "react";
import { api } from "@/api";

type Brief = { found: boolean; lines: string[]; questions: string[] };

export default function PreCallBrief({ contactId, onClose, onCall }: { contactId: string; onClose: () => void; onCall?: () => void }) {
  const [brief, setBrief] = useState<Brief | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    api.get<{ data?: Brief } & Partial<Brief>>("/api/calls/brief", { params: { contactId } })
      .then((r) => { if (live) setBrief((r?.data ?? r) as Brief); })
      .catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [contactId]);
  return (
    <div role="dialog" aria-label="Before you call" data-testid="pre-call-brief"
      style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.4)", display: "grid", placeItems: "center", zIndex: 80 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "min(520px, 92vw)", background: "var(--ui-surface-strong)", color: "var(--ui-text)", borderRadius: 12, padding: 16, border: "1px solid var(--ui-border)" }}>
        <h3 style={{ margin: "0 0 8px", fontSize: 16 }}>Before you call</h3>
        {error && <p role="alert" style={{ fontSize: 13 }}>Could not load the brief.</p>}
        {!brief && !error && <p style={{ fontSize: 13, color: "var(--ui-text-muted)" }}>Loading…</p>}
        {brief && (
          <>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.5 }}>{brief.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
            {brief.questions.length > 0 && (
              <>
                <h4 style={{ margin: "12px 0 4px", fontSize: 14 }}>Ask on this call</h4>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.5 }}>{brief.questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
              </>
            )}
          </>
        )}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 14 }}>
          <button type="button" onClick={onClose} style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid var(--ui-border)", background: "var(--ui-surface-strong)", color: "var(--ui-text)", cursor: "pointer" }}>Close</button>
          {onCall && <button type="button" onClick={() => { onClose(); onCall(); }} style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: "var(--ui-accent-blue, #2563eb)", color: "#fff", fontWeight: 600, cursor: "pointer" }}>Call now</button>}
        </div>
      </div>
    </div>
  );
}
