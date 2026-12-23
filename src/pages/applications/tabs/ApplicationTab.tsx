import { formatPhone } from "@/utils/format";
// BF_PORTAL_BLOCK_v174_APPLICATION_TAB_SEMANTIC_GROUPS_v1
// BF_PORTAL_BLOCK_v175_CALL_CLIENT_BUTTON_v1
// BF_PORTAL_BLOCK_v176_APPLICATION_TAB_FIELD_COVERAGE_v1
// Application tab — semantic groups, full field coverage. Reads the flat
// /api/applications/:id/details shape: {overview, businessDetails,
// applicantDetails, owners, financialProfile, fundingRequest, rawPayload}.
//
// v176 adds:
//   - "Financial Profile" section surfacing the 11 fp.* fields v174 dropped
//     (industry, lookingFor, salesHistory/yearsInBusiness, arBalance,
//     fixedAssets, accountsReceivable, availableCollateral, revenueLast12Months,
//     businessLocation, fundingAmount, plus revenue copies)
//   - Cross-section reads: Industry pulls from fp.industry as fallback,
//     Entity Type from business.businessStructure, Time-in-Business from
//     fp.yearsInBusiness, Applicant home address from applicant.street.
//   - DBA detection: shows business.companyName / businessName when distinct
//     from legalName (the wizard sometimes stamps the same value to all three).
//   - Partner detection: flat applicant.partner* keys + hasMultipleOwners gate
//     (the wizard does NOT nest partner — submitNormalize.ts uses flat fields).
//   - Ownership % for the applicant.
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom"; // BF_PORTAL_APPLICANT_CRM_LINK_v1
import { fetchTaskStatus, type TaskStatus } from "@/api/applicationTasks";
import { getFormResponse, type PortalFormResponse } from "@/api/formResponses";
import { formatMoneyOrRange } from "@/utils/moneyRange"; // BF_PORTAL_BLOCK_v864_MONEY_RANGE
import { api } from "@/api"; // BF_PORTAL_BLOCK_v817_REMIND_CLIENT
import ProductQuestionsPanel from "@/pages/applications/tabs/ProductQuestionsPanel"; // BF_PORTAL_PRODUCT_QUESTIONS_v292
import { APPLICANT_NAME_MISSING_NOTE, applicantNameMissing, applicantNameMissingMessage } from "./applicantName"; // BF_PORTAL_v851_APPLICANT_NAME
import { SigningNotifyCard, readSigningNotify, type SigningNotify } from "./signingNotify"; // BF_PORTAL_v857_SIGNING_NOTIFY

type AnyRecord = Record<string, any>;
import CustomFieldsPanel from "@/crmFields/CustomFieldsPanel"; // BF_PORTAL_v870_CRM_DATA_MODEL
import PipelineMover from "@/pipelines/PipelineMover"; // BF_PORTAL_v870_CRM_DATA_MODEL
import { maskSin } from "@/lib/sensitive";
import { confirmAction } from "@/lib/confirmAction";

type Props = { application: AnyRecord | null };

function asObject(v: unknown): AnyRecord {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as AnyRecord) : {};
}

function pickPartner(...sources: any[]): AnyRecord | null {
  for (const s of sources) {
    if (s && typeof s === "object" && !Array.isArray(s)) {
      const obj = s as AnyRecord;
      if (Object.values(obj).some((v) => v !== null && v !== undefined && v !== "")) {
        return obj;
      }
    }
  }
  return null;
}

// Read the flat partner shape the wizard actually emits
// (applicant.partnerFirstName, applicant.partnerLastName, ...).
function readFlatPartner(applicant: AnyRecord, fdApplicant: AnyRecord): AnyRecord | null {
  const get = (key: string) => applicant[key] ?? fdApplicant[key];
  const flat: AnyRecord = {
    firstName: get("partnerFirstName"),
    lastName: get("partnerLastName"),
    email: get("partnerEmail"),
    phone: get("partnerPhone"),
    dateOfBirth: get("partnerDob") ?? get("partnerDateOfBirth"),
    ssn: get("partnerSsn") ?? get("partnerSin"),
    ownership: get("partnerOwnership") ?? get("partnerOwnershipPercent"),
    title: get("partnerTitle"),
    address: get("partnerAddress") ?? get("partnerStreet"),
    city: get("partnerCity"),
    state: get("partnerState") ?? get("partnerProvince"),
    zip: get("partnerZip") ?? get("partnerPostalCode"),
    creditScore: get("partnerCreditScore"),
  };
  const hasAny = Object.values(flat).some((v) => v !== null && v !== undefined && v !== "");
  return hasAny ? flat : null;
}

// BF_PORTAL_BLOCK_v_SIGNING_INDICATOR_v1 — staff-facing signing-state chip in the
// application header, driven by the server's derived /details `signing.status`:
//   signed | started (SignNow group minted) | ready (lender finalized, awaiting) | not_started.
// v884: every chip reads at 7:1 or better (the grey "not started" chip used muted text on a muted surface).
const SIGNING_FALLBACK = { label: "Sign: not started", bg: "var(--ui-surface-muted)", fg: "var(--ui-text)" };
export function signingBadgeView(status?: string): { label: string; bg: string; fg: string } {
  const map: Record<string, { label: string; bg: string; fg: string }> = {
    signed: { label: "Signed", bg: "#dcfce7", fg: "#14532d" },
    started: { label: "Signing started", bg: "#fef3c7", fg: "#78350f" },
    ready: { label: "Ready to sign", bg: "#e0e7ff", fg: "#312e81" },
    not_started: SIGNING_FALLBACK,
  };
  return map[String(status ?? "not_started")] ?? SIGNING_FALLBACK;
}

function SigningBadge({ status }: { status?: string }) {
  const v = signingBadgeView(status);
  return (
    <span
      data-testid="signing-badge"
      data-status={String(status ?? "not_started")}
      style={{ background: v.bg, color: v.fg, border: "1px solid rgba(15, 23, 42, 0.18)", borderRadius: 999, padding: "4px 12px", fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em", whiteSpace: "nowrap" }}
    >
      {v.label}
    </span>
  );
}

// BF_PORTAL_BLOCK_v_SIGNING_RESEND_v1 — human label for the server's signing block reason.
function signingReasonLabel(reason?: string): string {
  switch (String(reason ?? "")) {
    case "collateral_incomplete": return "Collateral & Facility incomplete";
    case "lender_not_finalized": return "No lender finalized yet";
    case "sba_use_sba_signing": return "SBA file - send it from the SBA Signing tab"; // BF_PORTAL_SBA_BANNER_v766
    // BF_PORTAL_SBA_ONE_BUTTON_v771
    case "sba_forms_incomplete": return "Client has not finished the SBA forms in their portal yet";
    case "no_envelopes_created": return "SignNow did not create the signing - check each owner has an email address";
    case "docs_not_accepted": return "Documents not all accepted";
    case "tasks_incomplete": return "Client tasks not all complete";
    case "signing_unavailable": return "Signing service unavailable";
    case "applicant_name_missing": return "Add the applicant's name first"; // BF_PORTAL_v851_APPLICANT_NAME
    case "signed": return "Already signed";
    case "started": return "Signing in progress";
    case "ready": return "Ready to send";
    default: return reason ? String(reason).replace(/_/g, " ") : "Not ready";
  }
}

export default function ApplicationTab({ application }: Props) {
  // BF_PORTAL_BLOCK_v784_TASK_CHECKLIST — client task completion for staff.
  const v784_appId = application ? String((application as any).id ?? "") : "";
  const [v784_tasks, v784_setTasks] = useState<TaskStatus | null>(null);
  const [v784_err, v784_setErr] = useState<string | null>(null);
  // BF_PORTAL_BLOCK_v_FORM_VIEW_v1 — staff can expand a completed form task to read
  // exactly what the client submitted (the data was only ever a green checkmark).
  const [v_openForm, v_setOpenForm] = useState<string | null>(null);
  const [v_formData, v_setFormData] = useState<Record<string, PortalFormResponse | null>>({});
  const [v_formLoading, v_setFormLoading] = useState<string | null>(null);
  // BF_PORTAL_ACCOUNTANT_ON_CARD_v1 - the accountant the client named at Step 5 was saved but shown nowhere.
  const [v_cpa, v_setCpa] = useState<Record<string, unknown> | null>(null);
  useEffect(() => {
    if (!v784_appId) return;
    let live = true;
    void getFormResponse(v784_appId, "professional_advisors").then((r) => {
      const cpa = (r?.data as any)?.advisors?.cpa;
      if (live) v_setCpa(cpa && typeof cpa === "object" ? (cpa as Record<string, unknown>) : null);
    });
    return () => { live = false; };
  }, [v784_appId]);
  const V_FORM_DOCTYPES: Record<string, string> = {
    debt: "debt_stack", networth: "net_worth_statement", equipment: "equipment_list",
    realestate: "real_estate_collateral_disclosure", cra: "cra_view_only_authorization",
    advisors: "professional_advisors", flinks: "flinks_banking",
  };
  // BF_PORTAL_BLOCK_v_FORM_LABELS_v1 — turn raw JSON key paths into readable labels:
  // "properties[1].mortgage_balance" -> "Properties #1 — Mortgage Balance".
  const v_humanize = (raw: string): string => {
    const titled = (s: string) => s.replace(/[_-]+/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .split(" ").filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
    return raw.split(".").map((seg) => {
      const m = seg.match(/^(.*?)\[(\d+)\]$/);
      if (m) return `${titled(m[1] || "")} #${m[2]}`.trim();
      return titled(seg);
    }).filter(Boolean).join(" — ");
  };
  const v_flatten = (val: unknown, prefix = ""): Array<[string, string]> => {
    const out: Array<[string, string]> = [];
    const lbl = (k: string) => (prefix ? `${prefix}.${k}` : k);
    if (Array.isArray(val)) val.forEach((v, i) => out.push(...v_flatten(v, `${prefix}[${i + 1}]`)));
    else if (val && typeof val === "object") for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v && typeof v === "object") out.push(...v_flatten(v, lbl(k)));
      else out.push([lbl(k), v === null || v === undefined ? "" : String(v)]);
    } else out.push([prefix || "value", val === null || val === undefined ? "" : String(val)]);
    return out;
  };
  const v_toggleForm = (key: string) => {
    const docType = V_FORM_DOCTYPES[key];
    if (!docType) return;
    if (v_openForm === key) { v_setOpenForm(null); return; }
    v_setOpenForm(key);
    if (!(key in v_formData)) {
      v_setFormLoading(key);
      getFormResponse(applicationId, docType)
        .then((r) => v_setFormData((p) => ({ ...p, [key]: r })))
        .catch(() => v_setFormData((p) => ({ ...p, [key]: null })))
        .finally(() => v_setFormLoading(null));
    }
  };
  const [v817_sending, v817_setSending] = useState(false);
  const [v817_note, v817_setNote] = useState<string | null>(null);
  const [v_sign, v_setSign] = useState<{ reason: string; canSend: boolean; isSba?: boolean } | null>(null);
  const [v_signBusy, v_setSignBusy] = useState(false);
  const [v_signNote, v_setSignNote] = useState<string | null>(null);
  const [v_resetBusy, v_setResetBusy] = useState(false); // BF_PORTAL_RESET_SIGNING_v1
  const [v860_markBusy, v860_setMarkBusy] = useState(false); // BF_PORTAL_v860_MARK_SIGNED
  const [v860_marked, v860_setMarked] = useState(false); // BF_PORTAL_v860_MARK_SIGNED
  const [v851_nameError, v851_setNameError] = useState<string | null>(null); // BF_PORTAL_v851_APPLICANT_NAME
  const [v857_notify, v857_setNotify] = useState<SigningNotify | null>(null); // BF_PORTAL_v857_SIGNING_NOTIFY
  useEffect(() => {
    if (!v784_appId) return;
    let active = true;
    v784_setTasks(null);
    v784_setErr(null);
    v817_setSending(false);
    v817_setNote(null);
    fetchTaskStatus(v784_appId)
      .then((d) => { if (active) v784_setTasks(d); })
      .catch(() => { if (active) v784_setErr("Could not load task status."); });
    return () => { active = false; };
  }, [v784_appId]);

  useEffect(() => {
    if (!v784_appId) return;
    let active = true;
    api
      .get<{ data?: { reason?: string; canSend?: boolean } } & { reason?: string; canSend?: boolean }>(
        `/api/applications/${encodeURIComponent(v784_appId)}/signing-readiness`,
      )
      .then((r) => {
        if (!active) return;
        const d = ((r as any)?.data ?? r) as { reason?: string; canSend?: boolean; isSba?: boolean };
        v_setSign({ reason: String(d?.reason ?? "unknown"), canSend: Boolean(d?.canSend), isSba: Boolean(d?.isSba) });
        v857_setNotify((prev) => prev ?? readSigningNotify((d as { signing?: { notify?: unknown } })?.signing?.notify)); // BF_PORTAL_v857_SIGNING_NOTIFY
      })
      .catch(() => { /* non-fatal */ });
    return () => { active = false; };
  }, [v784_appId, v_signNote]);

  // BF_PORTAL_PARTNER_CRM_LINK_v1 - resolve contact ids by role for this application.
  const [appContactIds, setAppContactIds] = useState<{ applicant?: string; partner?: string }>({});
  useEffect(() => {
    if (!v784_appId) {
      setAppContactIds({});
      return;
    }
    let alive = true;
    api
      .get<unknown>(`/api/applications/${encodeURIComponent(v784_appId)}/contacts`)
      .then((r) => {
        if (!alive) return;
        const body = ((r as { data?: unknown })?.data ?? r) as
          | Array<{ contact_id?: string; role?: string }>
          | { data?: Array<{ contact_id?: string; role?: string }> };
        const rows = Array.isArray(body) ? body : (body?.data ?? []);
        const next: { applicant?: string; partner?: string } = {};
        for (const row of rows) {
          const role = String(row?.role ?? "").toLowerCase();
          const cid = row?.contact_id ? String(row.contact_id) : "";
          if (!cid) continue;
          if (role === "applicant" && !next.applicant) next.applicant = cid;
          if (role === "partner" && !next.partner) next.partner = cid;
        }
        setAppContactIds(next);
      })
      .catch(() => { if (alive) setAppContactIds({}); });
    return () => { alive = false; };
  }, [v784_appId]);
  // BF_PORTAL_RESET_SIGNING_v1 - clear a wedged SignNow session so a fresh "Send for signing"
  // can run. Calls the admin reset route; refuses server-side on already-signed apps.
  async function v_resetSigning() {
    if (v_resetBusy || !v784_appId) return;
    if (!(await confirmAction("Reset the signing session? This clears the current SignNow session so you can Send for signing again. It does not affect an already-signed application."))) return;
    v_setResetBusy(true);
    try {
      await api(`/api/admin/applications/${encodeURIComponent(v784_appId)}/reset-signing`, { method: "POST" });
      v_setSignNote("Signing session reset. Click Send for signing to start fresh.");
    } catch (e: unknown) {
      v_setSignNote(e instanceof Error ? e.message : "Reset failed.");
    } finally {
      v_setResetBusy(false);
    }
  }
  // BF_PORTAL_v860_MARK_SIGNED - when every signer has signed in SignNow but the signed event never
  // reached the server, an Admin files the application as signed, which sends the lender package.
  async function v860_markSigned() {
    if (v860_markBusy || !v784_appId) return;
    if (!(await confirmAction("Mark this application as signed? Only do this when every signer has finished signing. It files the signed application and sends the lender package to the lenders you picked."))) return;
    v860_setMarkBusy(true);
    try {
      const r = await api(`/api/admin/applications/${encodeURIComponent(v784_appId)}/mark-signed`, { method: "POST" });
      const d = ((r as any)?.data ?? r) as { ok?: boolean; finalized?: boolean };
      v860_setMarked(true);
      v_setSignNote(d?.finalized === false ? "Already marked as signed. The lender package was sent earlier." : "Marked as signed. The lender package is on its way to the lenders you picked.");
    } catch (e: unknown) {
      v_setSignNote(`Could not mark as signed: ${e instanceof Error ? e.message : "try again"}`);
    } finally {
      v860_setMarkBusy(false);
    }
  }
  async function v_resendSigning(again = false) {
    if (v_signBusy || !v784_appId) return;
    // BF_PORTAL_SBA_SIGN_AGAIN_v775 - signing again replaces every owner's signed set.
    if (again && typeof window !== "undefined" && !(await confirmAction("Every owner signs the application and SBA forms again. The new signed copies replace the old ones. Continue?"))) return;
    v_setSignBusy(true);
    v_setSignNote(null);
    v851_setNameError(null); // BF_PORTAL_v851_APPLICANT_NAME
    v857_setNotify(null); // BF_PORTAL_v857_SIGNING_NOTIFY
    try {
      const r = await api.post<{ data?: { ok?: boolean; reason?: string } } & { ok?: boolean; reason?: string }>(
        `/api/applications/${encodeURIComponent(v784_appId)}/resend-signing`, again ? { again: true } : {},
      );
      const d = ((r as any)?.data ?? r) as { ok?: boolean; reason?: string };
      // BF_PORTAL_v857_SIGNING_NOTIFY - the server reports every signer: email / text sent (to where, when) or why not.
      const v857 = readSigningNotify({ ...((d as { notify?: object })?.notify ?? {}), signers: (d as { signers?: unknown })?.signers, replaced: (d as { replaced?: boolean })?.replaced === true });
      if (d?.ok && v857 && v857.signers.length > 0) v857_setNotify(v857);
      else if (d?.ok && (d as { sessionStatus?: string })?.sessionStatus === "signed") v_setSignNote("Already signed - nothing to send");
      else if (d?.ok && v_sign?.isSba) v_setSignNote("SBA signing started - each owner's status is on the SBA Signing tab"); // BF_PORTAL_SBA_ONE_BUTTON_v771
      else if (d?.ok) v_setSignNote("Not sent - the signing document is ready but the server did not report any email or text");
      else if (applicantNameMissingMessage(d)) v851_setNameError(applicantNameMissingMessage(d)); // BF_PORTAL_v851_APPLICANT_NAME
      else v_setSignNote(`Not sent — ${signingReasonLabel(d?.reason)}`);
    } catch (e: unknown) {
      // BF_PORTAL_v851_APPLICANT_NAME - BF-Server refuses (422 applicant_name_missing) rather than send to "Unknown": say so.
      const nameMsg = applicantNameMissingMessage(e);
      if (nameMsg) v851_setNameError(nameMsg);
      else v_setSignNote("Could not send for signing");
    } finally {
      v_setSignBusy(false);
    }
  }

  if (!application) {
    return (
      <div style={styles.page}>
        <div style={styles.loading}>Loading application…</div>
      </div>
    );
  }

  const overview = asObject(application.overview);
  const business = asObject(application.businessDetails ?? application.business);
  const applicant = asObject(application.applicantDetails ?? application.applicantInfo);
  const fp = asObject(application.financialProfile ?? application.kyc);
  const owners: AnyRecord[] = Array.isArray(application.owners) ? application.owners : [];
  const raw = asObject(application.rawPayload);
  const fd = asObject(raw.formData);
  const fdApplicant = asObject(fd.applicant);
  const fdBusiness = asObject(fd.business);
  const fundingRequest = asObject(application.fundingRequest);

  // Partner — try nested shape first (server may populate metadata.partner),
  // fall back to flat applicant.partner* keys (what the wizard actually emits).
  const nestedPartner = pickPartner(raw.partner, raw.applicant?.partner, fdApplicant.partner);
  const flatPartner = readFlatPartner(applicant, fdApplicant);
  const partner = nestedPartner ?? flatPartner;
  const hasPartners =
    applicant.hasMultipleOwners === true ||
    fdApplicant.hasMultipleOwners === true ||
    applicant.hasPartners === true ||
    fdApplicant.hasPartners === true ||
    Boolean(partner);

  const businessName = fmt(
    business.legalName ?? business.name ?? application.applicant ?? "Unknown business"
  );

  // BF_PORTAL_BLOCK_v177_MULTI_LEG_BANNER_v1
  // Detect whether this application is a child leg in a multi-leg structure.
  // capital_and_equipment_leg flag set by the submit-time fan-out (BLOCK_v85).
  // closing_cost_companion / kind=closing_costs set by the Step-2 modal flow
  // (BLOCK_v125a). Both copy parent_application_id into metadata.
  const legParentId = typeof raw.parent_application_id === "string" ? raw.parent_application_id : null;
  const legInfo: { kind: "equipment" | "closing_costs"; parentId: string | null } | null =
    raw.capital_and_equipment_leg === true || raw.leg_category === "EQUIPMENT"
      ? { kind: "equipment", parentId: legParentId }
      : raw.closing_cost_companion === true || raw.kind === "closing_costs"
      ? { kind: "closing_costs", parentId: legParentId }
      : null;

  // DBA: only show if it's a meaningfully different value than the legal name.
  const dbaCandidate =
    business.dba ?? business.dbaName ?? business.operatingName ?? business.companyName ?? business.businessName ?? null;
  const dba = dbaCandidate && String(dbaCandidate).trim() && String(dbaCandidate).trim() !== String(business.legalName ?? business.name ?? "").trim()
    ? String(dbaCandidate)
    : null;

  // Call Client button (v424 -- hand off to the Boreal Dialer on native builds)
  const applicantName = joinName(applicant) || businessName;
  // BF_PORTAL_v851_APPLICANT_NAME - empty or "Unknown (application started)" -> signing is refused by the server.
  const v851_nameMissing = applicantNameMissing(applicant, fdApplicant);
  const v851_showNameNote = (v851_nameMissing || Boolean(v851_nameError)) && (application as any)?.signing?.status !== "signed";
  // BF_PORTAL_APPLICANT_CRM_LINK_v1 - the applicant name links to their CRM record.
  // BF_PORTAL_PARTNER_CRM_LINK_v1 - application_contacts already stores one row
  // per role ('applicant' / 'partner'), written at submit. Read those so BOTH
  // names link, instead of relying on applications.contactId which is often null.
  const applicantContactId =
    appContactIds.applicant ?? (application as any).contactId ?? (application as any).contact_id ?? null;
  const partnerContactId = appContactIds.partner ?? null;
  const phoneRaw = applicant.phone ?? applicant.phoneNumber ?? null;
  const phone = phoneRaw ? String(phoneRaw).trim() : null;
  // BF_PORTAL_BLOCK_v817_REMIND_CLIENT — one-tap: email the client their outstanding tasks from the staff O365 account (signature auto-appended server-side).
  const v817_clientEmail = applicant.email ? String(applicant.email).trim() : "";
  const v817_clientFirst = String(
    (applicant as any).firstName ?? (applicant as any).first_name ?? (applicant as any).firstname ??
    (applicant.name ? String(applicant.name).split(" ")[0] : "") ?? ""
  ).trim();
  const v817_incomplete = v784_tasks ? v784_tasks.tasks.filter((t) => !t.complete) : [];
  const v817_canRemind = !!v817_clientEmail && !!v784_tasks && v817_incomplete.length > 0 && !v817_sending;
  const v817_remindTitle = !v817_clientEmail
    ? "No client email on file"
    : v817_sending
    ? "Sending…"
    : !v784_tasks
    ? "Client tasks are still loading"
    : v817_incomplete.length > 0
    ? "Email the client their outstanding tasks"
    : "All client tasks complete";
  const v817_esc = (x: string) => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const V817_CLIENT_PORTAL_URL = "https://client.boreal.financial";
  function v817_buildBody() {
    const items = v817_incomplete.map((t) => `<li>${v817_esc(t.label)}</li>`).join("");
    return (
      `<p>Hello ${v817_esc(v817_clientFirst || "there")},</p>` +
      `<p>I wanted to remind you to complete the following items still required to finalize your application package:</p>` +
      `<ul>${items}</ul>` +
      `<p><a href="${V817_CLIENT_PORTAL_URL}" style="display:inline-block;padding:10px 18px;background:#1E3A8A;color:#ffffff;border-radius:6px;text-decoration:none;font-weight:600;">Complete your application</a></p>` +
      `<p>If you have any questions or need assistance, please contact me directly.</p>`
    );
  }

  async function v817_sendReminder() {
    if (!v817_clientEmail || v817_incomplete.length === 0 || v817_sending) return;
    if (!(await confirmAction(`Send a reminder email to ${v817_clientFirst || "the client"} (${v817_clientEmail}) now?`))) return;

    v817_setSending(true);
    v817_setNote(null);
    try {
      const contactId = (application as any).contactId ?? (application as any).contact_id;
      await api("/api/o365/mail/send", {
        method: "POST",
        body: {
          to: [v817_clientEmail],
          subject: "Reminder: items still needed to finalize your application",
          body_html: v817_buildBody(),
          ...(contactId ? { log_contact_id: String(contactId) } : {}),
        },
      });
      v817_setNote("Reminder sent ✓");
    } catch (e: any) {
      v817_setNote(`Could not send: ${e?.message ?? String(e)}`);
    } finally {
      v817_setSending(false);
    }
  }
  const applicationId = String(application.id ?? "");

  return (
    <div style={styles.page}>
      {legInfo && <LegBanner kind={legInfo.kind} parentId={legInfo.parentId} />}
      {application.id ? <ProductQuestionsPanel applicationId={String(application.id)} /> : null}
      {application.id ? <PipelineMover applicationId={String(application.id)} /> : null}{/* BF_PORTAL_v870_CRM_DATA_MODEL */}
      {application.id ? <CustomFieldsPanel object="application" recordId={String(application.id)} /> : null}{/* BF_PORTAL_v870_CRM_DATA_MODEL */}
      {/* BF_PORTAL_v941_CARD_CLEANUP - fee payment links moved to the Offer / Close tab (Todd: "why is the payments there?"). */}
      {/* BF_PORTAL_v906_NO_CALL_SCRIPTS_ON_FILE - call scripts live in the iOS dialler; the server endpoint stays. */}
      {/* BF_PORTAL_v941_CARD_CLEANUP - the business name, stage and Call Client were a second copy of the card header.
          What is left here are the application's own actions (remind the client, signing). */}
      <div style={{ ...styles.headerRow, justifyContent: "flex-end" }} data-testid="application-actions">
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
          {v817_note && <span style={{ fontSize: 12, color: v817_note.startsWith("Could not") ? "#b00020" : "#16a34a", fontWeight: 600 }} role="status">{v817_note}</span>}
          {/* BF_PORTAL_UI_REVIEW_v1 - nothing to remind once the client's tasks are done */}
          {(v817_incomplete.length > 0 || v817_note || !v784_tasks) && <button
            type="button"
            onClick={() => void v817_sendReminder()}
            disabled={!v817_canRemind}
            title={v817_remindTitle}
            style={v817_canRemind
              ? { display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, border: "1px solid var(--ui-accent-blue)", background: "var(--ui-surface-strong)", color: "var(--ui-accent-fg)", fontWeight: 600, cursor: "pointer", fontSize: 14 }
              : { display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, border: "1px solid var(--ui-border)", background: "var(--ui-surface-muted)", color: "var(--ui-text-muted)", fontWeight: 600, cursor: "not-allowed", fontSize: 14 }}
            data-testid="remind-client"
          >
            <svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M2.003 5.884L10 9.882l7.997-3.998A2 2 0 0016 4H4a2 2 0 00-1.997 1.884z"/>
              <path d="M18 8.118l-8 4-8-4V14a2 2 0 002 2h12a2 2 0 002-2V8.118z"/>
            </svg>
            <span>{v817_sending ? "Sending…" : v817_note === "Reminder sent ✓" ? "Reminder sent ✓" : "Remind Client"}</span>
          </button>}
          {v_sign && v_sign.reason !== "signed" && v_sign.reason !== "started" && (
            <button
              type="button"
              onClick={() => void v_resendSigning()}
              disabled={v_signBusy}
              title={v_sign.canSend ? "Build and send the signing package" : `Blocked: ${signingReasonLabel(v_sign.reason)}`}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, border: "1px solid var(--ui-accent-blue)", background: "var(--ui-accent-blue)", color: "#fff", fontWeight: 600, cursor: v_signBusy ? "wait" : "pointer", fontSize: 14, whiteSpace: "nowrap" }}
              data-testid="send-for-signing"
            >
              {v_signBusy ? "Sending…" : "Send for signing"}
            </button>
          )}
          {/* BF_PORTAL_SBA_SIGN_AGAIN_v775 - on an SBA file that is signed or out for signing, have everyone sign again
              (after the applicant edits anything). Send for signing hides once signing has started. */}
          {v_sign?.isSba && (v_sign.reason === "signed" || v_sign.reason === "started") && (
            <button
              type="button"
              onClick={() => void v_resendSigning(true)}
              disabled={v_signBusy}
              title="Every owner signs the application and SBA forms again"
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, border: "1px solid var(--ui-accent-blue)", background: "var(--ui-surface-strong)", color: "var(--ui-accent-blue)", fontWeight: 600, cursor: v_signBusy ? "wait" : "pointer", fontSize: 14, whiteSpace: "nowrap" }}
              data-testid="sign-again"
            >
              {v_signBusy ? "Sending…" : "Sign again"}
            </button>
          )}
          {v_signNote && (v_signNote.startsWith("Not sent") || v_signNote.startsWith("Could not")) && (
            <button
              type="button"
              onClick={() => void v_resetSigning()}
              disabled={v_resetBusy}
              title="Clear the wedged SignNow session so you can Send for signing again"
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, border: "1px solid #b91c1c", background: "var(--ui-surface-strong)", color: "#b91c1c", fontWeight: 600, cursor: v_resetBusy ? "wait" : "pointer", fontSize: 14, whiteSpace: "nowrap" }}
              data-testid="reset-signing"
            >
              {v_resetBusy ? "Resetting..." : "Reset signing"}
            </button>
          )} {/* BF_PORTAL_RESET_SIGNING_v1 */}
          {String((application as any)?.signing?.status ?? "") === "started" && !v860_marked && (
            <button
              type="button"
              onClick={() => void v860_markSigned()}
              disabled={v860_markBusy}
              title="Everyone has signed but the portal still says Signing started: file it as signed and send the lender package"
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, border: "1px solid #0B1F3A", background: "#ffffff", color: "#0B1F3A", fontWeight: 600, cursor: v860_markBusy ? "wait" : "pointer", fontSize: 14, whiteSpace: "nowrap" }}
              data-testid="mark-signed"
            >
              {v860_markBusy ? "Marking..." : "Mark as signed"}
            </button>
          )} {/* BF_PORTAL_v860_MARK_SIGNED */}
          <SigningBadge status={(application as any)?.signing?.status} />
        </div>
      </div>

      {v_sign && v_sign.reason !== "signed" && v_sign.reason !== "started" && v_sign.reason !== "ready" && (
        <div style={{ background: "#fef3c7", border: "1px solid #f59e0b", color: "#92400e", borderRadius: 10, padding: "12px 16px", marginBottom: 16, fontSize: 13, fontWeight: 600 }} role="status">
          {"⚠ Signing not sent — "}{signingReasonLabel(v_sign.reason)}{"."}{v_sign.reason === "collateral_incomplete" ? " Complete the Collateral & Facility card on the Lenders tab, then Send for signing." : ""}
        </div>
      )}
      {v851_showNameNote && (
        <div
          data-testid="applicant-name-missing"
          role="alert"
          style={{ background: "#fef2f2", border: "1px solid #f87171", color: "#991b1b", borderRadius: 10, padding: "12px 16px", marginBottom: 16, fontSize: 14, fontWeight: 700, lineHeight: 1.4 }}
        >
          <div>{APPLICANT_NAME_MISSING_NOTE}</div>
          {v851_nameError && (
            <div data-testid="applicant-name-missing-server" style={{ marginTop: 4, fontWeight: 600, color: "#7f1d1d" }}>
              {`Send for signing was refused: ${v851_nameError}.`}
            </div>
          )}
        </div>
      )}
      {v_signNote && (
        <div style={{ background: "var(--ui-surface-muted)", border: "1px solid var(--ui-border)", color: (v_signNote.startsWith("Not sent") || v_signNote.startsWith("Could not")) ? "#b91c1c" : "#16a34a", borderRadius: 10, padding: "10px 16px", marginBottom: 16, fontSize: 13, fontWeight: 600 }} role="status">
          {v_signNote}
        </div>
      )}
      {v857_notify && <SigningNotifyCard notify={v857_notify} />}{/* BF_PORTAL_v857_SIGNING_NOTIFY */}
      <div style={{ background: "var(--ui-surface-muted)", border: "1px solid var(--ui-border)", borderRadius: 10, padding: "14px 16px", marginBottom: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ui-text)", marginBottom: 8 }}>
          Client Tasks
          {v784_tasks && v784_tasks.summary.total > 0 ? ` · ${v784_tasks.summary.complete} of ${v784_tasks.summary.total} complete` : ""}
        </div>
        {v784_err && <div style={{ color: "#b91c1c", fontSize: 13 }}>{v784_err}</div>}
        {!v784_tasks && !v784_err && <div style={{ color: "var(--ui-text-muted)", fontSize: 13 }}>Loading…</div>}
        {v784_tasks && v784_tasks.summary.total === 0 && (
          <div style={{ color: "var(--ui-text-muted)", fontSize: 13 }}>No client tasks tracked for this application.</div>
        )}
        {v784_tasks && v784_tasks.summary.total > 0 && (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 4 }}>
            {v784_tasks.tasks.map((t) => {
              const viewable = t.complete && !!V_FORM_DOCTYPES[t.key];
              const open = v_openForm === t.key;
              const rec = v_formData[t.key];
              const rows = open && rec?.data ? v_flatten(rec.data) : [];
              return (
              <li key={t.key} style={{ fontSize: 13 }}>
                <div
                  onClick={viewable ? () => v_toggleForm(t.key) : undefined}
                  style={{ display: "flex", alignItems: "center", gap: 8, cursor: viewable ? "pointer" : "default" }}
                >
                  <span aria-hidden style={{ display: "inline-flex", width: 16, height: 16, borderRadius: "50%", alignItems: "center", justifyContent: "center", fontSize: 11, lineHeight: 1, color: "#fff", background: t.complete ? "#16a34a" : "var(--ui-border)" }}>{t.complete ? "✓" : ""}</span>
                  <span style={{ color: t.complete ? "#16a34a" : "#334155" }}>{t.label}</span>
                  {viewable && <span style={{ color: "var(--ui-text-muted)", fontSize: 11, marginLeft: 2 }}>{open ? "▾ Hide" : "▸ View"}</span>}
                </div>
                {open && (
                  <div style={{ margin: "6px 0 4px 24px", padding: "10px 12px", background: "var(--ui-surface-strong)", border: "1px solid var(--ui-border)", borderRadius: 8 }}>
                    {v_formLoading === t.key && <div style={{ color: "var(--ui-text-muted)" }}>Loading…</div>}
                    {v_formLoading !== t.key && !rec && <div style={{ color: "var(--ui-text-muted)" }}>No submitted data found.</div>}
                    {v_formLoading !== t.key && rec && rows.length === 0 && <div style={{ color: "var(--ui-text-muted)" }}>Form submitted (no fields).</div>}
                    {v_formLoading !== t.key && rows.length > 0 && (
                      <table style={{ borderCollapse: "collapse", width: "100%" }}>
                        <tbody>
                          {rows.map(([k, v], i) => (
                            <tr key={i}>
                              <td style={{ padding: "2px 10px 2px 0", color: "var(--ui-text-muted)", verticalAlign: "top", whiteSpace: "nowrap" }}>{v_humanize(k)}</td>
                              <td style={{ padding: "2px 0", color: "var(--ui-text)" }}>{v}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    {rec?.submitted_at && <div style={{ marginTop: 6, color: "var(--ui-text-muted)", fontSize: 11 }}>Submitted {new Date(rec.submitted_at).toLocaleString()}</div>}
                  </div>
                )}
              </li>
            );})}
          </ul>
        )}
        {v784_tasks && v784_tasks.summary.allComplete && (
          <div style={{ marginTop: 8, color: "#16a34a", fontWeight: 600, fontSize: 13 }}>All client tasks complete ✓</div>
        )}
      </div>

      {/* BF_PORTAL_WIDE_SECTIONS_v1 (Dec 23) - two columns of sections on a wide screen instead of one long column. */}
      <div className="bf-wide-sections">
      <SectionGroup title="Funding">
        <Field label="Requested Amount" value={fmtMoney(overview.requestedAmount ?? fundingRequest.amount ?? fp.fundingAmount)} highlight />
        <Field label="Use of Funds" value={prettyEnum(fp.purposeOfFunds ?? fp.purpose ?? fundingRequest.purpose ?? raw.purposeOfFunds)} />
        {/* BF_PORTAL_BLOCK_v185_LEG_LOOKING_FOR_OVERRIDE_v1
            Equipment legs and closing-cost companions inherit metadata.kyc.lookingFor
            from the parent (often "BOTH"), which contradicts the leg banner above.
            Override the displayed value when legInfo is set. */}
        <Field
          label="Looking For"
          value={
            legInfo?.kind === "equipment"      ? "Equipment Financing" :
            legInfo?.kind === "closing_costs"  ? "Closing-Costs Financing" :
            prettyEnum(fp.lookingFor ?? fp.fundingType ?? raw.fundingType ?? fdApplicant.lookingFor)
          }
        />
        {/* BF_PORTAL_BLOCK_v189_TAB_FIXES_ROUNDUP_v1 — Product Category lifted from removed PRODUCT section */}
        <Field label="Product Category" value={prettyEnum(overview.productCategory ?? application.productCategory ?? raw.product_category)} />
        <Field label="Stage" value={fmt(application.stage)} />
        <Field label="Submitted" value={fmtDate(application.submittedAt)} />
      </SectionGroup>

      {v_cpa && (
        <SectionGroup title="Accountant (asked to send documents)">
          <Field label="Firm" value={fmt(v_cpa.firm)} />
          <Field label="Name" value={fmt(v_cpa.contact)} />
          <Field label="Email" value={fmt(v_cpa.email)} />
          <Field label="Phone" value={fmtPhone(v_cpa.phone)} />
        </SectionGroup>
      )}

      <SectionGroup title="Business">
        <Field label="Legal Business Name" value={fmt(business.legalName ?? business.name)} />
        <Field label="Operating / DBA Name" value={fmt(dba)} />
        <Field label="Business Address" value={fmt(business.address ?? business.streetAddress ?? business.businessAddress ?? business.street)} />
        <Field label="City" value={fmt(business.city)} />
        <Field label="Province / State" value={fmt(business.state ?? business.province ?? business.region)} />
        <Field label="Postal / ZIP" value={fmt(business.postalCode ?? business.zip ?? business.zipCode)} />
        <Field label="Phone" value={fmtPhone(business.phone ?? business.phoneNumber)} />
        {/* BF_PORTAL_BLOCK_v608_THREE_FIXES_v1 — Business Email removed per Todd. */}
        <Field label="Website" value={business.website ? <Anchor href={String(business.website)} /> : "—"} />
        {/* BF_PORTAL_CARD_TIDY_v1 - the Step 1 answer is the current one; business.industry could be a returning client's old value. */}
        <Field label="Industry" value={fmt(fp.industry ?? business.industry)} />
        <Field label="Entity Type" value={prettyEnum(business.businessStructure ?? business.entityType ?? business.businessType)} />
        <Field label="Start Date" value={fmtDate(business.startDate)} />
        <Field label="Time in Business" value={fmt(business.timeInBusiness ?? fp.yearsInBusiness ?? fp.salesHistory)} />
        <Field label="Number of Employees" value={fmt(business.numberOfEmployees ?? business.employees)} />
        <Field label="Annual Revenue" value={fmtMoney(business.annualRevenue ?? business.estimatedRevenue ?? fp.annualRevenue ?? fp.revenueLast12Months)} /> {/* v_REVENUE_STEP3_FIRST: step-3 actual before step-1 estimate */}
        <Field label="Monthly Revenue" value={fmtMoney(business.monthlyRevenue ?? fp.monthlyRevenue)} />
        {/* BF_PORTAL_BLOCK_v608_THREE_FIXES_v1 — Tax ID / EIN removed per Todd. */}
      </SectionGroup>

      <SectionGroup title="Financial Profile">
        <Field label="Annual Revenue" value={fmtMoney(fp.annualRevenue ?? business.annualRevenue)} />
        <Field label="Monthly Revenue" value={fmtMoney(fp.monthlyRevenue ?? business.monthlyRevenue)} />
        <Field label="Revenue Last 12 Months" value={fmtMoney(fp.revenueLast12Months)} />
        <Field label="Sales History" value={fmt(fp.salesHistory ?? fp.salesHistoryYears)} />
        <Field label="Years in Business" value={fmt(fp.yearsInBusiness ?? fp.salesHistoryYears)} />
        <Field label="A/R Balance" value={fmtMoney(fp.arBalance ?? fp.accountsReceivable)} />
        <Field label="Accounts Receivable" value={fmtMoney(fp.accountsReceivable ?? fp.arBalance)} />
        <Field label="Fixed Assets" value={fmtMoney(fp.fixedAssets)} />
        <Field label="Available Collateral" value={fmtMoney(fp.availableCollateral)} />
        <Field label="Funding Amount" value={fmtMoney(fp.fundingAmount)} />
        <Field label="Business Location" value={fmt(fp.businessLocation)} />
      </SectionGroup>

      <SectionGroup title="Applicant">
        <Field label="Name" value={
          applicantContactId
            ? <Link to={`/crm/contacts/${applicantContactId}`} style={styles.link} title="Open the CRM contact">{fmt(joinName(applicant) || "—")}</Link>
            : fmt(joinName(applicant) || "—")
        } />
        <Field label="Title" value={fmt(applicant.title || fdApplicant.title)} />
        <Field label="Phone" value={fmtPhone(applicant.phone ?? applicant.phoneNumber)} />
        <Field label="Email" value={applicant.email ? <Email value={String(applicant.email)} /> : "—"} />
        <Field label="Date of Birth" value={maskDob(applicant.dateOfBirth ?? applicant.dob)} />
        <Field label="SSN / SIN" value={maskSsn(applicant.ssn ?? applicant.sin ?? applicant.socialSecurityNumber)} />
        <Field label="Home Address" value={fmt(applicant.street ?? applicant.address ?? applicant.streetAddress ?? applicant.homeAddress)} />
        <Field label="City" value={fmt(applicant.city)} />
        <Field label="Province / State" value={fmt(applicant.state ?? applicant.province)} />
        <Field label="Postal / ZIP" value={fmt(applicant.postalCode ?? applicant.zip)} />
        <Field label="Ownership %" value={fmtPercent(applicant.ownership ?? applicant.ownershipPercent)} />
        <Field label="Credit Score" value={fmt(applicant.creditScore ?? fp.creditScore)} />
      </SectionGroup>

      {hasPartners && partner && (
        <SectionGroup title="Partner">
          <Field label="Name" value={
            partnerContactId
              ? <Link to={`/crm/contacts/${partnerContactId}`} style={styles.link} title="Open the CRM contact">{fmt(joinName(partner) || "—")}</Link>
              : fmt(joinName(partner) || "—")
          } />
          <Field label="Title" value={fmt(partner.title)} />
          <Field label="Phone" value={fmtPhone(partner.phone ?? partner.phoneNumber)} />
          <Field label="Email" value={partner.email ? <Email value={String(partner.email)} /> : "—"} />
          <Field label="Date of Birth" value={maskDob(partner.dateOfBirth ?? partner.dob)} />
          <Field label="SSN / SIN" value={maskSsn(partner.ssn ?? partner.sin)} />
          <Field label="Home Address" value={fmt(partner.address ?? partner.street ?? partner.streetAddress)} />
          <Field label="City" value={fmt(partner.city)} />
          <Field label="Province / State" value={fmt(partner.state ?? partner.province)} />
          <Field label="Postal / ZIP" value={fmt(partner.zip ?? partner.postalCode)} />
          <Field label="Ownership %" value={fmtPercent(partner.ownership ?? partner.ownershipPercent)} />
          <Field label="Credit Score" value={fmt(partner.creditScore)} />
        </SectionGroup>
      )}
      </div>{/* BF_PORTAL_WIDE_SECTIONS_v1 */}

      {/* BF_PORTAL_BLOCK_54_BI_DETAIL_OWNERSHIP_DEMO_v1 — Ownership section removed per spec; data lives in Applicant/Partner. */}

      <div style={styles.footer}>
        Submitted by the applicant. Read-only — to amend, request the client update via the mini-portal.
      </div>
    </div>
  );
}

function joinName(p: any): string {
  if (!p || typeof p !== "object") return "";
  const first = p.firstName ?? p.first_name ?? "";
  const last = p.lastName ?? p.last_name ?? "";
  const full = `${first} ${last}`.trim();
  return full || p.fullName || p.full_name || p.name || "";
}

// BF_PORTAL_UI_REVIEW_v1 - one phone format on the page: (403) 555-0100. Non-North-American numbers stay as typed.
function fmtPhone(v: unknown): string {
  const raw = v == null ? "" : String(v).trim();
  if (!raw) return "—";
  const d = raw.replace(/\D/g, "");
  if (d.length === 10 || (d.length === 11 && d.startsWith("1"))) return formatPhone(raw);
  return raw;
}
function fmt(v: unknown, fallback = "—"): string {
  if (v === null || v === undefined || v === "") return fallback;
  return String(v);
}

// BF_PORTAL_BLOCK_v190_APP_TAB_PRETTY_ENUMS_v1
// Convert UPPER_SNAKE_CASE enum strings to "Title Case With Spaces" for display.
// Leaves already-mixed-case strings (e.g. "Construction") alone.
function prettyEnum(value: unknown, fallback: string = "\u2014"): string {
  if (value === null || value === undefined || value === "") return fallback;
  const s = String(value).trim();
  if (!s) return fallback;
  // If already mixed case, return as-is (preserves human-typed input).
  if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s;
  // Otherwise treat as UPPER_SNAKE / lower_snake / kebab-case → Title Case.
  return s
    .toLowerCase()
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}


function fmtMoney(v: unknown, fallback = "—"): string {
  // BF_PORTAL_BLOCK_v864_MONEY_RANGE — delegate to the range-aware formatter so
  // banded wizard values ("$500,001 to $1,000,000") render verbatim instead of
  // being mangled into a single concatenated number.
  return formatMoneyOrRange(v, fallback);
}

function fmtPercent(v: unknown, fallback = "—"): string {
  if (v === null || v === undefined || v === "") return fallback;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^0-9.\-]/g, ""));
  if (!Number.isFinite(n)) return fallback;
  return `${n}%`;
}

function fmtDate(v: unknown, fallback = "—"): string {
  if (typeof v !== "string" || !v) return fallback;
  // BF_PORTAL_DATE_ONLY_v1 - "2015-03-01" parsed as UTC midnight showed as Feb 28 in Alberta.
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  const d = ymd ? new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3])) : new Date(v);
  return Number.isNaN(d.getTime())
    ? fallback
    : d.toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });
}

// BF_PORTAL_SIN_MASK_v381 - shared with CRM panels and raw JSON views.
const maskSsn = maskSin;

function maskDob(v: unknown, fallback = "—"): string {
  if (v === null || v === undefined || v === "") return fallback;
  const s = String(v);
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return `••/••/${d.getFullYear()}`;
  }
  const yr = s.match(/(\d{4})/);
  return yr ? `••/••/${yr[1]}` : "••/••/••••";
}

function SectionGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={styles.sectionGroup}>
      <h3 style={styles.sectionTitle}>{title}</h3>
      <div style={styles.sectionGrid}>{children}</div>
    </section>
  );
}

function Field({ label, value, highlight }: { label: string; value: ReactNode; highlight?: boolean }) {
  return (
    <div style={styles.field}>
      <div style={styles.fieldLabel}>{label}</div>
      <div style={highlight ? styles.fieldValueHighlight : styles.fieldValue}>{value}</div>
    </div>
  );
}

function CompactField({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div style={styles.compactField}>
      <span style={styles.compactLabel}>{label}:</span>
      <span style={styles.compactValue}>{value}</span>
    </div>
  );
}

function Email({ value }: { value: string }) {
  return <a href={`mailto:${value}`} style={styles.link} title={`Email ${value}`}>{value}</a>;
}

function Anchor({ href }: { href: string }) {
  const url = String(href).trim();
  const display = url.replace(/^https?:\/\//i, "");
  const safe = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  return <a href={safe} target="_blank" rel="noreferrer" style={styles.link}>{display}</a>;
}

// BF_PORTAL_BLOCK_v177_MULTI_LEG_BANNER_v1
function LegBanner({ kind, parentId }: { kind: "equipment" | "closing_costs"; parentId: string | null }) {
  const isEquipment = kind === "equipment";
  const label = isEquipment ? "Equipment leg" : "Closing-costs add-on";
  const subtitle = isEquipment ? "Linked to capital application" : "Linked to primary application";
  const bannerStyle = isEquipment ? styles.legBannerEquipment : styles.legBannerClosingCosts;
  return (
    <div style={bannerStyle}>
      <span style={styles.legBannerIcon} aria-hidden="true">↗</span>
      <span style={styles.legBannerLabel}>{label}</span>
      <span style={styles.legBannerSep}>·</span>
      <span style={styles.legBannerSubtitle}>{subtitle}</span>
      <span style={{ flex: 1 }} />
      {parentId && (
        <a href={`/applications/${parentId}/application`} style={styles.legBannerLink}>
          View primary →
        </a>
      )}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  page: { color: "var(--ui-text)", maxWidth: "var(--bf-page-max)" },
  loading: { padding: 40, textAlign: "center", color: "var(--ui-text-muted)" },
  headerRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 24,
    gap: 16,
    flexWrap: "wrap",
  },
  title: { fontSize: 24, fontWeight: 700, margin: 0, color: "var(--ui-text)", lineHeight: 1.2 },
  subtitle: { fontSize: 13, color: "var(--ui-text-muted)", marginTop: 4 },
  statusPill: {
    // BF_PORTAL_BLOCK_v_DOC_NAME_CONTRAST_v1 — was faint green bg + blue text (washed
    // out + mismatched). Use a readable accent-tinted chip.
    background: "color-mix(in srgb, var(--ui-accent-blue) 16%, transparent)",
    // v884: the stage chip text is the body text colour, so it reads in both themes and every silo.
    color: "var(--ui-text)",
    border: "1px solid var(--ui-border)",
    borderRadius: 999,
    padding: "4px 12px",
    fontSize: 12,
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
    whiteSpace: "nowrap",
  },
  sectionGroup: {
    background: "var(--ui-surface-strong)",
    border: "1px solid var(--ui-border)",
    borderRadius: 12,
    padding: "16px 20px",
    marginBottom: 16,
    boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: 700,
    margin: "0 0 12px",
    textTransform: "uppercase",
    letterSpacing: "0.08em",
    color: "var(--ui-text-muted)",
    borderBottom: "1px solid var(--ui-border-soft)",
    paddingBottom: 8,
  },
  sectionGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: "14px 24px",
  },
  field: { display: "flex", flexDirection: "column", gap: 2, minWidth: 0 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: 600,
    color: "var(--ui-text-muted)",
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  },
  fieldValue: {
    fontSize: 14,
    color: "var(--ui-text)",
    fontWeight: 500,
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  fieldValueHighlight: { fontSize: 18, color: "var(--ui-text)", fontWeight: 700 },
  // BF_PORTAL_v857_SIGNING_NOTIFY - was var(--ui-accent-fg): 50% navy + 50% white in the BF silo, so these links read as greyed out.
  link: { color: "var(--ui-text)", textDecoration: "underline", textDecorationColor: "var(--ui-text-muted)", textUnderlineOffset: 3 },
  ownerList: { display: "flex", flexDirection: "column", gap: 12, gridColumn: "1 / -1" },
  ownerCard: { background: "var(--ui-surface-muted)", borderRadius: 8, padding: "12px 14px", border: "1px solid var(--ui-border)" },
  ownerHeader: { fontSize: 14, fontWeight: 700, marginBottom: 8, color: "var(--ui-text)" },
  ownerFields: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
    gap: "6px 16px",
  },
  compactField: { display: "flex", gap: 6, fontSize: 13, alignItems: "baseline" },
  compactLabel: { color: "var(--ui-text-muted)", fontWeight: 600 },
  compactValue: { color: "var(--ui-text)", fontWeight: 500 },
  empty: { color: "var(--ui-text-muted)", fontSize: 14, fontStyle: "italic", gridColumn: "1 / -1" },
  footer: {
    marginTop: 16,
    fontSize: 12,
    color: "var(--ui-text-muted)",
    fontStyle: "italic",
    textAlign: "center",
  },
  callButton: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    background: "var(--ui-accent-blue)",
    color: "#fff",
    border: 0,
    borderRadius: 8,
    padding: "8px 14px",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
    fontFamily: "inherit",
    boxShadow: "0 1px 2px rgba(37, 99, 235, 0.25)",
  },
  callButtonDisabled: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    background: "var(--ui-surface-muted)",
    color: "var(--ui-text-muted)",
    border: 0,
    borderRadius: 8,
    padding: "8px 14px",
    fontSize: 13,
    fontWeight: 600,
    cursor: "not-allowed",
    fontFamily: "inherit",
  },
  // BF_PORTAL_BLOCK_v177_MULTI_LEG_BANNER_v1
  legBannerEquipment: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    background: "rgba(47, 168, 106, 0.12)",
    color: "var(--ui-accent-fg)",
    border: "1px solid #93c5fd",
    borderRadius: 8,
    padding: "10px 14px",
    fontSize: 13,
    marginBottom: 16,
  },
  legBannerClosingCosts: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    background: "#fef3c7",
    color: "#78350f",
    border: "1px solid #fcd34d",
    borderRadius: 8,
    padding: "10px 14px",
    fontSize: 13,
    marginBottom: 16,
  },
  legBannerIcon: { fontWeight: 700, fontSize: 14 },
  legBannerLabel: { fontWeight: 700 },
  legBannerSep: { opacity: 0.5 },
  legBannerSubtitle: { fontWeight: 500 },
  legBannerLink: {
    color: "inherit",
    textDecoration: "underline",
    fontWeight: 600,
    fontSize: 13,
  },
};
