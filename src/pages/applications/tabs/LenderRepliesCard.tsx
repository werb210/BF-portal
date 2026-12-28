// BF_PORTAL_LENDER_REPLIES_v1 (Todd 2026-12-27) - what Maya read in lender emails for this file. An offer Maya read waits
// here, hidden from the client, until staff check it and press Add to offers.
import { useCallback, useEffect, useState } from "react";
import { api } from "@/api";

type Read = { message_id: string; kind: string; summary: string | null; received_at: string | null; decided: string | null; lender: string | null;
  offer_id: string | null; amount: string | null; rate_factor: string | null; term: string | null; payment_frequency: string | null; expiry_date: string | null; maya_draft: boolean | null };

const KIND: Record<string, string> = { offer: "Offer", conditions: "Conditions", decline: "Declined", question: "Question" };
const money = (v: string | null) => (v && Number.isFinite(Number(v)) ? `$${Math.round(Number(v)).toLocaleString("en-CA")}` : null);

export default function LenderRepliesCard({ applicationId, onOffersChanged }: { applicationId: string; onOffersChanged?: () => void }) {
  const [rows, setRows] = useState<Read[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { const r = await api.get<{ data?: Read[] }>(`/api/lender-replies/applications/${encodeURIComponent(applicationId)}`); setRows(Array.isArray(r?.data) ? r.data : []); }
    catch { setRows([]); }
  }, [applicationId]);
  useEffect(() => { void load(); }, [load]);
  if (!rows || !rows.length) return null;
  const act = async (offerId: string, action: "add" | "dismiss") => {
    setBusy(offerId);
    try { await api.post(`/api/lender-replies/applications/${encodeURIComponent(applicationId)}/offers/${encodeURIComponent(offerId)}/${action}`, {}); await load(); if (action === "add") onOffersChanged?.(); }
    finally { setBusy(null); }
  };
  return (
    <section data-testid="lender-replies" style={{ marginTop: 16, padding: 16, border: "1px solid var(--ui-border)", borderRadius: 12, background: "var(--ui-surface-strong)", color: "var(--ui-text)" }}>
      <h3 style={{ margin: 0, fontSize: 15 }}>Lender emails Maya read</h3>
      <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0 }}>
        {rows.map((r) => (
          <li key={r.message_id} style={{ padding: "8px 0", borderTop: "1px solid var(--ui-border)", fontSize: 14 }}>
            <strong>{KIND[r.kind] ?? r.kind}</strong>{r.lender ? ` · ${r.lender}` : ""}{r.received_at ? ` · ${new Date(r.received_at).toLocaleDateString("en-CA")}` : ""}
            {r.summary && <div>{r.summary}</div>}
            {r.offer_id && r.maya_draft && (
              <div style={{ marginTop: 6, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ color: "var(--ui-text-muted)" }}>{[money(r.amount), r.rate_factor && `rate ${r.rate_factor}`, r.term, r.payment_frequency].filter(Boolean).join(" · ") || "Terms not stated"}</span>
                <button type="button" disabled={busy === r.offer_id} onClick={() => void act(r.offer_id!, "add")} style={{ padding: "6px 12px", borderRadius: 8, border: "none", background: "var(--ui-accent-blue, #2563eb)", color: "#fff", fontWeight: 600, cursor: "pointer" }}>Add to offers</button>
                <button type="button" disabled={busy === r.offer_id} onClick={() => void act(r.offer_id!, "dismiss")} style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid var(--ui-border)", background: "var(--ui-surface-strong)", color: "var(--ui-text)", cursor: "pointer" }}>Dismiss</button>
                <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>The client sees nothing until you add it.</span>
              </div>
            )}
            {r.decided && <div style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>{r.decided === "added" ? "Added to offers" : "Dismissed"}</div>}
          </li>
        ))}
      </ul>
    </section>
  );
}
