// BF_PORTAL_LINKS_FILTER_v1 (Todd 2026-12-01, HubSpot parity) - "records without associations": contacts with no
// company, companies with no people, and either with no deals or no activity. The server reads ?links=.
import type { CSSProperties } from "react";

export type Links = "" | "no_company" | "no_people" | "no_deals" | "no_activity";
const CONTACT_OPTIONS: Array<{ value: Exclude<Links, "">; label: string }> = [
  { value: "no_company", label: "No company" },
  { value: "no_deals", label: "No deals" },
  { value: "no_activity", label: "No activity ever" },
];
const COMPANY_OPTIONS: Array<{ value: Exclude<Links, "">; label: string }> = [
  { value: "no_people", label: "No people" },
  { value: "no_deals", label: "No deals" },
  { value: "no_activity", label: "No activity ever" },
];
export function linkOptions(entity: "contact" | "company") {
  return entity === "contact" ? CONTACT_OPTIONS : COMPANY_OPTIONS;
}
export function asLinks(v: unknown, entity: "contact" | "company"): Links {
  return linkOptions(entity).some((o) => o.value === v) ? (v as Links) : "";
}

export default function LinksFilter({ entity, value, onChange, style, clearStyle }: {
  entity: "contact" | "company"; value: Links; onChange: (v: Links) => void; style: CSSProperties; clearStyle: CSSProperties;
}) {
  return (
    <>
      <select data-testid="links-filter" aria-label="Missing links" value={value} onChange={(e) => onChange(asLinks(e.target.value, entity))} style={style}>
        <option value="" hidden>Missing links</option>
        {linkOptions(entity).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {value && (
        <button type="button" onClick={() => onChange("")} style={clearStyle} aria-label="Clear missing-links filter" title="Show all" data-testid="links-filter-clear">×</button>
      )}
    </>
  );
}
