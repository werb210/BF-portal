// BF_PORTAL_BI_HISTORY_RECYCLE_v1 (Todd 2026-12-01, HubSpot parity) - the field history of a BI contact or company,
// folded away until opened so the record page loads no faster or slower than before.
import { useState } from "react";
import RecordHistory from "@/components/crm/RecordHistory";

export default function BIRecordHistory({ entity, id }: { entity: "contact" | "company"; id: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details data-testid="bi-record-history" onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
      style={{ border: "1px solid var(--ui-border-soft)", borderRadius: 8, padding: "8px 12px", margin: "8px 0" }}>
      <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--ui-text)" }}>History</summary>
      {open ? <RecordHistory entity={entity} id={id} apiBase="/api/v1/bi/crm" /> : null}
    </details>
  );
}
