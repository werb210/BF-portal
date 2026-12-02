// BI_PGI_ALIGNMENT_v56 — 6-tab BI silo nav: Dashboard, Pipeline, CRM, Lender, Marketing, Settings.
// BF_PORTAL_BLOCK_v200_LIVE_TEST_FIXES_v1
import { Navigate, Route, Routes } from "react-router-dom";
// BF_PORTAL_BLOCK_BI_ROUND8_PIPELINE_v1 -- replaced PipelinePage
// with the BI-specific BIPipeline component. The shared
// PipelinePage stays for BF + SLF; BI is now independent.
import BIPipeline from "./pipeline/BIPipeline";
import BICRM from "./crm/BICRM";
import RecentlyDeletedPage from "@/pages/crm/RecentlyDeletedPage"; // BF_PORTAL_BI_HISTORY_RECYCLE_v1
// BF_PORTAL_BLOCK_v207_BI_CONTACT_DETAIL_v1
import BIContactDetailPage from "./crm/contacts/BIContactDetailPage";
// BF_PORTAL_BLOCK_v211_BI_COMPANY_DETAIL_v1
import BICompanyDetailPage from "./crm/companies/BICompanyDetailPage";
import BILender from "./lender/BILender"; // BF_PORTAL_BLOCK_v125_BI_LENDER_APOLLO_PHASE1_v1
import BIFieldReps from "./reps/BIFieldReps"; // BF_PORTAL_BI_FIELD_REPS_v1
import BIReferrerManagement from "./referrer/BIReferrerManagement"; // BF_PORTAL_BLOCK_57R_CAL_DOCS_DELETE_REFERRER_COMMS_v2
import BIDashboard from "./dashboard/BIDashboard";
import BIMarketing from "./marketing/BIMarketing";
import BISettings from "./settings/BISettings";
import LenderDirectoryPage from "@/features/lenderDirectory/LenderDirectoryPage"; // BF_PORTAL_LENDER_DIRECTORY_v1
import PartnersTabs, { BI_PARTNER_TABS } from "@/pages/partners/PartnersTabs"; // BF_PORTAL_SAME_MENU_v1
// BF_PORTAL_BLOCK_BI_SILO_TRIM_v1 -- Marketing tab consolidated into CRM > Outreach (BIMarketing kept on disk for future reuse).
// BF_PORTAL_BLOCK_BI_SILO_TRIM_v1 -- Settings tab removed; sign-in lives in BF silo (design note 7).
import BIApplicationDetail from "./pipeline/BIApplicationDetail";
// biPipelineAdapter import removed -- no longer needed after the
// PipelinePage -> BIPipeline swap. The adapter file stays in case
// any other surface still uses it; if nothing does the file can
// be deleted in a follow-up cleanup block.

export default function BISilo() {
  return (
    <div className="min-h-screen bg-brand-bg bi-root">
      {/* BF_PORTAL_BI_NO_DOUBLE_HEADING_v1 - each BI page has its own heading; the extra "Boreal Insurance — Portal"
          band above it repeated the silo name and pushed every page down. */}
      <main className="w-full px-6 py-6 md:py-8">{/* BF_PORTAL_BI_FULL_WIDTH_v1 - full width like BF */}
        <Routes>
          {/* BF_PORTAL_BLOCK_v200_LIVE_TEST_FIXES_v1 */}
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<BIDashboard />} />
          <Route path="pipeline" element={<BIPipeline />} />
          <Route path="pipeline/:id" element={<BIApplicationDetail />} />
          <Route path="crm" element={<BICRM />} />
          <Route path="crm/recently-deleted" element={<RecentlyDeletedPage apiBase="/api/v1/bi/crm" base="/silo/bi/crm" />} /> {/* BF_PORTAL_BI_HISTORY_RECYCLE_v1 */}
      {/* BF_PORTAL_BLOCK_v207_BI_CONTACT_DETAIL_v1 */}
      <Route path="crm/contacts/:id" element={<BIContactDetailPage />} />
      {/* BF_PORTAL_BLOCK_v211_BI_COMPANY_DETAIL_v1 */}
      <Route path="crm/companies/:id" element={<BICompanyDetailPage />} />
          <Route path="lender" element={<><PartnersTabs tabs={BI_PARTNER_TABS} /><BILender /></>} /> {/* BF_PORTAL_BLOCK_v125_BI_LENDER_APOLLO_PHASE1_v1 */}
          <Route path="referrer" element={<><PartnersTabs tabs={BI_PARTNER_TABS} /><BIReferrerManagement /></>} />
          <Route path="lender-directory" element={<><PartnersTabs tabs={BI_PARTNER_TABS} /><LenderDirectoryPage /></>} /> {/* BF_PORTAL_LENDER_DIRECTORY_v1 - same directory, BI tabs */}
          <Route path="reps" element={<><PartnersTabs tabs={BI_PARTNER_TABS} /><BIFieldReps /></>} /> {/* BF_PORTAL_BI_FIELD_REPS_v1 */}
          {/* BF_PORTAL_BLOCK_BI_SILO_TRIM_v1 -- legacy paths redirect into the consolidated locations */}
          <Route path="marketing" element={<BIMarketing />} />
          {/* BF_PORTAL_SAME_MENU_v1 - Outreach is retired (Marketing > Flows sends); the old link opens the CRM */}
          <Route path="outreach" element={<Navigate to="/silo/bi/crm" replace />} /> {/* BF_PORTAL_BLOCK_v212_OUTREACH_MOUNT_v1 */}
          <Route path="settings" element={<BISettings />} />
        </Routes>
      </main>
    </div>
  );
}
