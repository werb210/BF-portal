// BF_PORTAL_STALLED_DEALS_v1 - Dashboard card: BF files that have stalled, most urgent first, with the next step
// (BF-Server GET /api/next-actions). "Mine" shows only files you own. Each row opens the application.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/api";

export type StalledItem = { applicationId: string; businessName: string | null; action: string; reason: string; priority: number; stage?: string | null };

export default function StalledDealsCard() {
  const navigate = useNavigate();
  const [mine, setMine] = useState(true);
  const [items, setItems] = useState<StalledItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setFailed(false);
    api.get<{ items?: StalledItem[] }>(`/api/next-actions${mine ? "?mine=1" : ""}`)
      .then((r) => { if (live) setItems(Array.isArray(r?.items) ? r.items : []); })
      .catch(() => { if (live) { setItems([]); setFailed(true); } });
    return () => { live = false; };
  }, [mine]);
  return (
    <div data-testid="stalled-deals">
      <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        <button type="button" className={"ui-button " + (mine ? "ui-button--primary" : "ui-button--secondary")} onClick={() => setMine(true)}>Mine</button>
        <button type="button" className={"ui-button " + (!mine ? "ui-button--primary" : "ui-button--secondary")} onClick={() => setMine(false)}>Everyone</button>
      </div>
      {items === null ? <div style={{ color: "var(--ui-text-muted)" }}>Loading...</div>
        : failed ? <div role="alert" style={{ color: "var(--ui-text-muted)" }}>Could not load the stalled deals.</div>
        : !items.length ? <div style={{ color: "var(--ui-text-muted)" }}>Nothing has stalled. Nice.</div>
        : items.slice(0, 12).map((x) => (
          <button key={x.applicationId} type="button" onClick={() => navigate(`/applications/${encodeURIComponent(x.applicationId)}`)}
            style={{ display: "block", width: "100%", textAlign: "left", background: "transparent", border: "none", borderTop: "1px solid var(--ui-border)", padding: "8px 0", color: "inherit", cursor: "pointer" }}>
            <strong>{x.businessName || "Unnamed file"}</strong>{x.stage ? <span style={{ color: "var(--ui-text-muted)" }}> · {x.stage}</span> : null}
            <div style={{ fontSize: 13 }}>{x.action}</div>
            <div style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>{x.reason}</div>
          </button>
        ))}
    </div>
  );
}
