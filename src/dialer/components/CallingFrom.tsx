// BF_PORTAL_LINE_LABELS_v1 (Todd 2026-11-30) - "Calling from": pick the line the person you call sees.
// Default follows the business chosen in the top bar; picking a line here wins until you change it back or reload.
import { useEffect, useState } from "react";
import { api } from "@/api";
import { useDialer } from "../store";
import { ksCrmSilo } from "@/config/api";
import { getActiveBusinessUnit } from "@/context/BusinessUnitContext";

export const LINE_LABELS: Record<string, string> = { BF: "Boreal Financial", BI: "Boreal Risk Management", SLF: "Site Level Financial", KS: "Keystone" };
type Line = { silo: string; number: string | null };

export default function CallingFrom() {
  const fromSilo = useDialer((s) => s.fromSilo ?? null);
  const setFromSilo = useDialer((s) => s.setFromSilo);
  const [lines, setLines] = useState<Line[]>([]);
  useEffect(() => {
    let live = true;
    api.get<any>("/api/voice/business-lines")
      .then((r: any) => { const b = r?.data ?? r; if (live && Array.isArray(b?.lines)) setLines(b.lines.filter((l: Line) => l?.number)); })
      .catch((err) => console.warn("[dialer] business lines unavailable", (err as Error)?.message));
    return () => { live = false; };
  }, []);
  const auto = String(ksCrmSilo() ?? getActiveBusinessUnit() ?? "BF").toUpperCase();
  const options = [{ silo: "BF", number: null as string | null }, ...lines.filter((l) => l.silo !== "BF")];
  return (
    <label style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "12px 20px 0", fontSize: 12, color: "rgba(245,245,247,0.72)" }}>
      Calling from
      <select
        value={fromSilo ?? ""}
        onChange={(e) => setFromSilo(e.target.value || null)}
        data-testid="calling-from"
        style={{ background: "#1c1c1f", color: "#f5f5f7", border: "1px solid rgba(255,255,255,0.16)", borderRadius: 8, padding: "6px 8px", fontSize: 13 }}
      >
        <option value="">{LINE_LABELS[auto] ?? auto} (this page)</option>
        {options.map((l) => (
          <option key={l.silo} value={l.silo}>{LINE_LABELS[l.silo] ?? l.silo}{l.number ? ` · ${l.number}` : ""}</option>
        ))}
      </select>
    </label>
  );
}
