// BF_PORTAL_GOAL_PLAN_v1 (Todd 2026-12-20) - set funding and commission goals for every month of the year, a quarter or
// more ahead. Admins type a number into a month and it saves when they leave the box; past months show what happened.
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { api } from "@/api";

type PlanMonth = { month: string; fundingTarget: number | null; commissionTarget: number | null; funded: number; commission: number };
type Plan = { year: number; canEdit: boolean; people: Array<{ userId: string; name: string; months: PlanMonth[] }> };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const money = (n: number) => (n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M` : n >= 1000 ? `$${Math.round(n / 1000)}k` : `$${Math.round(n)}`);
const cell: CSSProperties = { color: "var(--ui-text)", padding: "4px 4px", borderTop: "1px solid var(--ui-border)", fontSize: 12, textAlign: "right", whiteSpace: "nowrap" };
const input: CSSProperties = { width: 64, padding: "3px 4px", fontSize: 12, textAlign: "right", border: "1px solid var(--ui-border)", borderRadius: 4, background: "var(--ui-surface-strong, #fff)", color: "var(--ui-text)" };

/** The next calendar quarter that has a month with no funding goal for someone, if it starts within 100 days. */
export function quarterNeedingGoals(plan: Plan | null, today = new Date()): string | null {
  if (!plan) return null;
  const q = Math.floor(today.getUTCMonth() / 3) + 1;
  const nextQ = q === 4 ? 1 : q + 1;
  const year = q === 4 ? today.getUTCFullYear() + 1 : today.getUTCFullYear();
  if (year !== plan.year) return null;
  const months = [0, 1, 2].map((i) => `${year}-${String((nextQ - 1) * 3 + i + 1).padStart(2, "0")}`);
  const missing = plan.people.some((p) => p.months.some((m) => months.includes(m.month) && m.fundingTarget === null));
  return missing ? `Q${nextQ} ${year}` : null;
}

export default function GoalPlan() {
  const thisYear = new Date().getUTCFullYear();
  const [year, setYear] = useState(() => (new Date().getUTCMonth() >= 9 ? thisYear + 1 : thisYear));
  const [plan, setPlan] = useState<Plan | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    api.get<Plan>(`/api/reports/goal-plan?year=${year}`).then((r) => { setPlan(r); setErr(null); }).catch(() => setErr("Could not load the goal plan."));
  }, [year]);
  useEffect(() => { load(); }, [load]);

  const save = async (userId: string, m: PlanMonth, field: "fundingTarget" | "commissionTarget", raw: string) => {
    const v = raw.replace(/[$,\s]/g, "").toLowerCase();
    const n = v === "" ? null : v.endsWith("m") ? Number(v.slice(0, -1)) * 1_000_000 : v.endsWith("k") ? Number(v.slice(0, -1)) * 1000 : Number(v);
    if (n !== null && !(Number.isFinite(n) && n >= 0)) { setErr("Type a number, e.g. 2000000, 2m or 500k."); return; }
    if (n === m[field]) return;
    const next = { ...m, [field]: n };
    try {
      await api.put("/api/reports/goals", { userId, month: m.month, fundingTarget: next.fundingTarget, commissionTarget: next.commissionTarget });
      setErr(null); load();
    } catch { setErr("Could not save that goal."); }
  };

  const due = quarterNeedingGoals(plan);
  const nowMonth = new Date().toISOString().slice(0, 7);
  return (
    <div data-testid="goal-plan" style={{ color: "var(--ui-text)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
        <button type="button" onClick={() => setYear(year - 1)} aria-label="Previous year" style={{ ...input, width: "auto", cursor: "pointer" }}>‹</button>
        <strong>{year}</strong>
        <button type="button" onClick={() => setYear(year + 1)} aria-label="Next year" style={{ ...input, width: "auto", cursor: "pointer" }}>›</button>
        <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>Type a goal into any month (2m, 500k or 2000000); it saves when you leave the box. Past months show funded / received under the goal.</span>
      </div>
      {due && <p data-testid="goal-plan-due" role="status" style={{ margin: "0 0 8px", padding: "6px 10px", borderRadius: 6, background: "#fffbeb", border: "1px solid #f59e0b", color: "#78350f", fontSize: 13 }}>{due} starts soon and some months have no funding goal yet.</p>}
      {err && <p style={{ color: "#b91c1c", fontSize: 13 }}>{err}</p>}
      {plan && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead><tr>
              <th style={{ ...cell, textAlign: "left", borderTop: "none" }}>Person</th><th style={{ ...cell, borderTop: "none" }} />
              {MONTHS.map((m, i) => <th key={m} style={{ ...cell, borderTop: "none", background: `${year}-${String(i + 1).padStart(2, "0")}` === nowMonth ? "rgba(59,130,246,0.08)" : undefined }}>{m}</th>)}
              <th style={{ ...cell, borderTop: "none" }}>Year</th>
            </tr></thead>
            <tbody>{plan.people.map((p) => (["fundingTarget", "commissionTarget"] as const).map((field, fi) => {
              const actualKey = field === "fundingTarget" ? "funded" : "commission";
              const total = p.months.reduce((s, m) => s + (m[field] ?? 0), 0);
              return (
                <tr key={`${p.userId}-${field}`}>
                  <td style={{ ...cell, textAlign: "left", fontWeight: 600, borderTop: fi ? "none" : cell.borderTop }}>{fi ? "" : p.name}</td>
                  <td style={{ ...cell, color: "var(--ui-text-muted)", borderTop: fi ? "none" : cell.borderTop }}>{fi ? "Commission" : "Funding"}</td>
                  {p.months.map((m) => (
                    <td key={m.month} style={{ ...cell, borderTop: fi ? "none" : cell.borderTop, background: m.month === nowMonth ? "rgba(59,130,246,0.08)" : undefined }}>
                      {plan.canEdit ? (
                        <input aria-label={`${p.name} ${field === "fundingTarget" ? "funding" : "commission"} goal ${m.month}`} defaultValue={m[field] === null ? "" : Number(m[field]).toLocaleString("en-CA") /* BF_PORTAL_GOAL_FORMAT_v1 */} key={`${m.month}-${m[field]}`}
                          style={input} onBlur={(e) => void save(p.userId, m, field, e.target.value)} />
                      ) : <span>{m[field] === null ? "-" : money(m[field]!)}</span>}
                      {m.month <= nowMonth && (m[actualKey] > 0 || m[field] !== null) && <div style={{ fontSize: 11, color: m[field] !== null && m[actualKey] >= m[field]! ? "#166534" : "var(--ui-text-muted)" }}>{money(m[actualKey])}</div>}
                    </td>
                  ))}
                  <td style={{ ...cell, fontWeight: 600, borderTop: fi ? "none" : cell.borderTop }}>{total ? money(total) : "-"}</td>
                </tr>
              );
            }))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
