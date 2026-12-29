// BF_PORTAL_BI_SILO_NAV_v56 — BI silo nav matches its operating model.
// BI staff don't run a sales pipeline (they're insurance underwriters,
// not loan brokers), they don't use staff-side Communications or
// Calendar (those flows live in BF), and they DO need Pipeline +
// Lenders so they can track underwriting workload and the panel of
// insurers they place with. Communications + Calendar removed; Pipeline
// + Lenders added. BF and SLF nav definitions are unchanged.
import FollowUpPrompt from "@/settingsPack/FollowUpPrompt"; // BF_PORTAL_v869_SETTINGS_PACK_TASK_DEFAULTS
import StrongSignInGate from "@/settingsPack/StrongSignInGate"; // BF_PORTAL_v869_SETTINGS_PACK_SECURITY
import { can, usePermissions, usePermissionsBootstrap, type Area } from "@/roles/permissionStore"; // BF_PORTAL_v870_CRM_DATA_MODEL
import { Fragment, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { canSeeKeystone, isKeystonePath, KS_ACCENT, ksNavFor } from "@/silos/ks/ksAccess"; // BF_PORTAL_v849_KS_SILO + BF_PORTAL_v850_KS_CRM
import { useAuth } from "@/auth/AuthContext";
import { useSilo } from "@/hooks/useSilo";
import Topbar from "@/components/layout/Topbar";
import MayaCommandBar from "@/components/maya/MayaCommandBar";
import HeyMayaControl from "@/components/maya/HeyMaya"; // BF_PORTAL_HEY_MAYA_v1
import LiveCallPrompts from "@/components/calls/LiveCallPrompts"; // BF_PORTAL_LIVE_CALL_PROMPTS_v1
import { deliverMaya } from "@/native/portalLauncher"; // BF_PORTAL_HEY_MAYA_v1
// BF_PORTAL_BLOCK_v637_INAPP_MSG_ALERTS_v1
import NotificationToast from "@/components/notifications/NotificationToast";
import { useServerNotifications } from "@/hooks/useServerNotifications";
import { useInboundMessageWatcher } from "@/hooks/useInboundMessageWatcher";
import { useNotificationsStore } from "@/state/notifications.store";
import { usePushRegistration } from "@/hooks/usePushRegistration";
// BF_PORTAL_BLOCK_v640_IPAD_WORKSTATION_v1
// BF_PORTAL_BLOCK_v478_BUILD_STAMP_AND_UPDATE_PROMPT
import UpdatePromptBanner from "@/components/UpdatePromptBanner";
import { buildStampLabel } from "@/lib/buildInfo";


const TOPBAR_HEIGHT = 68;

// BF_PORTAL_v870_CRM_DATA_MODEL - the permission area behind each nav section (by label, as the role filter below is).
// Only people on a custom role can ever lose a section: built-in roles see exactly the nav they saw before.
const NAV_AREA: Record<string, Area> = {
  pipeline: "applications",
  crm: "contacts",
  "active contracts": "applications",
  revenue: "applications", // BF_PORTAL_v878_NAV_REVENUE
  communications: "communications",
  marketing: "marketing",
  outreach: "marketing",
  lenders: "lenders",
  lender: "lenders",
  partners: "lenders", // BF_PORTAL_SAME_MENU_v1
  reports: "reports",
};

type NavItem = { label: string; path: string; roles: string[]; capability?: string; section?: string };

const BF_NAV: NavItem[] = [
  { label: "Dashboard",      path: "/portal",         roles: ["Admin", "Staff", "Ops"] },
  { label: "Pipeline",       path: "/pipeline",        roles: ["Admin", "Staff", "Ops"] },
  { label: "CRM",            path: "/crm/contacts",    roles: ["Admin", "Staff"] },
  // BF_PORTAL_v878_NAV_REVENUE - Active Contracts is a tab inside CRM now; Revenue gathers forecast, commission and contracts.
  { label: "Revenue",        path: "/revenue",         roles: ["Admin", "Staff"] }, // BF_PORTAL_v942_DEALS_AND_PAY - Staff see only their own deals and pay
  { label: "Communications", path: "/communications",  roles: ["Admin", "Staff"] },
  { label: "Calendar",       path: "/calendar",        roles: ["Admin", "Staff", "Ops"] },
  { label: "Marketing",      path: "/marketing",       roles: ["Admin"] },
  { label: "Partners",       path: "/lenders",         roles: ["Admin", "Staff"] }, // BF_PORTAL_SAME_MENU_v1 - lenders and referrers
  { label: "Reports",        path: "/reports",         roles: ["Admin", "Staff", "Ops", "Marketing"] }, // BF_PORTAL_REPORTS_SECTION_v714
  { label: "Settings",       path: "/settings",        roles: ["Admin", "Staff", "Ops", "Marketing"] },
];

// BF_PORTAL_BLOCK_v200_LIVE_TEST_FIXES_v1 — repointed BI nav.
// All entries resolve under the BISilo router mounted at /silo/bi/*.
// Referrer is new in v200.
const BI_NAV: NavItem[] = [
  // BF_PORTAL_SAME_MENU_v1 (2026-11-24) - the same menu as Boreal Financial (no Communications or Calendar: BI has no
  // personal mailboxes). Outreach is retired - Marketing > Flows sends; Lenders, Referrers and Reps are Partners.
  { label: "Dashboard", path: "/silo/bi/dashboard", roles: ["Admin", "Staff", "Ops"] },
  { label: "Pipeline", path: "/silo/bi/pipeline", roles: ["Admin", "Staff", "Ops"] },
  { label: "CRM", path: "/silo/bi/crm", roles: ["Admin", "Staff"] },
  { label: "Marketing", path: "/silo/bi/marketing", roles: ["Admin"] },
  { label: "Partners", path: "/silo/bi/lender", roles: ["Admin", "Staff"] },
  { label: "Reports", path: "/reports", roles: ["Admin", "Staff", "Ops", "Marketing"] }, // BF_PORTAL_REPORTS_SECTION_v714
  { label: "Settings", path: "/silo/bi/settings", roles: ["Admin", "Staff", "Ops", "Marketing"] },
];

// BF_PORTAL_SLF_SINGLE_NAV_v1 - SLF is a read-only mirror of slf-server with
// exactly one screen. The old 7-item nav pointed at BF screens (/portal,
// /crm/contacts, /communications, /lenders, /settings), so every tab but
// Pipeline showed Boreal Financial data while the SLF silo was selected.
const SLF_NAV: NavItem[] = [
  { label: "Pipeline", path: "/pipeline", roles: ["Admin", "Staff", "Ops"] },
];

const SILO_NAV: Record<string, NavItem[]> = { BF: BF_NAV, BI: BI_NAV, SLF: SLF_NAV };

// BF_PORTAL_BLOCK_v_RESKIN_1_ACCENT_FOUNDATION_v1 — accent from the silo-driven
// --accent token (set via data-silo on <html>); BI purple retired.
const SILO_BRAND: Record<string, { label: string; accent: string }> = {
  BF:  { label: "Boreal Financial",    accent: "var(--accent)" },
  BI:  { label: "Boreal Risk Management",    accent: "var(--accent)" },
  SLF: { label: "Site Level Finance",  accent: "var(--accent)" },
};

export default function AppLayout({ children }: { children?: React.ReactNode }) {
  // BF_PORTAL_v823_KEYBOARD - the shortcuts and their help panel are mounted once, in App.tsx (AppRoutes). Mounting
  // them here too ran every shortcut twice and opened two help panels.
  const [mayaOpen, setMayaOpen] = useState(false); // BF_PORTAL_UI_REVIEW_v1 - one line until opened
  // BF_PORTAL_HEY_MAYA_v1 - a "Hey Maya" command opens the panel and runs there; the panel then doesn't start its own listening.
  const [mayaByWake, setMayaByWake] = useState(false);
  const onHeyMaya = (text: string) => {
    setMayaByWake(true);
    setMayaOpen(true);
    if (text.trim()) deliverMaya(text.trim());
  };
  // BF_PORTAL_BLOCK_v637_INAPP_MSG_ALERTS_v1 — global new-message alerts.
  useInboundMessageWatcher();
  useServerNotifications(); // BF_PORTAL_BLOCK_v798_SERVER_NOTIFICATIONS
  const messagesUnread = useNotificationsStore((st) => st.messagesUnread);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { user } = useAuth();
  usePushRegistration(Boolean(user));
  usePermissionsBootstrap(Boolean(user)); // BF_PORTAL_v870_CRM_DATA_MODEL
  const perms = usePermissions(); // BF_PORTAL_v870_CRM_DATA_MODEL
  const { silo } = useSilo();
  const role = (user as { role?: string } | null)?.role ?? "";
  const capabilities = (((user as { capabilities?: string[] } | null)?.capabilities) ?? []) as string[];
  const hasCap = (cap: string) => capabilities.includes(cap);

  const activeSilo = (silo ?? "BF").toUpperCase() as "BF" | "BI" | "SLF";
  // BF_PORTAL_v849_KS_SILO - on /silo/ks/* an Admin sees the Keystone nav; the BF/BI/SLF silo itself is unchanged.
  const location = useLocation();
  const mainRef = useRef<HTMLElement | null>(null);
  useEffect(() => { const m = mainRef.current; if (m) m.scrollTop = 0; try { window.scrollTo(0, 0); } catch { /* jsdom */ } }, [location.pathname]);
  const onKeystone = isKeystonePath(location.pathname) && canSeeKeystone(user); // BF_PORTAL_v850_KS_CRM
  const brand = onKeystone ? { label: "Keystone", accent: KS_ACCENT } : (SILO_BRAND[activeSilo] ?? SILO_BRAND.BF!);
  const roleUpper = role.toUpperCase();
  const isAdmin = roleUpper === "ADMIN";
  const isMarketing = roleUpper === "MARKETING";
  const isStaff = roleUpper === "STAFF";

  // BF_PORTAL_BLOCK_v200_LIVE_TEST_FIXES_v1
  // canSee used to match `path.replace(/^\//,"")` against "lenders" /
  // "marketing". With BI nav now pointing at /silo/bi/lender and
  // /silo/bi/marketing the path-string match silently failed. Switch
  // to label-based role gating so it works regardless of which silo
  // the path lives under.
  const canSee = (item: NavItem) => {
    const label = item.label.toLowerCase();
    if (isAdmin) return true;
    // BF_PORTAL_v885_SETTINGS_ROLES - Revenue is Admin-only. Marketing sees exactly what Staff sees, plus Marketing.
    if (label === "revenue") return false;
    if (isMarketing) return true;
    if (isStaff) return label !== "marketing";
    return false;
  };

  const navItems = onKeystone ? ksNavFor(user) : (SILO_NAV[activeSilo] ?? BF_NAV).filter((item) => { // BF_PORTAL_v849_KS_SILO + BF_PORTAL_v850_KS_CRM
    // BF_PORTAL_v870_CRM_DATA_MODEL - a section the person's custom role cannot view is not shown (the server refuses it).
    const area = NAV_AREA[item.label.toLowerCase()];
    if (area && !can(area, "view", perms)) return false;
    if (activeSilo === "BI" && capabilities.length > 0) {
      if (item.label === "Dashboard") return capabilities.length > 0;
      if (item.label === "CRM") return hasCap("crm:read");
      if (item.label === "Pipeline") return hasCap("pipeline:manage") || hasCap("application:read");
      if (item.label === "Partners") return hasCap("lender:submit") || hasCap("marketing:admin");
      if (item.label === "Marketing") return hasCap("marketing:outreach");
      if (item.label === "Settings") return true;
    }
    if (isAdmin || isMarketing || isStaff) return canSee(item);
    return item.roles.some((r) => r.toLowerCase() === role.toLowerCase());
  });

  const NavContent = () => (
    <nav style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1, overflowY: "auto" }}>
      {navItems.map((item, i) => (
        <Fragment key={item.path}>
        {/* BF_PORTAL_SAME_MENU_v1 - section heading (Keystone: Selling / Running) */}
        {item.section && item.section !== navItems[i - 1]?.section && (
          <div style={{ padding: "12px 12px 4px", fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--ui-text-muted)" }}>{item.section}</div>
        )}
        {!item.section && i > 0 && navItems[i - 1]?.section && <div style={{ height: 10 }} />}
        <NavLink
          to={item.path}
          onClick={() => setMobileNavOpen(false)}
          style={({ isActive }) => ({
            display: "block",
            padding: "9px 12px",
            borderRadius: 8,
            fontSize: 14,
            fontWeight: isActive ? 600 : 400,
            color: isActive ? "#fff" : "var(--ui-text-muted)",
            background: isActive ? brand.accent : "transparent",
            textDecoration: "none",
            transition: "background 0.15s, color 0.15s",
          })}
        >
          {item.label}
          {item.path === "/communications" && messagesUnread > 0 && (
            <span style={{ marginLeft: 8, background: "#ef4444", color: "#fff", borderRadius: 999, fontSize: 11, fontWeight: 700, padding: "1px 7px", minWidth: 18, display: "inline-block", textAlign: "center" }}>
              {messagesUnread}
            </span>
          )}
        </NavLink>
        </Fragment>
      ))}
    </nav>
  );

  return (
    <div style={{ display: "flex", height: "100dvh", overflow: "hidden" }}>
      <NotificationToast />
      <LiveCallPrompts />{/* BF_PORTAL_LIVE_CALL_PROMPTS_v1 */}
      {/* ── Sidebar ── */}
      <aside
        style={{
          width: 220, minWidth: 220,
          background: "var(--ui-surface-strong)",
          borderRight: "1px solid rgba(255,255,255,0.06)",
          display: "flex", flexDirection: "column",
          padding: "20px 12px 0",
          overflowY: "auto",
          boxShadow: "var(--ui-shadow-strong)",
          flexShrink: 0,
        }}
        className="app-sidebar"
      >
        {/* Brand header — mountain logo only (BF_PORTAL_BRAND_LOGO_ONLY_v1) */}
        {/* BF_PORTAL_LOGO_FILL_v378 - Header.png is a 1536x1024 canvas with the
            logo in a small band (about x 260-1115, y 360-610), so at 52px tall
            the logo itself rendered about 12px high inside empty space. Show only
            that band, scaled to the sidebar's width. */}
        <div
          data-testid="sidebar-logo"
          style={{ marginBottom: 24, padding: "0 4px", width: "100%", boxSizing: "border-box" }}
        >
          {/* BF_PORTAL_SILO_LOGO_v1 (Dec 23) - Boreal Risk Management showed the Boreal Financial wordmark: show the
              mountain with the silo's own name instead. */}
          {String(silo).toLowerCase() === "bi" ? (
            <img src="/images/brm_logo.png" alt="Boreal Risk Management" data-testid="sidebar-logo-bi" style={{ width: "100%", height: "auto", display: "block" }} />
          ) : (
          <div style={{ position: "relative", width: "100%", aspectRatio: "855 / 250", overflow: "hidden" }}>
            <img
              src="/images/Header.png"
              alt="Boreal Financial"
              style={{ position: "absolute", width: "179.65%", maxWidth: "none", left: "-30.41%", top: "-144%" }}
            />
          </div>
          )}
        </div>

        <NavContent />

        {/* Maya toggle */}
        <div style={{ borderTop: "1px solid rgba(255,255,255,0.08)", marginTop: 8, flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => { setMayaByWake(false); setMayaOpen((prev) => !prev); }}
            style={{
              width: "100%", display: "flex", alignItems: "center",
              justifyContent: "space-between", padding: "8px 4px",
              background: "none", border: "none",
              color: "var(--ui-text-muted)", fontSize: 12,
              fontWeight: 600, cursor: "pointer", letterSpacing: "0.04em",
            }}
          >
            <span>Ask Maya</span>
            <span>{mayaOpen ? "▼" : "▲"}</span>
          </button>
          <HeyMayaControl userId={user?.id ?? null} onCommand={onHeyMaya} />
          {mayaOpen && (
            <div style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))", flexShrink: 0, display: "flex", flexDirection: "column", minHeight: 0, maxHeight: "46vh", overflowY: "auto" }}>
              <MayaCommandBar autoListen={!mayaByWake} />{/* BF_PORTAL_MAYA_TAP_TO_TALK_v1 */}
            </div>
          )}
        </div>
        {/* BF_PORTAL_BLOCK_v478 - build stamp: which build this browser is running */}
        <div data-testid="build-stamp" style={{ fontSize: 10, color: "var(--ui-text-muted)", opacity: 0.7, padding: "4px 4px max(8px, env(safe-area-inset-bottom))", flexShrink: 0 }}>
          {buildStampLabel()}
        </div>
      </aside>

      {/* ── Main ── */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ position: "sticky", top: 0, zIndex: 30, flexShrink: 0 }}><Topbar onToggleSidebar={() => setMobileNavOpen((prev) => !prev)} /></div>
        {/* BF_PORTAL_UI_REVIEW_v1 - every page opens at the top; room at the bottom so the phone button covers nothing */}
        <main ref={mainRef} style={{ height: `calc(100dvh - ${TOPBAR_HEIGHT}px)`, overflowY: "auto", padding: "24px 24px 96px", background: "var(--bg-primary)" }}>
          <UpdatePromptBanner />{/* BF_PORTAL_BLOCK_v478 - was built but never rendered */}
          <FollowUpPrompt /><StrongSignInGate />{/* BF_PORTAL_v869_SETTINGS_PACK - follow-up prompt, strong sign-in */}
          {children ?? <Outlet />}
        </main>
      </div>

      {/* ── Mobile overlay nav ── */}
      {mobileNavOpen && (
        <div style={{ position: "fixed", inset: 0, zIndex: 50, display: "flex" }}>
          <div style={{ width: 260, background: "var(--ui-surface-strong)", padding: "20px 12px", display: "flex", flexDirection: "column", overflowY: "auto" }}>
            <button onClick={() => setMobileNavOpen(false)} style={{ alignSelf: "flex-end", background: "none", border: "none", color: "var(--ui-text)", fontSize: 22, cursor: "pointer", marginBottom: 16 }}>×</button>
            <NavContent />
          </div>
          <div style={{ flex: 1, background: "rgba(0,0,0,0.5)" }} onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

    </div>
  );
}

// BF_PORTAL_BI_SILO_NAV_v56_APPLAYOUT_ANCHOR
