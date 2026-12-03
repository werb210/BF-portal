// BF_PORTAL_LENDER_DIRECTORY_v1 - the US and Canadian lender directory lives in BF-Server for every business (BF, BI,
// KS), so these calls always go to BF-Server, whatever business is open in the top bar.
import { apiForSilo, rawApiFetch } from "@/api";

type ApiFn = ReturnType<typeof apiForSilo>;

// Built on first use, so importing this module never needs the api client set up.
let bfClient: ApiFn | null = null;
const bf = ((path: string, options?: unknown) => (bfClient ??= apiForSilo("BF"))(path, options as never)) as unknown as ApiFn;

export type Reason = { label: string; status: "pass" | "unknown" | "fail" };
export type DirProduct = {
  product: string; min_amount: number | null; max_amount: number | null; currency: string | null; min_credit_score: number | null;
  min_time_in_business_months: number | null; min_annual_revenue: number | null; rate_from: number | null; rate_to: number | null;
  rate_type: string | null; time_to_fund_days: number | null;
};
export type DirRow = {
  lender_id: string; company: string; type: string | null; country: string | null; hq_state: string | null; website: string | null;
  accepts_broker_deals: string | null; broker_submission: string | null; broker_submission_contact: string | null;
  contact: { name: string | null; title: string | null; email: string | null; phone: string | null };
  application_url: string | null; bf_portal_lender_id: string | null; lends_in: string[]; occ_1194_eligible?: string | null; products: DirProduct[]; score: number; reasons: Reason[];
};
export type SearchResult = { total: number; by_type: Record<string, number>; by_broker: Record<string, number>; rows: DirRow[] };
export type Facets = { total: number; types: Record<string, number>; products: Record<string, number>; countries: Record<string, number>;
  broker: Record<string, number>; occ?: Record<string, number>; last_import: { file_name: string | null; lenders: number; products: number; created_at: string } | null; pending_changes: number };
export type Change = { id: string; set_id: string; lender_id: string; company: string | null; kind: "new_lender" | "update_lender" | "new_product" | "update_product" | "remove_product";
  product: string | null; before: Record<string, unknown>; after: Record<string, unknown>; source_url: string | null; status: string; created_at: string;
  source: string; title: string | null; submitted_name: string | null; submitted_email: string | null };
export type ChangeSet = { set_id: string; source: string; title: string | null; submitted_name: string | null; submitted_email: string | null;
  created_at: string; pending: number; new_lenders: number; lender_updates: number; product_changes: number };
export type Matches = { inputs: Record<string, unknown>; matches: DirRow[]; total: number; new_lender_ids: string[]; computed_at: string };

export type Filters = { q?: string; country?: string; region?: string; product?: string; type?: string; broker?: string; amount?: string;
  credit?: string; tib?: string; revenue?: string; industry?: string; in_bf?: string; occ?: string };

export const toQuery = (f: Filters) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== null && String(v).trim() !== "") p.set(k, String(v).trim());
  return p.toString();
};

export const dirApi = {
  facets: () => bf<Facets>("/api/lender-directory/facets"),
  search: (f: Filters, offset = 0, limit = 50) => bf<SearchResult>(`/api/lender-directory/search?${toQuery(f)}&offset=${offset}&limit=${limit}`),
  lender: (id: string) => bf<any>(`/api/lender-directory/lenders/${encodeURIComponent(id)}`),
  matches: (appId: string, refresh = false) => bf<Matches>(`/api/lender-directory/applications/${encodeURIComponent(appId)}/matches${refresh ? "?refresh=1" : ""}`),
  seen: (appId: string) => bf(`/api/lender-directory/applications/${encodeURIComponent(appId)}/matches/seen`, { method: "POST" }),
  outcome: (body: { lender_id: string; application_id?: string; product?: string | null; amount?: number | null; region?: string | null; outcome: string; reason?: string }) =>
    bf("/api/lender-directory/outcomes", { method: "POST", body }),
  addToBf: (id: string) => bf<{ ok: boolean; lender_id: string; existed: boolean }>(`/api/lender-directory/lenders/${encodeURIComponent(id)}/add-to-bf`, { method: "POST" }),
  changes: (status = "pending") => bf<{ rows: Change[] }>(`/api/lender-directory/changes?status=${status}`),
  changeSets: () => bf<{ rows: ChangeSet[]; total: number }>("/api/lender-directory/change-sets"),
  setChanges: (setId: string, limit = 300) => bf<{ rows: Change[] }>(`/api/lender-directory/changes?set_id=${encodeURIComponent(setId)}&limit=${limit}`),
  apply: (ids: string[], setIds: string[] = []) => bf<{ applied: number; failed: number }>("/api/lender-directory/changes/apply", { method: "POST", body: { ids, set_ids: setIds } }),
  reject: (ids: string[], setIds: string[] = []) => bf<{ rejected: number }>("/api/lender-directory/changes/reject", { method: "POST", body: { ids, set_ids: setIds } }),
  importRows: (body: { lenders: unknown[]; products: unknown[]; file_name?: string; final?: boolean }) =>
    bf<{ lenders: number; products: number; skipped: number }>("/api/lender-directory/import", { method: "POST", body }),
  propose: (body: { lenders: unknown[]; products: unknown[]; title?: string; source?: string }) =>
    bf<{ set_id: string | null; changes: number; unchanged: number; skipped: number }>("/api/lender-directory/proposals", { method: "POST", body }),
};

/** The whole result list as a spreadsheet file. */
export async function downloadDirectoryCsv(f: Filters): Promise<void> {
  const res = await rawApiFetch(`/api/lender-directory/search?${toQuery(f)}&format=csv`, { method: "GET", headers: { "X-Silo": "BF" } });
  if (!res.ok) throw new Error(`Download failed (${res.status}).`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `lenders-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const PRODUCT_LABELS: Record<string, string> = {
  TERM_LOAN: "Term loan", LINE_OF_CREDIT: "Line of credit", EQUIPMENT_FINANCE: "Equipment finance", EQUIPMENT_LEASE: "Equipment lease",
  SBA_7A: "SBA 7(a)", SBA_504: "SBA 504", SBA_EXPRESS: "SBA Express", SBA_MICRO: "SBA Microloan", USDA_BI: "USDA B&I",
  CRE_PURCHASE: "Commercial real estate (purchase)", CRE_REFINANCE: "Commercial real estate (refinance)", CONSTRUCTION: "Construction",
  ASSET_BASED_LENDING: "Asset-based lending", FACTORING: "Factoring", PURCHASE_ORDER_FINANCE: "Purchase order finance",
  MERCHANT_CASH_ADVANCE: "Merchant cash advance", REVENUE_BASED: "Revenue-based", STARTUP_CAPITAL: "Startup capital", AGRICULTURE: "Agriculture",
  FLEET_VEHICLE: "Fleet / vehicle", FRANCHISE: "Franchise", HEALTHCARE_PRACTICE: "Healthcare practice", MEDIA: "Media", ABL: "Asset-based lending", EQUIPMENT: "Equipment",
};
export const TYPE_LABELS: Record<string, string> = {
  bank: "Bank", credit_union: "Credit union", non_bank: "Non-bank lender", cdfi: "CDFI / community lender", sba_cdc: "SBA 504 CDC",
  captive_finance: "Captive finance", private_credit: "Private credit", mca_funder: "MCA funder", factor: "Factor", leasing_company: "Leasing company",
  broker: "Broker", other: "Other",
};
export const BROKER_LABELS: Record<string, string> = { yes: "Takes broker deals", referral_only: "Referrals only", unknown: "Unknown", no: "No brokers" };
export const productLabel = (p: string) => PRODUCT_LABELS[p] ?? p.replace(/_/g, " ").toLowerCase();
export const money = (n: number | null | undefined, cur?: string | null) => n == null ? "" : `${cur === "CAD" ? "C$" : "$"}${Math.round(n).toLocaleString("en-US")}`;

// BF_PORTAL_LENDER_DIRECTORY_PGI_v1 - who can offer PGI under OCC Interpretive Letter 1194.
export const OCC_LABELS: Record<string, string> = { yes: "PGI: eligible (OCC 1194)", maybe: "PGI: maybe (OCC 1194)", state_licence: "PGI: state licence" };
