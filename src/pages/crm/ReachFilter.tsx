// BF_PORTAL_CRM_REACH_FILTER_v1 (Todd 2026-11-29: "filter the CRM so I can see all without an email and or a phone") -
// the contact list's Reach filter. The server reads ?reach=.
import type { CSSProperties } from "react";

export type Reach = "" | "email" | "no_email" | "phone_only" | "no_phone" | "missing_either" | "neither";
export const REACH_OPTIONS: Array<{ value: Exclude<Reach, "">; label: string }> = [
  { value: "email", label: "Has an email" },
  { value: "no_email", label: "No email" },
  { value: "phone_only", label: "Phone but no email" },
  { value: "no_phone", label: "No phone" },
  { value: "missing_either", label: "No email or no phone" },
  { value: "neither", label: "No email and no phone" },
];
export function asReach(v: unknown): Reach {
  return REACH_OPTIONS.some((o) => o.value === v) ? (v as Reach) : "";
}

export default function ReachFilter({ value, onChange, style, clearStyle }: { value: Reach; onChange: (v: Reach) => void; style: CSSProperties; clearStyle: CSSProperties }) {
  return (
    <>
      <select data-testid="reach-filter" aria-label="Reach" value={value} onChange={(e) => onChange(asReach(e.target.value))} style={style}>
        <option value="" hidden>Email / phone</option>
        {REACH_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {value && (
        <button type="button" onClick={() => onChange("")} style={clearStyle} aria-label="Clear email and phone filter" title="Show all contacts" data-testid="reach-filter-clear">×</button>
      )}
    </>
  );
}
