const BiLendersPage = lazyWithRetry(() => import("@/pages/BiLendersPage"));
// BF_PORTAL_SHORTCUTS_MOUNT_v1 - v640 targeted AppLayout and its anchors
// did not match, so the hook shipped and nothing ever called it. Mount it
// here, inside the Router, which is where navigate() is available.
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useCommandShortcuts } from "@/hooks/useCommandShortcuts"; // BF_PORTAL_IPAD_WIRING_v238
import BiometricLock from "@/native/BiometricLock"; // BF_PORTAL_FACE_ID_v243
import SavedCopyNotice from "@/offline/SavedCopyNotice"; // BF_PORTAL_OFFLINE_READ_CACHE_v252
import OfflineBanner from "@/offline/OfflineBanner"; // BF_PORTAL_OFFLINE_OUTBOX_v251
import ShortcutHelp from "@/components/ShortcutHelp";
// BF_PORTAL_BLOCK_v90_REVERT_LENDER_SPA_v1
import SiloContext from "@/context/SiloContext";
import React, { Suspense, useCallback, useEffect, useState } from "react";
import { lazyWithRetry } from "@/lib/lazyWithRetry"; // BF_PORTAL_LAZY_RETRY_v784
import { QueryClientProvider } from "@tanstack/react-query";
import { Navigate, Route, Routes } from "react-router-dom";
import { roleIn } from "@/auth/roles";
import { usePortalSessionGuard } from "@/auth/portalSessionGuard";
// BF_PORTAL_BLOCK_BI_DIALER_CONSOLIDATION_PHASE2_v1 -- IncomingCallModal
// is dormant after Phase 1 (no event source). Mount removed below; file
// is kept on disk and deleted in Phase 3.
import InstallPromptBanner from "@/components/InstallPromptBanner";
import { IOSInstallBanner } from "@/components/IOSInstallBanner";
import ProtectedRoute from "@/routes/ProtectedRoute";
import RequireRole from "@/components/auth/RequireRole";
import Login from "@/pages/Login";
import Verify from "@/pages/Verify";
const DashboardHome = lazyWithRetry(() => import("@/pages/dashboard/DashboardHome")); // BF_PORTAL_DASHBOARD_BOARD_v730 (replaces DashboardPage on /portal)
const LendersPage = lazyWithRetry(() => import("@/pages/lenders/LendersPage"));
const BfReferrersPage = lazyWithRetry(() => import("@/pages/partners/BfReferrersPage")); // BF_PORTAL_SAME_MENU_v1
import PartnersTabs, { BF_PARTNER_TABS } from "@/pages/partners/PartnersTabs";
const LenderDirectoryPage = lazyWithRetry(() => import("@/features/lenderDirectory/LenderDirectoryPage")); // BF_PORTAL_LENDER_DIRECTORY_v1
// BF_PORTAL_BLOCK_1_27_PIPELINE_SILO_ROUTE
const PipelineRouter = lazyWithRetry(() => import("@/pages/pipeline/PipelineRouter"));
const MayaPage = lazyWithRetry(() => import("@/pages/MayaPage"));
const ApplyPage = lazyWithRetry(() => import("@/pages/ApplyPage"));
const CRMPage = lazyWithRetry(() => import("@/pages/crm/CRMPage"));
const CalendarPage = lazyWithRetry(() => import("@/pages/calendar/CalendarPage"));
const CommunicationsPage = lazyWithRetry(() => import("@/pages/communications/CommunicationsPage"));
const SettingsPage = lazyWithRetry(() => import("@/pages/settings/SettingsPage"));
// BF_PORTAL_AUDIT_EVENTS_v1
const AuditEvents = lazyWithRetry(() => import("@/pages/AuditEvents"));
const MarketingPage = lazyWithRetry(() => import("@/pages/marketing/MarketingPage"));
const TasksPage = lazyWithRetry(() => import("@/pages/tasks/TasksPage")); // BF_PORTAL_TASKS_V1
const BIDashboardPage = lazyWithRetry(() => import("@/pages/bi/BIDashboardPage"));
const BICommissionDashboard = lazyWithRetry(() => import("@/pages/bi/BICommissionDashboard"));
const BIReferrersPage = lazyWithRetry(() => import("@/pages/bi/BIReferrersPage"));
// BF_PORTAL_BLOCK_v213_CANONICAL_BI_PIPELINE_REDIRECT_v1 — import removed;
// /bi/pipeline now redirects and PipelineRouter no longer renders it.
// The orphan component is still exported in case test files reference it.
const Leads = lazyWithRetry(() => import("@/pages/Leads"));
const IssueInboxPage = lazyWithRetry(() => import("@/pages/IssueInboxPage"));
const RevenuePage = lazyWithRetry(() => import("@/pages/revenue/RevenuePage")); // BF_PORTAL_v878_NAV_REVENUE
const ReportsBoard = lazyWithRetry(() => import("@/pages/reports/ReportsBoard")); // BF_PORTAL_REPORTS_SECTION_v714 (replaces the hidden ReportsPage)
import DesktopBridge from "@/desktop/DesktopBridge"; // BF_PORTAL_DESKTOP_ALERTS_v724
const WorkflowEditor = lazyWithRetry(() => import("@/pages/automations/workflow/WorkflowEditor")); // BF_PORTAL_v786_WORKFLOW_BUILDER
const LinkedInCapturePage = lazyWithRetry(() => import("@/pages/linkedin/LinkedInCapturePage")); // BF_PORTAL_LINKEDIN_CAPTURE_v1
// BF_PORTAL_BLOCK_v45_ADMIN_DEAD_ROUTE_REMOVAL_v1
// Five removed admin pages all call /api/admin/* endpoints that do not exist
// on BF-Server (verified: /api/admin/ai-documents, /api/admin/issue-reports,
// /api/admin/website-leads, /api/admin/live-chat-queue,
// /api/admin/conversions all return 404). The pages render empty data
// forever, no error UI, no loading state -- silent broken admin surface.
// Sidebar/nav doesn't link to any of them so the only way to reach them is
// by URL. Removing the imports + Route definitions eliminates the broken
// surface. The page component files stay in src/pages/admin/ as orphans;
// can be deleted in a follow-up cleanup pass.
const GlobalAdmin = lazyWithRetry(() => import("@/pages/GlobalAdmin"));
const LeadsPage = lazyWithRetry(() => import("@/pages/admin/LeadsPage"));
// BF_PORTAL_ADMIN_NAV_ROUTES_v1 - wire previously-dead admin nav pages
const IssueReportsPage = lazyWithRetry(() => import("@/pages/admin/IssueReportsPage"));
const WebsiteLeadsPage = lazyWithRetry(() => import("@/pages/admin/WebsiteLeadsPage"));
const AIKnowledgeBasePage = lazyWithRetry(() => import("@/pages/admin/AIKnowledgeBasePage"));
const LiveChatQueuePage = lazyWithRetry(() => import("@/pages/admin/LiveChatQueuePage"));
const ConversionDashboardPage = lazyWithRetry(() => import("@/pages/admin/ConversionDashboardPage"));
const Operations = lazyWithRetry(() => import("@/pages/admin/Operations"));
const MayaIntelligence = lazyWithRetry(() => import("@/pages/admin/MayaIntelligence"));
const AiLiveChatPage = lazyWithRetry(() => import("@/pages/ai/AiLiveChatPage"));
const CreditReadiness = lazyWithRetry(() => import("@/pages/CreditReadiness"));
const ReferrerPortalLayout = lazyWithRetry(() => import("@/pages/referrer/ReferrerPortalLayout"));
const ReferrerLoginPage = lazyWithRetry(() => import("@/pages/referrer/ReferrerLoginPage"));
const ReferrerSignupPage = lazyWithRetry(() => import("@/pages/referrer/ReferrerSignupPage")); // REFERRER_SIGNUP_UI_v1
const BrokerPortalRoutes = lazyWithRetry(() => import("@/pages/broker/BrokerPortal")); // BF_PORTAL_BROKER_PORTAL_v717
const VendorPortalRoutes = lazyWithRetry(() => import("@/pages/vendor/VendorPortal")); // BF_PORTAL_v867_BROKER_TOOLS_VENDORS
// BF_PORTAL_BLOCK_v200_LIVE_TEST_FIXES_v1
const BISilo = lazyWithRetry(() => import("@/silos/bi/BISilo"));
const KSSilo = lazyWithRetry(() => import("@/silos/ks/KSSilo")); // BF_PORTAL_v849_KS_SILO
const LenderPortalPage = lazyWithRetry(() => import("@/pages/lender/LenderPortalPage"));
const LenderLoginPage = lazyWithRetry(() => import("@/pages/lender/LenderLoginPage"));
import { useAuth } from "@/auth/AuthContext";
import ToastProvider from "@/components/ui/ToastProvider";
import { BusinessUnitProvider } from "@/context/BusinessUnitContext";
import { SiloProvider } from "@/context/SiloContext";
import AppLayout from "@/layouts/AppLayout";
import ErrorBoundary from "@/components/system/ErrorBoundary";
import { applicationDetailElement } from "@/pages/applications/applicationDetailRoute";
import { queryClient } from "@/lib/queryClient";
import { sanitizeOtpFlowStateOnBoot } from "@/auth/otpFlow";
import { getAuthToken } from "@/lib/authToken";
import { refreshO365TokenIfPossible } from "@/lib/o365";

function SessionGuard() {
  usePortalSessionGuard();
  return null;
}

import DialerProvider from "@/dialer/DialerProvider";
// BF_PORTAL_PUSH_NOTIFICATIONS_v1
import PushNotificationsProvider from "@/native/PushNotificationsProvider";
import WidgetSnapshotProvider from "@/native/WidgetSnapshotProvider";
import PortalLauncherProvider from "@/native/PortalLauncherProvider"; // BF_PORTAL_BLOCK_v556
import DialerPanel from "@/dialer/components/DialerPanel";
import FloatingDialerButton from "@/dialer/components/FloatingDialerButton";
import IncomingCallToast from "@/dialer/components/IncomingCallToast";
import NativeCallBanner from "@/dialer/components/NativeCallBanner"; // BF_PORTAL_v817_IPAD_VOIP
import ShareToDealProvider from "@/native/ShareToDealProvider"; // BF_PORTAL_BLOCK_v594
import TeamNotifier from "@/components/team/TeamNotifier"; // BF_PORTAL_TEAM_NOTIFY_v644
import MeetingHost from "@/features/teamsMeetings/MeetingHost"; // BF_PORTAL_FLOATING_MEETING_v1

// VoiceBootstrap removed in v225. The in-portal Twilio Voice SDK dialer
// was ripped in v224; the no-op bootstrap stub had no remaining purpose.
// A future dialer should hang a new component here under a clear spec.

function HumanOnly({children}: {children: React.ReactNode}) {
  return React.useContext(SiloContext)?.silo === "bi" ? <p role="alert">BI communications require a human. Use Outreach for follow-up.</p> : <>{children}</>;
}
function AppShell() {
  return (
    <>
      <SessionGuard />
      <DialerProvider />
      <DesktopBridge />{/* BF_PORTAL_DESKTOP_ALERTS_v724 */}
      <PushNotificationsProvider />
      <WidgetSnapshotProvider />{/* BF_PORTAL_WIDGET_SNAPSHOT_v13 */}
      <PortalLauncherProvider />{/* BF_PORTAL_BLOCK_v556 */}
      <ShareToDealProvider />{/* BF_PORTAL_BLOCK_v594 */}
      <TeamNotifier />{/* BF_PORTAL_TEAM_NOTIFY_v644 */}
      <DialerPanel />
      <FloatingDialerButton />
      <IncomingCallToast />
      <MeetingHost />{/* BF_PORTAL_FLOATING_MEETING_v1 */}
      <NativeCallBanner />{/* BF_PORTAL_v817_IPAD_VOIP */}
      {/* BF_PORTAL_BLOCK_BI_DIALER_CONSOLIDATION_PHASE2_v1 --
          <IncomingCallModal /> removed. IncomingCallOverlay below
          is the single inbound UI. */}
      <AppLayout />
    </>
  );
}

function AuthenticatedShell() {
  return <AppShell />;
}

const FloatingChat = lazyWithRetry(() => import("./components/FloatingChat"));

const AppRoutes = () => {
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  const openShortcutHelp = useCallback(() => setShortcutHelpOpen(true), []);
  useKeyboardShortcuts(openShortcutHelp);
  useCommandShortcuts(); // BF_PORTAL_IPAD_WIRING_v238

  const token = getAuthToken();

  useEffect(() => {
    sanitizeOtpFlowStateOnBoot();
    void refreshO365TokenIfPossible();
    // BF_PORTAL_BLOCK_v323_O365_PERIODIC_REFRESH_APP_LEVEL_v1
    // Pre-fix the 30-min periodic /o365-refresh tick lived inside
    // ProfileSettings.tsx (around line 322) — so it only fired while
    // the user was viewing /settings. Navigate anywhere else and the
    // setInterval cleanup ran, the timer stopped, and the stored access
    // token expired (~1h) without ever being renewed. Move the timer
    // to AppRoutes which stays mounted for the entire authed session,
    // so refresh runs continuously regardless of which page the user
    // is viewing. The 30-min cadence is well below the ~1h Microsoft
    // access-token lifetime; refreshO365TokenIfPossible internally
    // checks /o365-status first and only POSTs /o365-refresh when the
    // server reports a refreshable token, so the call is a no-op for
    // staff who never connected O365 in the first place.
    const id = window.setInterval(() => {
      void refreshO365TokenIfPossible();
    }, 30 * 60 * 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <>
      <BiometricLock />{/* BF_PORTAL_FACE_ID_v243 */}
      <SavedCopyNotice />{/* BF_PORTAL_OFFLINE_READ_CACHE_v252 */}
      <OfflineBanner />{/* BF_PORTAL_OFFLINE_OUTBOX_v251 */}
      <InstallPromptBanner />
      <IOSInstallBanner />
      {/* BF_PORTAL_AUDIT2_v778 - pages load on demand (the whole portal was one 2.9 MB download). */}
      <Suspense fallback={<div data-testid="route-loading" style={{ padding: 24 }}>Loading…</div>}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/verify" element={<Verify />} />
        <Route path="/referrer/signup" element={<ReferrerSignupPage />} />{/* REFERRER_SIGNUP_UI_v1 */}
        <Route path="/referrer/login" element={<ReferrerLoginPage />} />
        <Route path="/referrer/*" element={<ReferrerPortalLayout />} />
        <Route path="/broker/*" element={<BrokerPortalRoutes />} />
        <Route path="/vendor/*" element={<VendorPortalRoutes />} />{/* BF_PORTAL_v867_BROKER_TOOLS_VENDORS */}
        <Route path="/lender-portal/login" element={<LenderLoginPage />} />
        {/* LENDER_PORTAL_ONE_PAGE_v1 - single page; legacy paths redirect */}
        <Route path="/lender-portal" element={<LenderPortalPage />} />
        <Route path="/lender-portal/profile" element={<Navigate to="/lender-portal" replace />} />
        <Route path="/lender-portal/deals" element={<Navigate to="/lender-portal" replace />} />
        <Route path="/lender-portal/deals/:id" element={<Navigate to="/lender-portal" replace />} />
        <Route path="/lender-portal/products" element={<Navigate to="/lender-portal" replace />} />
        {/* BF_PORTAL_v786_WORKFLOW_BUILDER - full-screen workflow editor (no app shell) */}
        <Route path="/automations/:id" element={token ? <ProtectedRoute><RequireRole roles={["Admin", "Marketing", "Staff"]}><WorkflowEditor /></RequireRole></ProtectedRoute> : <Navigate to="/login" replace />} /> {/* BF_PORTAL_v787_BUILDER_FIXES - Staff open it read-only */}
        <Route path="/linkedin-capture" element={token ? <ProtectedRoute><LinkedInCapturePage /></ProtectedRoute> : <Navigate to="/login" replace />} /> {/* BF_PORTAL_LINKEDIN_CAPTURE_v1 - the Save to Boreal CRM window (no app shell) */}
        <Route element={token ? <AuthenticatedShell /> : <Navigate to="/login" replace />}>
          <Route path="/" element={<Navigate to="/portal" replace />} />
        <Route path="/applications" element={<Navigate to="/pipeline" replace />} />
        <Route path="/crm/*" element={<ProtectedRoute><RequireRole roles={["Admin", "Staff", "Marketing"]}><CRMPage /></RequireRole></ProtectedRoute>} />
        <Route path="/calendar" element={<ProtectedRoute><CalendarPage /></ProtectedRoute>} />
        <Route path="/tasks" element={<ProtectedRoute><TasksPage /></ProtectedRoute>} /> {/* BF_PORTAL_TASKS_V1 */}
        <Route path="/communications/*" element={<ProtectedRoute><RequireRole roles={["Admin", "Staff", "Marketing"]}><CommunicationsPage /></RequireRole></ProtectedRoute>} />
        {/* BF_PORTAL_AUDIT_EVENTS_v1 - admin-only: the log names who did what. */}
        <Route path="/audit" element={<ProtectedRoute><RequireRole roles={["Admin"]}><AuditEvents /></RequireRole></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
        <Route path="/settings/:tab" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
        <Route path="/marketing/*" element={<ProtectedRoute><RequireRole roles={["Admin", "Marketing"]}><MarketingPage /></RequireRole></ProtectedRoute>} />
        <Route path="/portal/*" element={<ProtectedRoute><DashboardHome /></ProtectedRoute>} />
        <Route path="/dashboard" element={<Navigate to="/portal" replace />} />
        <Route
          path="/pipeline"
          element={
            <ProtectedRoute>
              <RequireRole roles={["Admin", "Staff", "Marketing", "Ops"]}>
                {/* BF_PORTAL_BLOCK_1_27_PIPELINE_SILO_ROUTE — picks BI vs BF page based on active silo */}
                <PipelineRouter />
              </RequireRole>
            </ProtectedRoute>
          }
        />
        <Route path="/applications/:id/*" element={<ProtectedRoute>{applicationDetailElement}</ProtectedRoute>} />
        {/* BF_PORTAL_BLOCK_v91_BI_LENDERS_PAGE_v1 */}
        <Route path="/bi-lenders" element={<ProtectedRoute><BiLendersPage /></ProtectedRoute>} />
        <Route path="/lenders/*" element={<ProtectedRoute><LendersPage /></ProtectedRoute>} />
        <Route path="/partners" element={<Navigate to="/lenders" replace />} />{/* BF_PORTAL_SAME_MENU_v1 */}
        <Route path="/partners/referrers" element={<ProtectedRoute><BfReferrersPage /></ProtectedRoute>} />
        <Route path="/lender-directory" element={<ProtectedRoute><PartnersTabs tabs={BF_PARTNER_TABS} /><LenderDirectoryPage /></ProtectedRoute>} />
        <Route path="/broker-imports" element={<Navigate to="/marketing?tab=referrers&sub=brokers" replace />} /> {/* BF_PORTAL_PARTNERS_TABS_v720 - Broker Files lives in Marketing > Referrers > Brokers */}
        <Route path="/settings/broker-files" element={<Navigate to="/marketing?tab=referrers&sub=brokers" replace />} />
        <Route path="/library" element={<Navigate to="/settings/content?section=library" replace />} /> {/* BF_PORTAL_LIBRARY_IN_SETTINGS_v764, BF_PORTAL_v864_CONTENT_TAB - Settings > Content > Library */}
        <Route path="/revenue" element={<ProtectedRoute><RequireRole roles={["Admin", "Staff"]}><RevenuePage /></RequireRole></ProtectedRoute>} /> {/* BF_PORTAL_v878_NAV_REVENUE */}
        <Route path="/reports" element={<ProtectedRoute><RequireRole roles={["Admin", "Staff", "Marketing", "Ops"]}><div style={{ padding: 16 }}><h1 style={{ fontSize: 20, margin: "0 0 12px", color: "var(--ui-text)" }}>Reports</h1><ReportsBoard /></div></RequireRole></ProtectedRoute>} /> {/* BF_PORTAL_REPORTS_SECTION_v714 */}
        <Route path="/maya" element={<ProtectedRoute><HumanOnly><MayaPage /></HumanOnly></ProtectedRoute>} />
        <Route
          path="/bi"
          element={
            <ProtectedRoute>
              <RequireRole roles={["Admin", "Staff", "Marketing"]}>
                <BIDashboardPage />
              </RequireRole>
            </ProtectedRoute>
          }
        />
        {/* BF_PORTAL_BLOCK_v213_CANONICAL_BI_PIPELINE_REDIRECT_v1 — orphan /bi/pipeline redirects to canonical */}
        <Route path="/bi/pipeline" element={<Navigate to="/silo/bi/pipeline" replace />} />
        <Route
          path="/bi/commissions"
          element={
            <ProtectedRoute>
              <RequireRole roles={["Admin", "Staff", "Marketing"]}>
                <BICommissionDashboard />
              </RequireRole>
            </ProtectedRoute>
          }
        />
        <Route
          path="/bi/referrers"
          element={
            <ProtectedRoute>
              <RequireRole roles={["Admin", "Staff", "Marketing"]}>
                <BIReferrersPage />
              </RequireRole>
            </ProtectedRoute>
          }
        />
        {/* BF_PORTAL_BLOCK_v200_LIVE_TEST_FIXES_v1 — mount BI silo shell.
            BISilo has its own nested router (dashboard/pipeline/crm/lender/
            referrer/marketing/settings). Without this route the v200 BI nav
            links all 404. */}
        <Route
          path="/silo/bi/*"
          element={
            <ProtectedRoute>
              <RequireRole roles={["Admin", "Staff", "Marketing", "Ops"]}>
                <BISilo />
              </RequireRole>
            </ProtectedRoute>
          }
        />
        {/* BF_PORTAL_v849_KS_SILO - Keystone operations silo: Admin only, talks only to KS-Ops.
            BF_PORTAL_v850_KS_CRM - plus the Keystone CRM (/silo/ks/crm/*, BF-Server with X-Silo KS) for Admins and for staff whose
            silo access includes KS; KSSilo keeps the operations screens Admin only. */}
        <Route
          path="/silo/ks/*"
          element={
            <ProtectedRoute>
              <RequireRole roles={["Admin", "Staff", "Marketing"]}>
                <KSSilo />
              </RequireRole>
            </ProtectedRoute>
          }
        />
        <Route path="/apply" element={<ApplyPage />} />
        <Route path="/leads" element={<ProtectedRoute><RequireRole roles={["Admin", "Staff", "Marketing"]}><Leads /></RequireRole></ProtectedRoute>} />
        <Route path="/issues" element={<ProtectedRoute><RequireRole roles={["Admin", "Staff", "Marketing"]}><IssueInboxPage /></RequireRole></ProtectedRoute>} />
        {/* BF_PORTAL_DEAD_PAGES_v781 - /chat, /ai-chat and /ai-comms removed: in no menu, and they called server addresses that do not exist. */}
        <Route path="/admin/automations" element={<Navigate to="/settings/content?section=automations" replace />} /> {/* BF_PORTAL_AUTOMATIONS_UI_v1, BF_PORTAL_v864_CONTENT_TAB - Settings > Content > Automations */}
        {/* BF_PORTAL_BLOCK_v45_ADMIN_DEAD_ROUTE_REMOVAL_v1 -- five routes
            removed here (/admin/ai-knowledge, /admin/issue-reports,
            /admin/website-leads, /admin/live-chat, /admin/conversions)
            because their pages call /api/admin/* endpoints that don't
            exist on BF-Server. See import block comment above. */}
        <Route path="/admin/support" element={<ProtectedRoute><RequireRole roles={["Admin"]}><GlobalAdmin /></RequireRole></ProtectedRoute>} />
        <Route path="/admin/leads" element={<ProtectedRoute><RequireRole roles={["Admin"]}><LeadsPage /></RequireRole></ProtectedRoute>} />
        {/* BF_PORTAL_ADMIN_NAV_ROUTES_v1 */}
        <Route path="/admin/issue-reports" element={<ProtectedRoute><RequireRole roles={["Admin"]}><IssueReportsPage /></RequireRole></ProtectedRoute>} />
        <Route path="/admin/website-leads" element={<ProtectedRoute><RequireRole roles={["Admin"]}><WebsiteLeadsPage /></RequireRole></ProtectedRoute>} />
        <Route path="/admin/ai-knowledge" element={<ProtectedRoute><RequireRole roles={["Admin"]}><AIKnowledgeBasePage /></RequireRole></ProtectedRoute>} />
        <Route path="/admin/live-chat" element={<ProtectedRoute><RequireRole roles={["Admin"]}><LiveChatQueuePage /></RequireRole></ProtectedRoute>} />
        <Route path="/admin/conversions" element={<ProtectedRoute><RequireRole roles={["Admin"]}><ConversionDashboardPage /></RequireRole></ProtectedRoute>} />
        <Route path="/admin/operations" element={<ProtectedRoute><RequireRole roles={["Admin"]}><Operations /></RequireRole></ProtectedRoute>} />
        <Route path="/admin/maya" element={<ProtectedRoute><RequireRole roles={["Admin"]}><MayaIntelligence /></RequireRole></ProtectedRoute>} />
        <Route path="/portal/ai" element={<ProtectedRoute><RequireRole roles={["Admin", "Staff", "Marketing"]}><HumanOnly><AiLiveChatPage /></HumanOnly></RequireRole></ProtectedRoute>} />
        <Route path="/continuations" element={<ProtectedRoute><RequireRole roles={["Admin", "Staff", "Marketing"]}><CreditReadiness /></RequireRole></ProtectedRoute>} />
        </Route>
      </Routes>
      </Suspense>
      <ShortcutHelp open={shortcutHelpOpen} onClose={() => setShortcutHelpOpen(false)} />
    </>
  );
};

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BusinessUnitProvider>
        <SiloProvider>
          <ToastProvider>
            <ErrorBoundary>
              <AppRoutes />
            </ErrorBoundary>
            <Suspense fallback={null}>
              <FloatingChat />
            </Suspense>
          </ToastProvider>
        </SiloProvider>
      </BusinessUnitProvider>
    </QueryClientProvider>
  );
}
