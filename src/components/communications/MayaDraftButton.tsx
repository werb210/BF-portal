// BF_PORTAL_REPLY_DRAFTS_v1 (Todd 2026-12-27) - "Draft with Maya": a reply to the last message they sent, in your own
// voice, put in the box for you to edit and send. Nothing is sent by Maya.
import { useState } from "react";
import { api } from "@/api";

export type DraftLine = { inbound: boolean; body: string };

export default function MayaDraftButton({ channel, contactId, thread, onDraft }: {
  channel: "sms" | "message" | "email" | "teams"; contactId?: string | null; thread: DraftLine[]; onDraft: (text: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last = [...thread].reverse().find((m) => m.inbound && m.body.trim());
  const draft = async () => {
    if (!last) return;
    setBusy(true); setError(null);
    try {
      const r = await api.post<{ ok: boolean; draft?: string }>("/api/reply-drafts", {
        channel, incoming: last.body, contactId: contactId && /^[0-9a-f-]{36}$/i.test(contactId) ? contactId : undefined,
        thread: thread.slice(-8).map((m) => `${m.inbound ? "Them" : "Us"}: ${m.body}`),
      });
      if (r?.draft) onDraft(r.draft); else setError("Maya could not draft a reply.");
    } catch { setError("Maya could not draft a reply."); }
    finally { setBusy(false); }
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 16px" }}>
      <button type="button" data-testid="maya-draft" disabled={!last || busy} onClick={() => void draft()}
        title={last ? "Maya drafts a reply in your voice for you to check" : "Nothing to reply to yet"}
        style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid var(--ui-border)", background: "var(--ui-surface-strong)", color: "var(--ui-text)", fontSize: 13, fontWeight: 600, cursor: last ? "pointer" : "default", opacity: last ? 1 : 0.5 }}>
        {busy ? "Drafting…" : "Draft with Maya"}
      </button>
      {error && <span role="alert" style={{ fontSize: 12, color: "var(--ui-danger, #b42318)" }}>{error}</span>}
    </div>
  );
}
