// BF_PORTAL_BLOCK_v166_SILO_BUTTON_SELECTOR_v1
// Two-button segmented selector. Active silo carries a visible outline
// in the silo's accent color; inactive is muted. Replaces the <Select>
// dropdown so the active silo is visible at a glance.
import { useSilo } from "@/hooks/useSilo";
import { useAuth } from "@/hooks/useAuth";
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { canSeeKeystone, isKeystonePath, KS_ACCENT, ksHomeFor } from "@/silos/ks/ksAccess"; // BF_PORTAL_v849_KS_SILO + BF_PORTAL_v850_KS_CRM
import {
  DEFAULT_BUSINESS_UNIT,
  normalizeBusinessUnit,
  type BusinessUnit,
} from "@/types/businessUnit";

const unitLabels: Record<BusinessUnit, { short: string; full: string }> = {
  BF: { short: "Financial", full: "Boreal Financial" },
  BI: { short: "Risk Management", full: "Boreal Risk Management" }, // BF_PORTAL_UI_REVIEW_v1 - never "Insurance"
  SLF: { short: "SLF", full: "Site Level Financial" },
};

const unitAccents: Record<BusinessUnit, string> = {
  BF: "var(--accent)", // RESKIN3::SELECTOR — live silo accent (BF blue)
  BI: "#2FA86A", // BF_PORTAL_BLOCK_v_RESKIN_6_v1 — BI brand green (retired purple); matches :root[data-silo="BI"] --accent
  SLF: "#d97706", // matches AppLayout SILO_BRAND.SLF
};

// BF_PORTAL_UI_REVIEW_v1 (Todd 2026-12-20) - SLF and Keystone were shut down on Dec 18: not offered any more.
const ALL_UNITS: BusinessUnit[] = ["BF", "BI"];

// BF_PORTAL_BLOCK_v200_LIVE_TEST_FIXES_v1
const SILO_HOME: Record<BusinessUnit, string> = {
  BF: "/portal",
  BI: "/silo/bi/dashboard",
  SLF: "/pipeline",
};

const isBusinessUnit = (value: unknown): value is BusinessUnit =>
  value === "BF" || value === "BI" || value === "SLF";

const BusinessUnitSelector = () => {
  const { silo, setSilo } = useSilo();
  const { user } = useAuth();
  const navigate = useNavigate();
  // BF_PORTAL_v849_KS_SILO - Keystone is a route-level silo for Admins; the BF/BI/SLF silo stays as it was.
  const location = useLocation();
  const onKeystone = isKeystonePath(location.pathname);
  const showKeystone = false && canSeeKeystone(user); // BF_PORTAL_v850_KS_CRM; BF_PORTAL_UI_REVIEW_v1 - Keystone shelved
  // BF_PORTAL_SILO_FOLLOWS_PAGE_v1 - a BI page (/silo/bi/...) is the Insurance silo, however it was reached (a link,
  // the back button, a bookmark). The buttons showed Financial over BI's CRM; now the silo follows the page.
  const onBiPage = location.pathname.startsWith("/silo/bi/");
  useEffect(() => {
    if (onBiPage && String(silo ?? "").toUpperCase() !== "BI") (setSilo as (v: BusinessUnit) => void)("BI");
  }, [onBiPage, silo, setSilo]);

  const role = (user as { role?: string } | null)?.role?.toLowerCase();
  const userSilos = (user as { silos?: string[] } | null)?.silos ?? [];
  const validSilos = userSilos.filter(isBusinessUnit);

  const visibleUnits: BusinessUnit[] =
    role === "admin"
      ? ALL_UNITS
      : validSilos.length > 0
        ? validSilos.filter((u) => u !== "SLF")
        : [DEFAULT_BUSINESS_UNIT];

  // Single-silo: static label, no toggle.
  if (visibleUnits.length === 1 && !showKeystone) { // BF_PORTAL_v850_KS_CRM
    const onlyUnit = visibleUnits[0] as BusinessUnit;
    return (
      <span
        style={{
          fontSize: 12,
          color: "var(--ui-text-muted)",
          fontWeight: 600,
        }}
      >
        {unitLabels[onlyUnit].full}
      </span>
    );
  }

  const selectedValue = (onBiPage ? "BI" : ((silo as string | null | undefined) ?? "BF").toUpperCase()) as BusinessUnit;

  return (
    <div
      role="group"
      aria-label="Active silo"
      style={{
        display: "inline-flex",
        gap: 4,
        padding: 2,
        background: "rgba(0,0,0,0.03)",
        borderRadius: 8,
      }}
    >
      {visibleUnits.map((unit) => {
        const isActive = !onKeystone && unit === selectedValue; // BF_PORTAL_v849_KS_SILO
        const accent = unitAccents[unit];
        const label = unitLabels[unit];
        return (
          <button
            key={unit}
            type="button"
            onClick={() => {
              // BF_PORTAL_BLOCK_v200_LIVE_TEST_FIXES_v1
              const next = normalizeBusinessUnit(unit);
              (setSilo as (v: BusinessUnit) => void)(next);
              if (next !== selectedValue || onKeystone) navigate(SILO_HOME[next] ?? "/portal"); // BF_PORTAL_v849_KS_SILO
            }}
            aria-pressed={isActive}
            title={label.full}
            style={{
              minHeight: 36,
              minWidth: 80,
              padding: "6px 14px",
              fontSize: 12,
              fontWeight: isActive ? 700 : 500,
              lineHeight: "20px",
              color: isActive ? accent : "var(--ui-text-muted)",
              background: isActive ? "#ffffff" : "transparent",
              border: isActive
                ? `2px solid ${accent}`
                : "1px solid var(--ui-border)",
              // Compensate for the 1px border so heights stay equal.
              boxSizing: "border-box",
              borderRadius: 6,
              cursor: "pointer",
              transition: "color 0.15s, border-color 0.15s, background 0.15s",
              whiteSpace: "nowrap",
            }}
            onMouseEnter={(event) => {
              if (!isActive) {
                event.currentTarget.style.color = "#0f172a";
                event.currentTarget.style.borderColor = "var(--ui-border)";
              }
            }}
            onMouseLeave={(event) => {
              if (!isActive) {
                event.currentTarget.style.color = "var(--ui-text-muted)";
                event.currentTarget.style.borderColor = "var(--ui-border)";
              }
            }}
          >
            {label.short}
          </button>
        );
      })}
      {/* BF_PORTAL_v849_KS_SILO - Keystone operations (KS-Ops), Admin only */}
      {showKeystone ? (
        <button
          type="button"
          onClick={() => {
            if (!onKeystone) navigate(ksHomeFor(user)); // BF_PORTAL_v850_KS_CRM
          }}
          aria-pressed={onKeystone}
          title="Keystone operations"
          style={{
            minHeight: 36,
            minWidth: 80,
            padding: "6px 14px",
            fontSize: 12,
            fontWeight: onKeystone ? 700 : 500,
            lineHeight: "20px",
            color: onKeystone ? KS_ACCENT : "var(--ui-text-muted)",
            background: onKeystone ? "#ffffff" : "transparent",
            border: onKeystone ? `2px solid ${KS_ACCENT}` : "1px solid var(--ui-border)",
            boxSizing: "border-box",
            borderRadius: 6,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          Keystone
        </button>
      ) : null}
    </div>
  );
};

export default BusinessUnitSelector;
