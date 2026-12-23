// BF_PORTAL_DIAGNOSTICS_ADS_TAB_v3 - ad waste belongs with the ad reports,
// not in the left nav. Two previous attempts filed it in sidebar groups.
// BF_PORTAL_MARKETING_FUNNEL_LIVE_v1 — Analytics tab renders the live
// application funnel from GET /api/marketing/funnel (respondOk envelope).
import { serverMessage } from "@/components/marketing/marketingTools"; // BF_PORTAL_CAMPAIGN_LINK_CHECK_v1
import { useCallback, useContext, useEffect, useState } from "react";
import SocialPanel from "@/social/SocialPanel"; // BF_PORTAL_v937_SOCIAL_POSTING
import { Navigate } from "react-router-dom"; // BF_PORTAL_v864_CONTENT_TAB
import { api } from "@/api";
import BrandedEmailComposer from "@/components/marketing/BrandedEmailComposer"; // BF_PORTAL_BRANDED_EMAIL_COMPOSER_MOUNT_v1
import LinkClicksPanel from "@/components/marketing/LinkClicksPanel"; // BF_PORTAL_LINK_CLICKS_PANEL_v9
import SequenceCanvas, { type BFSequenceStep } from "@/components/marketing/SequenceCanvas";
import AbandonedPanel from "@/components/marketing/AbandonedPanel"; // BF_PORTAL_ABANDONED_PANEL_v49
import ReferrersAndBrokers from "./ReferrersAndBrokers"; // BF_PORTAL_PARTNERS_TABS_v720 (wraps BFReferrerManagement)
import DiagnosticsPanel from "@/pages/diagnostics/DiagnosticsPage";
import NegativesPanel from "@/pages/diagnostics/NegativesPanel";
import ClicksPanel from "@/pages/diagnostics/ClicksPanel"; // BF_PORTAL_BLOCK_v615_AD_CLICKS
import AdsConversionStatus from "@/components/marketing/AdsConversionStatus"; // BF_PORTAL_ADS_CONVERSION_STATUS_v401
import ChatgptAdsPanel from "@/components/marketing/ChatgptAdsPanel"; // BF_PORTAL_v913_CHATGPT_ADS
import { AdsStoryPanel, VisitorsPanel, DropoffPanel, AudiencesNote } from "@/components/marketing/GoogleAdsAnalytics"; // BF_PORTAL_GOOGLE_ADS_ANALYTICS_v707
import CustomerMatchPanel from "@/components/marketing/CustomerMatchPanel"; // BF_PORTAL_CUSTOMER_MATCH_LISTS_v711
import SharedContactsPanel from "./SharedContactsPanel"; // BF_PORTAL_SHARED_CONTACTS_v1
import GoogleHealthPanel from "@/pages/settings/tabs/GoogleHealthPanel"; // BF_PORTAL_GOOGLE_ADS_ANALYTICS_v707
import CrmFlowsPanel from "./CrmFlowsPanel"; // BF_PORTAL_CRM_FLOWS_v1
import { LinkedInConnectPanel, LinkedInLeadsPanel, LinkedInAudiencePushButtons } from "@/components/marketing/LinkedInLeadSync"; // BF_PORTAL_LINKEDIN_CONNECT_v1
import { LinkedInCommentsPanel, LinkedInCompanyAudiencePanel, LinkedInEventsPanel, LinkedInPagesPanel } from "@/components/marketing/LinkedInMore"; // BF_PORTAL_LINKEDIN_MORE_v1
import MobileAppsPanel from "./MobileAppsPanel"; // BF_PORTAL_v811_MOBILE_APPS
import SiloContext from "@/context/SiloContext"; // BF_PORTAL_v811_MOBILE_APPS
// BF_PORTAL_v874_MARKETING_TOOLS - the campaign and funded-deal report, the website kit and lead scoring (per silo).
import CampaignReportPanel from "@/components/marketing/CampaignReportPanel";
import MetaAdsPanel from "@/components/marketing/MetaAdsPanel";
import { confirmAction } from "@/lib/confirmAction";

// BF_PORTAL_BF_LINKS_TAB_v15 - the link report was only reachable by scrolling
// the Analytics tab on BF, while BI had a dedicated Links tab. Same panel, same
// data, two different places to look for it. BF now gets the tab too.
type MarketingTab = "analytics" | "referrers" | "flows" | "email" | "sms" | "links" | "ads" | "apps" | "report" | "kit" | "scoring" | "social" | "contacts"; // BF_PORTAL_v937_SOCIAL_POSTING - social // BF_PORTAL_v811_MOBILE_APPS - apps // BF_PORTAL_v874_MARKETING_TOOLS - report, kit, scoring
// BF_PORTAL_GOOGLE_ADS_ANALYTICS_v707
// BF_PORTAL_ADS_SERVICES_v709 - "Ads" section: one sub-tab per ad service
// (Google, Microsoft, LinkedIn); every Google report sits under Google.
type AdsService = "google" | "microsoft" | "linkedin" | "meta" | "chatgpt"; // BF_PORTAL_v909_META_ADS // BF_PORTAL_v913_CHATGPT_ADS
const ADS_SERVICES: Array<[AdsService, string]> = [["google", "Google"], ["meta", "Meta"], ["chatgpt", "ChatGPT"], ["linkedin", "LinkedIn"]]; // BF_PORTAL_ADS_TABS_v2 (Dec 23) - Microsoft ("coming soon") hidden until it is built
type AdsTab = "story" | "campaigns" | "negatives" | "visitors" | "dropoff" | "audiences" | "website" | "health";
const ADS_TABS: Array<[AdsTab, string]> = [
  ["story", "Story"], ["campaigns", "Campaigns & Keywords"], ["negatives", "Search Terms & Negatives"], ["visitors", "Visitors"],
  ["dropoff", "Drop-off"], ["audiences", "Audiences"], ["website", "Website (GA4)"], ["health", "Health"],
];

const MARKETING_TABS: { id: MarketingTab; label: string }[] = [
  { id: "analytics", label: "Analytics" },
  // BF_PORTAL_UI_REVIEW_v1 - the shared Contacts list duplicated the CRM; it is off the tab row (?tab=contacts still opens it).
  // BF_PORTAL_SAME_MENU_v1 - Referrers moved to Partners (old ?tab=referrers links still open them here)
  // BF_PORTAL_CRM_FLOWS_v1 - Flows are the one way to email a list; they replace the Email and Sequences tabs.
  { id: "flows", label: "Flows" },
  // BF_PORTAL_EMAIL_TAB_BACK_v1 - Todd: the one-off email creator stays, beside Flows (a single email to a list, now).
  { id: "email", label: "Email" },
  { id: "sms", label: "SMS" },
  { id: "social", label: "Social" }, // BF_PORTAL_v937_SOCIAL_POSTING
  { id: "links", label: "Links" }, // BF_PORTAL_BF_LINKS_TAB_v15
  { id: "ads", label: "Ads" }, // BF_PORTAL_GOOGLE_ADS_ANALYTICS_v707 + BF_PORTAL_ADS_SERVICES_v709
  { id: "apps", label: "Mobile apps" }, // BF_PORTAL_v811_MOBILE_APPS - Boreal Financial silo only
  // BF_PORTAL_v874_MARKETING_TOOLS - per silo (BF, BI, SLF); not in the Keystone operations silo.
  { id: "report", label: "Campaign report" },
];
const SILO_TOOL_TABS: ReadonlySet<MarketingTab> = new Set<MarketingTab>(["report"]);

type FunnelStep = {
  key: string;
  label: string;
  count: number;
  pctOfStart: number;
  dropFromPrev: number;
};

// BF_PORTAL_GOOGLE_ADS_v1 - Google Ads spend/performance from GET /api/marketing/google-ads.
type AdsRow = { name: string; status?: string; cost: number; impressions: number; clicks: number; ctr: number; cpc: number; conversions: number; convValue: number };
type AdsReport = { configured: boolean; days?: number; cached?: boolean; error?: string; totals?: { cost: number; impressions: number; clicks: number; conversions: number; convValue: number; cpa: number; roas: number }; campaigns?: AdsRow[]; keywords?: AdsRow[]; searchTerms?: AdsRow[] };
const money = (n: number) => `$${(Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
// BF_PORTAL_ADS_KEYWORD_ROLLUP_v1 - Google lists one row per keyword per match type and ad group, so the same words
// showed several times ("business loans" x3). Same words are one row, totals added up.
function rollUpAdsRows(rows: AdsRow[]): AdsRow[] {
  const by = new Map<string, AdsRow>();
  for (const r of rows ?? []) {
    const key = String(r.name ?? "").trim().toLowerCase().replace(/[\[\]"+]/g, "").replace(/\s+/g, " ");
    const prev = by.get(key);
    if (prev) by.set(key, { ...prev, cost: Number(prev.cost || 0) + Number(r.cost || 0), clicks: Number(prev.clicks || 0) + Number(r.clicks || 0), conversions: Number(prev.conversions || 0) + Number(r.conversions || 0) });
    else by.set(key, { ...r, name: String(r.name ?? "").replace(/[\[\]"+]/g, "").trim() });
  }
  return Array.from(by.values()).sort((a, b) => Number(b.cost || 0) - Number(a.cost || 0) || Number(b.clicks || 0) - Number(a.clicks || 0));
}

function AdsTable({ title, rows: rawRows }: { title: string; rows: AdsRow[] }) {
  const rows = rollUpAdsRows(rawRows);
  if (!rows || rows.length === 0) return null;
  return (
    <div className="mt-3">
      <div className="text-sm font-semibold mb-1" style={{ color: "var(--ui-text)" }}>{title}</div>
      <div className="space-y-1">
        {rows.map((r, i) => (
          <div key={`${r.name}-${i}`} className="flex items-center justify-between text-sm" style={{ color: "var(--ui-text)" }}>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "55%" }}>{r.name}</span>
            <span style={{ color: "var(--ui-text-muted)" }}>{money(r.cost)} &middot; {r.clicks} clicks &middot; {r.conversions} conv</span>
          </div>
        ))}
      </div>
    </div>
  );
}
// BF_PORTAL_ADS_CONVERSIONS_v1 - closed-loop funded-deal conversions to Google.
type PendingConv = { applicationId: string; gclid: string; value: number; fundedAt: string };
function AdsConversionsPanel() {
  const [data, setData] = useState<{ configured: boolean; count?: number; pending?: PendingConv[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = () => {
    setLoading(true);
    api
      .get<{ data?: { configured: boolean; count?: number; pending?: PendingConv[] } } & { configured?: boolean; count?: number; pending?: PendingConv[] }>("/api/marketing/google-ads/conversions/pending")
      .then((res) => setData((res?.data ?? res) as any))
      .catch(() => setData({ configured: false }))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);
  const upload = async () => {
    setBusy(true); setMsg(null);
    try {
      const res = await api.post<{ data?: { uploaded?: number; failed?: number } } & { uploaded?: number; failed?: number }>("/api/marketing/google-ads/conversions/upload", {});
      const r = (res?.data ?? res) as { uploaded?: number; failed?: number };
      setMsg(`Uploaded ${r?.uploaded ?? 0}${r?.failed ? `, ${r.failed} failed` : ""}.`);
      load();
    } catch {
      setMsg("Upload failed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="drawer-section">
      <div className="drawer-section__title mb-2">Closed-loop conversions</div>
      {loading && <p style={{ color: "var(--ui-text-muted)" }}>Loading...</p>}
      {!loading && data && !data.configured && (
        <p style={{ color: "var(--ui-text-muted)" }}>Set GOOGLE_ADS_CONVERSION_ACTION_ID (the "Funded Deal" conversion action) to send funded deals back to Google with their value.</p>
      )}
      {!loading && data?.configured && (
        <>
          <p style={{ color: "var(--ui-text)" }}>{data.count ?? 0} funded deal(s) with a Google click ready to upload.</p>
          <button type="button" disabled={busy || !(data.count ?? 0)} onClick={() => void upload()} className="ui-button ui-button--primary mt-2" style={{ opacity: busy || !(data.count ?? 0) ? 0.6 : 1 }}>{busy ? "Uploading..." : "Upload to Google"}</button>
          {msg && <p style={{ color: "var(--ui-text-muted)", marginTop: 6 }}>{msg}</p>}
        </>
      )}
    </section>
  );
}
// BF_PORTAL_ICP_BUILDER_v1 - ideal-client engine: build + download a Customer Match seed.
type IcpPreview = { eligible: number; withPhone: number; byProduct: Record<string, number>; byBand: Record<string, number> };
function IcpBuilderPanel() {
  const [band, setBand] = useState("any");
  const [product, setProduct] = useState("");
  const [products, setProducts] = useState<string[]>([]);
  const [preview, setPreview] = useState<IcpPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    api
      .get<{ data?: { products?: string[] } } & { products?: string[] }>("/api/marketing/google-ads/icp/products")
      .then((res) => { const d = (res?.data ?? res) as { products?: string[] }; setProducts(d?.products ?? []); })
      .catch(() => setProducts([]));
  }, []);
  const filters = () => {
    const f: { productCategory?: string; minAmount?: number; maxAmount?: number } = {};
    if (product.trim()) f.productCategory = product.trim();
    if (band === "lt100") f.maxAmount = 99999;
    else if (band === "100to500") { f.minAmount = 100000; f.maxAmount = 500000; }
    else if (band === "gt500") f.minAmount = 500000;
    return f;
  };
  const runPreview = () => {
    setLoading(true); setMsg(null);
    api
      .get<{ data?: IcpPreview } & Partial<IcpPreview>>("/api/marketing/google-ads/icp/preview", { params: filters() })
      .then((res) => setPreview((res?.data ?? res) as IcpPreview))
      .catch(() => setMsg("Preview failed."))
      .finally(() => setLoading(false));
  };
  const download = async (type: "seed" | "exclusion") => {
    setMsg(null);
    try {
      const res = await api.post<{ data?: { csv: string; rows: number } } & { csv?: string; rows?: number }>("/api/marketing/google-ads/icp/export", { type, ...filters() });
      const r = (res?.data ?? res) as { csv?: string; rows?: number };
      const csv = r?.csv ?? "";
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = type === "seed" ? "customer-match-seed.csv" : "customer-match-exclusion.csv";
      document.body.appendChild(link); link.click(); document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setMsg(`${r?.rows ?? 0} hashed row(s) downloaded.`);
    } catch {
      setMsg("Export failed.");
    }
  };
  return (
    <section className="drawer-section">
      <div className="drawer-section__title mb-2">Ideal-client builder</div>
      <p style={{ color: "var(--ui-text-muted)", marginBottom: 8 }}>Build a seed of your funded clients to feed Google Customer Match. The download is SHA-256 hashed - no raw contact data leaves the system. Upload it in Google Ads - Audiences - Customer Match, then use it as a lookalike signal in Performance Max and as an exclusion on prospecting campaigns.</p>
      <div className="flex flex-wrap gap-2 items-end">
        <label className="text-sm" style={{ color: "var(--ui-text)" }}>Deal size
          <select value={band} onChange={(e) => setBand(e.target.value)} className="block border rounded px-2 py-1 text-sm mt-1" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }}>
            <option value="any">Any</option>
            <option value="lt100">Under $100k</option>
            <option value="100to500">$100k - $500k</option>
            <option value="gt500">$500k+</option>
          </select>
        </label>
        <label className="text-sm" style={{ color: "var(--ui-text)" }}>Product category
          <select value={product} onChange={(e) => setProduct(e.target.value)} className="block border rounded px-2 py-1 text-sm mt-1" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }}>
            <option value="">Any</option>
            {products.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <button type="button" onClick={runPreview} className="ui-button ui-button--secondary">{loading ? "..." : "Preview"}</button>
      </div>
      {preview && (
        <div className="mt-3 text-sm" style={{ color: "var(--ui-text)" }}>
          <div><strong>{preview.eligible}</strong> eligible funded client(s); {preview.withPhone} with a phone.</div>
          <div style={{ color: "var(--ui-text-muted)", marginTop: 4 }}>By product: {Object.entries(preview.byProduct).map(([k, v]) => `${k} (${v})`).join(", ") || "-"}</div>
          <div style={{ color: "var(--ui-text-muted)" }}>By size: {Object.entries(preview.byBand).map(([k, v]) => `${k} (${v})`).join(", ") || "-"}</div>
          {preview.eligible < 100 && <div style={{ color: "#b45309", marginTop: 4 }}>Note: Google Customer Match needs at least 100 matched members to serve.</div>}
        </div>
      )}
      <div className="flex flex-wrap gap-2 mt-3">
        <button type="button" onClick={() => void download("seed")} className="ui-button ui-button--primary">Download ideal-client seed (hashed)</button>
        <button type="button" onClick={() => void download("exclusion")} className="ui-button ui-button--secondary">Download exclusion list (hashed)</button>
      </div>
      <LinkedInAudiencePushButtons filters={filters} />
      {msg && <p style={{ color: "var(--ui-text-muted)", marginTop: 6 }}>{msg}</p>}
      <p style={{ color: "var(--ui-text-muted)", marginTop: 8, fontSize: "0.8rem" }}>Compliance: uploading client data to ad platforms is a sensitive-data action - the compliant standard is express opt-in. This list includes funded clients and excludes anyone marked opted-out.</p>
    </section>
  );
}
// BF_PORTAL_MAYA_SUGGESTIONS_v1 - Maya campaign recommendations, human-approved.
type AdAction = { type: string; resourceName: string; amountMicros?: number };
type Suggestion = { id: string; kind: string; title: string; rationale: string; severity: "info" | "warn"; action: AdAction };
// BF_PORTAL_ADS_OPEN_IN_GOOGLE_v689b - keywords page for keyword suggestions, campaigns page for the rest.
function googleAdsPageFor(sug: Suggestion): string {
  return sug.action?.type === "pause_keyword" ? "https://ads.google.com/aw/keywords" : "https://ads.google.com/aw/campaigns";
}
function MayaSuggestionsPanel() {
  const [items, setItems] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [caveat, setCaveat] = useState<string | null>(null); // BF_PORTAL_ADS_PAUSE_GUARD_v707
  useEffect(() => {
    let cancelled = false;
    api
      .get<{ data?: { configured: boolean; suggestions: Suggestion[] } } & { configured?: boolean; suggestions?: Suggestion[] }>("/api/marketing/google-ads/suggestions")
      .then((res) => {
        if (cancelled) return;
        const d = (res?.data ?? res) as { configured?: boolean; suggestions?: Suggestion[]; caveat?: string };
        setConfigured(d?.configured !== false);
        setCaveat(d?.caveat ?? null);
        setItems(d?.suggestions ?? []);
      })
      .catch(() => { if (!cancelled) setItems([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);
  const dismiss = (id: string) => setItems((xs) => xs.filter((x) => x.id !== id));
  return (
    <section className="drawer-section">
      <div className="drawer-section__title mb-1">Maya's recommendations</div>
      <p style={{ color: "var(--ui-text-muted)", marginBottom: 8, fontSize: "0.85rem" }}>Suggestions from your Google Ads data. Make the change in Google Ads; Boreal's Google Ads access is for reporting only.</p>
      {loading && <p style={{ color: "var(--ui-text-muted)" }}>Loading...</p>}
      {!loading && caveat && <p data-testid="maya-caveat" style={{ color: "#8a4b00", marginBottom: 8, fontSize: "0.85rem" }}>{caveat}</p>}
      {!loading && !configured && <p style={{ color: "var(--ui-text-muted)" }}>Connect Google Ads to see recommendations.</p>}
      {!loading && configured && items.length === 0 && <p style={{ color: "var(--ui-text-muted)" }}>No recommendations right now.</p>}
      {!loading && configured && items.map((sug) => (
        <div key={sug.id} className="border rounded p-3 mb-2" style={{ borderColor: "var(--ui-border)" }}>
          <div className="text-sm font-semibold" style={{ color: sug.severity === "warn" ? "#b45309" : "var(--ui-text)" }}>{sug.title}</div>
          <div className="text-sm" style={{ color: "var(--ui-text-muted)", marginTop: 2 }}>{sug.rationale}</div>
          <div className="flex gap-2 mt-2">
            {/* BF_PORTAL_ADS_OPEN_IN_GOOGLE_v689b - the API access is reporting-only. */}
            <a href={googleAdsPageFor(sug)} target="_blank" rel="noreferrer" className="ui-button ui-button--primary" data-testid="open-in-google-ads">Open in Google Ads</a>
            <button type="button" onClick={() => dismiss(sug.id)} className="ui-button ui-button--secondary">Dismiss</button>
          </div>
        </div>
      ))}
    </section>
  );
}
// BF_PORTAL_UTM_BUILDER_v1 - campaign URL builder (consistent utm tagging).
function UtmBuilderPanel() {
  const [base, setBase] = useState("https://www.boreal.financial"); // BF_PORTAL_WWW_AND_FEE_COLOUR_v744 - www is the host that serves every page
  const [source, setSource] = useState("google");
  const [medium, setMedium] = useState("cpc");
  const [campaign, setCampaign] = useState("");
  const [term, setTerm] = useState("");
  const [content, setContent] = useState("");
  const [copied, setCopied] = useState(false);
  const built = (() => {
    try {
      const url = new URL(base.trim());
      const set = (k: string, v: string) => { if (v.trim()) url.searchParams.set(k, v.trim()); };
      set("utm_source", source); set("utm_medium", medium); set("utm_campaign", campaign);
      set("utm_term", term); set("utm_content", content);
      return url.toString();
    } catch { return ""; }
  })();
  const copy = async () => {
    try { await navigator.clipboard.writeText(built); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  };
  const field = (label: string, val: string, on: (v: string) => void, ph?: string) => (
    <label className="text-sm" style={{ color: "var(--ui-text)" }}>{label}
      <input value={val} onChange={(e) => on(e.target.value)} placeholder={ph} className="block border rounded px-2 py-1 text-sm mt-1 w-full" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }} />
    </label>
  );
  return (
    <section className="drawer-section">
      <div className="drawer-section__title mb-2">Campaign URL builder</div>
      <p style={{ color: "var(--ui-text-muted)", marginBottom: 8, fontSize: "0.85rem" }}>Build consistently tagged links for ads and emails. The tags flow through the website into the application so each funded deal traces back to its campaign.</p>
      <div className="grid grid-cols-2 gap-2">
        {field("Destination URL", base, setBase)}
        {field("Source", source, setSource, "google")}
        {field("Medium", medium, setMedium, "cpc")}
        {field("Campaign", campaign, setCampaign, "spring-term-loans")}
        {field("Term (optional)", term, setTerm)}
        {field("Content (optional)", content, setContent)}
      </div>
      <div className="mt-3 p-2 rounded text-sm break-all" style={{ background: "var(--ui-surface-strong)", color: "var(--ui-text)", border: "1px solid var(--ui-border)" }}>{built || "Enter a valid destination URL"}</div>
      <button type="button" onClick={() => void copy()} disabled={!built} className="ui-button ui-button--primary mt-2" style={{ opacity: built ? 1 : 0.6 }}>{copied ? "Copied" : "Copy URL"}</button>
    </section>
  );
}
function GoogleAdsPanel() {
  const [days, setDays] = useState(90); // BF_PORTAL_ADS_DEFAULT_90_v1 (Dec 23) - same default period as the Story tab
  const [report, setReport] = useState<AdsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .get<{ data?: AdsReport } & Partial<AdsReport>>("/api/marketing/google-ads", { params: { days } })
      .then((res) => {
        if (cancelled) return;
        const r = (res?.data ?? res) as AdsReport;
        setReport(r ?? { configured: false });
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load Google Ads");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [days]);
  const t = report?.totals;
  return (
    <section className="drawer-section">
      <div className="flex items-center justify-between mb-3">
        <div className="drawer-section__title">Google Ads</div>
        <select value={days} onChange={(e) => setDays(Number(e.target.value) || 30)} className="border rounded px-2 py-1 text-sm" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }}>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
      </div>
      {loading && <p style={{ color: "var(--ui-text-muted)" }}>Loading Google Ads...</p>}
      {error && <p role="alert" style={{ color: "#dc2626" }}>{error}</p>}
      {!loading && !error && report && !report.configured && (
        <p style={{ color: "var(--ui-text-muted)" }}>Not connected yet. Add the Google Ads API credentials (developer token, OAuth client + refresh token, customer ID) and spend, clicks, conversions, CPA, and ROAS will appear here.</p>
      )}
      {!loading && !error && report?.configured && report.error && (
        <p role="alert" style={{ color: "#dc2626" }}>Google Ads error: {report.error}</p>
      )}
      {!loading && !error && report?.configured && !report.error && t && (
        <>
          <div className="flex flex-wrap gap-2">
            <StatCard label="Spend" value={money(t.cost)} />
            <StatCard label="Clicks" value={String(t.clicks)} />
            <StatCard label="Conversions" value={String(t.conversions)} />
            <StatCard label="Cost / conv" value={money(t.cpa)} />
            <StatCard label="ROAS" value={`${t.roas}x`} />
          </div>
          <AdsTable title="Top campaigns" rows={report.campaigns ?? []} />
          <AdsTable title="Top keywords" rows={report.keywords ?? []} />
          <AdsTable title="Top search terms" rows={report.searchTerms ?? []} />
        </>
      )}
    </section>
  );
}

// BF_PORTAL_LINKEDIN_ADS_v1 - LinkedIn Ads spend/performance from GET /api/marketing/linkedin-ads.
type LiAdsTotals = { cost: number; impressions: number; clicks: number; conversions: number; ctr: number; cpc: number; cpa: number };
type LiAdsCampaign = { name: string; cost: number; impressions: number; clicks: number; ctr: number; cpc: number; conversions: number };
type LiAdsReportT = { configured: boolean; days?: number; cached?: boolean; error?: string; totals?: LiAdsTotals; campaigns?: LiAdsCampaign[] };
function LinkedInAdsPanel() {
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<LiAdsReportT | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .get<{ data?: LiAdsReportT } & Partial<LiAdsReportT>>("/api/marketing/linkedin-ads", { params: { days } })
      .then((res) => {
        if (cancelled) return;
        const r = (res?.data ?? res) as LiAdsReportT;
        setReport(r ?? { configured: false });
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load LinkedIn Ads");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [days]);
  const t = report?.totals;
  return (
    <section className="drawer-section">
      <div className="flex items-center justify-between mb-3">
        <div className="drawer-section__title">LinkedIn Ads</div>
        <select value={days} onChange={(e) => setDays(Number(e.target.value) || 30)} className="border rounded px-2 py-1 text-sm" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }}>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
      </div>
      {loading && <p style={{ color: "var(--ui-text-muted)" }}>Loading LinkedIn Ads...</p>}
      {error && <p role="alert" style={{ color: "#dc2626" }}>{error}</p>}
      {!loading && !error && report && !report.configured && (
        <p style={{ color: "var(--ui-text-muted)" }}>Not connected yet. Add the LinkedIn Advertising API credentials (OAuth client + refresh token, ad account ID) and spend, clicks, conversions, CTR, and CPC will appear here.</p>
      )}
      {!loading && !error && report?.configured && report.error && (
        <p role="alert" style={{ color: "#dc2626" }}>LinkedIn Ads error: {report.error}</p>
      )}
      {!loading && !error && report?.configured && !report.error && t && (
        <>
          <div className="flex flex-wrap gap-2">
            <StatCard label="Spend" value={money(t.cost)} />
            <StatCard label="Impressions" value={String(t.impressions)} />
            <StatCard label="Clicks" value={String(t.clicks)} />
            <StatCard label="CTR" value={`${(t.ctr * 100).toFixed(2)}%`} />
            <StatCard label="Conversions" value={String(t.conversions)} />
            <StatCard label="Cost / conv" value={money(t.cpa)} />
          </div>
          <AdsTable title="Top campaigns" rows={(report.campaigns ?? []).map((c) => ({ ...c, convValue: 0 }))} />
        </>
      )}
    </section>
  );
}

// BF_PORTAL_LINKEDIN_CONV_v1 - closed-loop funded-deal conversions to LinkedIn.
function LinkedInConversionsPanel() {
  const [data, setData] = useState<{ configured: boolean; count?: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = () => {
    setLoading(true);
    api
      .get<{ data?: { configured: boolean; count?: number } } & { configured?: boolean; count?: number }>("/api/marketing/linkedin-ads/conversions/pending")
      .then((res) => setData((res?.data ?? res) as { configured: boolean; count?: number }))
      .catch(() => setData({ configured: false }))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);
  const upload = async () => {
    setBusy(true); setMsg(null);
    try {
      const res = await api.post<{ data?: { uploaded?: number; failed?: number } } & { uploaded?: number; failed?: number }>("/api/marketing/linkedin-ads/conversions/upload", {});
      const r = (res?.data ?? res) as { uploaded?: number; failed?: number };
      setMsg(`Uploaded ${r?.uploaded ?? 0}${r?.failed ? `, ${r.failed} failed` : ""}.`);
      load();
    } catch {
      setMsg("Upload failed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="drawer-section">
      <div className="drawer-section__title mb-2">Closed-loop conversions</div>
      {loading && <p style={{ color: "var(--ui-text-muted)" }}>Loading...</p>}
      {!loading && data && !data.configured && (
        <p style={{ color: "var(--ui-text-muted)" }}>{/* BF_PORTAL_LINKEDIN_PGI_LIST_v1 - plain steps */}Off. When a deal funds, this tells LinkedIn which ad click it came from and the deal&apos;s value, so LinkedIn reports which ads bring funded deals. Only useful once you run LinkedIn ads. To turn it on: in Campaign Manager go to Analyze &gt; Conversion tracking &gt; Create a conversion, name it &quot;Funded Deal&quot;, choose the Conversions API, then paste its ID into Settings &gt; Risk and ID checks &gt; Your services &gt; &quot;LinkedIn conversion rule ID (funded deal)&quot;.</p>
      )}
      {!loading && data?.configured && (
        <>
          <p style={{ color: "var(--ui-text)" }}>{data.count ?? 0} funded deal(s) with a LinkedIn click ready to upload.</p>
          <button type="button" disabled={busy || !(data.count ?? 0)} onClick={() => void upload()} className="ui-button ui-button--primary mt-2" style={{ opacity: busy || !(data.count ?? 0) ? 0.6 : 1 }}>{busy ? "Uploading..." : "Upload to LinkedIn"}</button>
          {msg && <p style={{ color: "var(--ui-text-muted)", marginTop: 6 }}>{msg}</p>}
        </>
      )}
    </section>
  );
}

// BF_PORTAL_LINKEDIN_AUDIENCE_v1 - LinkedIn matched-audience export (reuses the ICP engine).
function LinkedInAudiencePanel() {
  const [band, setBand] = useState("any");
  const [product, setProduct] = useState("");
  const [products, setProducts] = useState<string[]>([]);
  const [preview, setPreview] = useState<IcpPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    api
      .get<{ data?: { products?: string[] } } & { products?: string[] }>("/api/marketing/google-ads/icp/products")
      .then((res) => { const d = (res?.data ?? res) as { products?: string[] }; setProducts(d?.products ?? []); })
      .catch(() => setProducts([]));
  }, []);
  const filters = () => {
    const f: { productCategory?: string; minAmount?: number; maxAmount?: number } = {};
    if (product.trim()) f.productCategory = product.trim();
    if (band === "lt100") f.maxAmount = 99999;
    else if (band === "100to500") { f.minAmount = 100000; f.maxAmount = 500000; }
    else if (band === "gt500") f.minAmount = 500000;
    return f;
  };
  const runPreview = () => {
    setLoading(true); setMsg(null);
    api
      .get<{ data?: IcpPreview } & Partial<IcpPreview>>("/api/marketing/google-ads/icp/preview", { params: filters() })
      .then((res) => setPreview((res?.data ?? res) as IcpPreview))
      .catch(() => setMsg("Preview failed."))
      .finally(() => setLoading(false));
  };
  const download = async (type: "seed" | "exclusion") => {
    setMsg(null);
    try {
      const res = await api.post<{ data?: { csv: string; rows: number } } & { csv?: string; rows?: number }>("/api/marketing/linkedin-ads/icp/export", { type, ...filters() });
      const r = (res?.data ?? res) as { csv?: string; rows?: number };
      const csv = r?.csv ?? "";
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = type === "seed" ? "linkedin-audience-seed.csv" : "linkedin-audience-exclusion.csv";
      document.body.appendChild(link); link.click(); document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setMsg(`${r?.rows ?? 0} hashed email(s) downloaded.`);
    } catch {
      setMsg("Export failed.");
    }
  };
  return (
    <section className="drawer-section">
      <div className="drawer-section__title mb-2">Matched audience export</div>
      <p style={{ color: "var(--ui-text-muted)", marginBottom: 8 }}>Build a seed of your funded clients for LinkedIn Matched Audiences. The download is a single &quot;email&quot; column of SHA-256 hashes - no raw contact data leaves the system. Upload it in Campaign Manager - Audiences - Create audience - Upload a list - Contact list, then target it or use it as an exclusion on prospecting campaigns.</p>
      <div className="flex flex-wrap gap-2 items-end">
        <label className="text-sm" style={{ color: "var(--ui-text)" }}>Deal size
          <select value={band} onChange={(e) => setBand(e.target.value)} className="block border rounded px-2 py-1 text-sm mt-1" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }}>
            <option value="any">Any</option>
            <option value="lt100">Under $100k</option>
            <option value="100to500">$100k - $500k</option>
            <option value="gt500">$500k+</option>
          </select>
        </label>
        <label className="text-sm" style={{ color: "var(--ui-text)" }}>Product category
          <select value={product} onChange={(e) => setProduct(e.target.value)} className="block border rounded px-2 py-1 text-sm mt-1" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }}>
            <option value="">Any</option>
            {products.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <button type="button" onClick={runPreview} className="ui-button ui-button--secondary">{loading ? "..." : "Preview"}</button>
      </div>
      {preview && (
        <div className="mt-3 text-sm" style={{ color: "var(--ui-text)" }}>
          <div><strong>{preview.eligible}</strong> eligible funded client(s).</div>
          <div style={{ color: "var(--ui-text-muted)", marginTop: 4 }}>By product: {Object.entries(preview.byProduct).map(([k, v]) => `${k} (${v})`).join(", ") || "-"}</div>
          <div style={{ color: "var(--ui-text-muted)" }}>By size: {Object.entries(preview.byBand).map(([k, v]) => `${k} (${v})`).join(", ") || "-"}</div>
          {preview.eligible < 300 && <div style={{ color: "#b45309", marginTop: 4 }}>Note: LinkedIn needs at least 300 matched members to serve an audience.</div>}
        </div>
      )}
      <div className="flex flex-wrap gap-2 mt-3">
        <button type="button" onClick={() => void download("seed")} className="ui-button ui-button--primary">Download LinkedIn list (hashed)</button>
        <button type="button" onClick={() => void download("exclusion")} className="ui-button ui-button--secondary">Download exclusion list (hashed)</button>
      </div>
      {msg && <p style={{ color: "var(--ui-text-muted)", marginTop: 6 }}>{msg}</p>}
      <p style={{ color: "var(--ui-text-muted)", marginTop: 8, fontSize: "0.8rem" }}>Compliance: uploading client data to ad platforms is a sensitive-data action - the compliant standard is express opt-in. This list includes funded clients and excludes anyone marked opted-out.</p>
    </section>
  );
}

// BF_PORTAL_LINKEDIN_SUGGEST_v1 - Maya LinkedIn campaign recommendations, human-approved.
type LiSugAction = { type: string; campaignId?: string };
type LiSuggestionT = { id: string; kind: string; title: string; rationale: string; severity: "info" | "warn"; action: LiSugAction };
function LinkedInSuggestionsPanel() {
  const [items, setItems] = useState<LiSuggestionT[]>([]);
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    api
      .get<{ data?: { configured: boolean; suggestions: LiSuggestionT[] } } & { configured?: boolean; suggestions?: LiSuggestionT[] }>("/api/marketing/linkedin-ads/suggestions")
      .then((res) => {
        if (cancelled) return;
        const d = (res?.data ?? res) as { configured?: boolean; suggestions?: LiSuggestionT[] };
        setConfigured(d?.configured !== false);
        setItems(d?.suggestions ?? []);
      })
      .catch(() => { if (!cancelled) setItems([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);
  const dismiss = (id: string) => setItems((xs) => xs.filter((x) => x.id !== id));
  const approve = async (sug: LiSuggestionT) => {
    setBusyId(sug.id); setMsg(null);
    try {
      const res = await api.post<{ data?: { ok: boolean; error?: string } } & { ok?: boolean; error?: string }>("/api/marketing/linkedin-ads/suggestions/apply", { action: sug.action });
      const r = (res?.data ?? res) as { ok?: boolean; error?: string };
      if (r?.ok) { setItems((xs) => xs.filter((x) => x.id !== sug.id)); setMsg("Applied."); }
      else setMsg(`Could not apply: ${r?.error ?? "error"}`);
    } catch {
      setMsg("Could not apply.");
    } finally {
      setBusyId(null);
    }
  };
  return (
    <section className="drawer-section">
      <div className="drawer-section__title mb-1">Maya's recommendations</div>
      <p style={{ color: "var(--ui-text-muted)", marginBottom: 8, fontSize: "0.85rem" }}>Suggestions from your LinkedIn Ads data. Nothing changes until you approve it.</p>
      {loading && <p style={{ color: "var(--ui-text-muted)" }}>Loading...</p>}
      {!loading && !configured && <p style={{ color: "var(--ui-text-muted)" }}>Connect LinkedIn Ads to see recommendations.</p>}
      {!loading && configured && items.length === 0 && <p style={{ color: "var(--ui-text-muted)" }}>No recommendations right now.</p>}
      {!loading && configured && items.map((sug) => (
        <div key={sug.id} className="border rounded p-3 mb-2" style={{ borderColor: "var(--ui-border)" }}>
          <div className="text-sm font-semibold" style={{ color: sug.severity === "warn" ? "#b45309" : "var(--ui-text)" }}>{sug.title}</div>
          <div className="text-sm" style={{ color: "var(--ui-text-muted)", marginTop: 2 }}>{sug.rationale}</div>
          <div className="flex gap-2 mt-2">
            <button type="button" disabled={busyId === sug.id} onClick={() => void approve(sug)} className="ui-button ui-button--primary" style={{ opacity: busyId === sug.id ? 0.6 : 1 }}>{busyId === sug.id ? "Applying..." : "Approve"}</button>
            <button type="button" disabled={busyId === sug.id} onClick={() => dismiss(sug.id)} className="ui-button ui-button--secondary">Dismiss</button>
          </div>
        </div>
      ))}
      {msg && <p style={{ color: "var(--ui-text-muted)", marginTop: 4 }}>{msg}</p>}
    </section>
  );
}

// BF_PORTAL_EMAIL_COMPOSER_v1 - SendGrid bulk marketing email (BF silo).
type EmailSegments = { configured: boolean; all: number; segments: { tag: string; n: number }[] };
// BF_PORTAL_SEND_QUEUE_v1 - poll a background blast job and report live progress.
type SendJob = { status?: string; total?: number; sent?: number; failed?: number; error?: string; not_before?: string | null };
// BF_PORTAL_SEND_HOLD_WINDOW_v1 - the server holds every queued blast for a few
// minutes before it actually sends (see BF-Server SEND_HOLD_MINUTES). While a
// job's not_before is still in the future, show a live countdown and let the
// user CANCEL; canceling before the hold expires stops the blast entirely.
async function cancelSendJob(jobId: string): Promise<boolean> {
  try {
    const res = await api.post<{ data?: { canceled?: boolean } } & { canceled?: boolean }>(`/api/marketing/send-jobs/${jobId}/cancel`, {});
    const r = (res?.data ?? res) as { canceled?: boolean };
    return Boolean(r?.canceled);
  } catch { return false; }
}
async function pollSendJob(jobId: string, total: number, setMsg: (m: string) => void): Promise<void> {
  setMsg(`Queued ${total} recipients - starting shortly...`);
  for (let n = 0; n < 300; n++) {
    await new Promise((r) => setTimeout(r, 5000));
    try {
      const res = await api.get<{ data?: SendJob } & SendJob>(`/api/marketing/send-jobs/${jobId}`);
      const j = (res?.data ?? res) as SendJob;
      if (!j || !j.status) continue;
      if (j.status === "done") { setMsg(`Done: sent ${j.sent ?? 0}${j.failed ? `, ${j.failed} failed` : ""} of ${j.total ?? total}.${j.error ? ` ${j.error}` : ""}`); return; } // BF_PORTAL_COMPOSER_JOB_POLL_v1 - surface rejection reason on done jobs
      if (j.status === "canceled") { setMsg("Canceled - nothing was sent."); return; }
      if (j.status === "failed") { setMsg(`Send failed${j.error ? `: ${j.error}` : ""}.`); return; }
      const holdMs = j.not_before ? new Date(j.not_before).getTime() - Date.now() : 0;
      if (j.status === "queued" && holdMs > 0) {
        const mm = Math.floor(holdMs / 60000); const ss = Math.floor((holdMs % 60000) / 1000);
        setMsg(`HOLD ${jobId}|Sending ${j.total ?? total} in ${mm}:${String(ss).padStart(2, "0")} - you can still cancel.`);
        continue;
      }
      // BF_PORTAL_SEND_KILL_SWITCH_v1 - keep the Stop button up while actively
      // sending; the server aborts the blast between recipients on cancel.
      if (j.status === "running") {
        setMsg(`HOLD ${jobId}|Sending ${j.sent ?? 0}${j.failed ? ` (+${j.failed} failed)` : ""} of ${j.total ?? total}...`);
        continue;
      }
      setMsg(`Sending in background: ${j.sent ?? 0}${j.failed ? ` (+${j.failed} failed)` : ""} of ${j.total ?? total}...`);
    } catch { /* keep polling */ }
  }
  setMsg("Still sending in the background - check back shortly.");
}
// BF_PORTAL_SEND_HOLD_WINDOW_v1 - renders the status line, upgrading the special
// "HOLD <jobId>|<text>" sentinel into a message plus a Cancel button.
function SendStatus({ msg, onCancel }: { msg: string | null; onCancel: (jobId: string) => void }) {
  if (!msg) return null;
  if (msg.startsWith("HOLD ")) {
    const bar = msg.indexOf("|");
    const jobId = msg.slice(5, bar);
    const text = msg.slice(bar + 1);
    return (
      <div className="ui-hint" style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span>{text}</span>
        <button type="button" className="ui-button ui-button--danger" onClick={() => onCancel(jobId)}>Stop send</button>
      </div>
    );
  }
  return <div className="ui-hint">{msg}</div>;
}
function EmailComposerPanel() {
  const [seg, setSeg] = useState<EmailSegments | null>(null);
  const [tag, setTag] = useState("__all__");
  const [subject, setSubject] = useState("");
  const [html, setHtml] = useState("");
  const [testTo, setTestTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    api
      .get<{ data?: EmailSegments } & Partial<EmailSegments>>("/api/marketing/email/segments")
      .then((res) => setSeg((res?.data ?? res) as EmailSegments))
      .catch(() => setSeg({ configured: false, all: 0, segments: [] }));
  }, []);
  const count = tag === "__all__" ? (seg?.all ?? 0) : (seg?.segments.find((x) => x.tag === tag)?.n ?? 0);
  const post = async (test?: string) => {
    setBusy(true); setMsg(null);
    try {
      const payload: Record<string, unknown> = { subject, html };
      if (test) payload.test = test; else if (tag !== "__all__") payload.tag = tag;
      const res = await api.post<{ data?: Record<string, unknown> } & Record<string, unknown>>("/api/marketing/email/send", payload);
      const r = (res?.data ?? res) as { test?: boolean; ok?: boolean; sent?: number; failed?: number; configured?: boolean; error?: string; queued?: boolean; jobId?: string; total?: number };
      if (r?.configured === false) setMsg("SendGrid not connected yet (set SENDGRID_API_KEY).");
      else if (r?.error) setMsg(r.error);
      else if (r?.test && (r as any)?.warning) setMsg(`Test sent, but ${String((r as any).warning).replace(/^Not sent: /, "")}`); // BF_PORTAL_CAMPAIGN_LINK_CHECK_v1
      else if (r?.test) setMsg(r.ok ? "Test sent." : "Test failed.");
      else if (r?.queued) { void pollSendJob(String(r.jobId), Number(r.total ?? count), setMsg); }
      else setMsg(`Sent ${r?.sent ?? 0}${r?.failed ? `, ${r.failed} failed` : ""}.`);
    } catch (e) { setMsg(serverMessage(e, "Send failed.")); } finally { setBusy(false); } // BF_PORTAL_CAMPAIGN_LINK_CHECK_v1 - the server's reason, e.g. a broken link
  };
  if (seg && !seg.configured) {
    return <section className="drawer-section"><div className="drawer-section__title mb-2">Email</div><p style={{ color: "var(--ui-text-muted)" }}>Not connected yet. Set SENDGRID_API_KEY and SENDGRID_FROM, and authenticate your sending domain, to send marketing email.</p></section>;
  }
  return (
    <section className="drawer-section">
      <div className="drawer-section__title mb-2">Email campaign</div>
      <div className="space-y-2">
        <label className="text-sm block" style={{ color: "var(--ui-text)" }}>Audience
          <select value={tag} onChange={(e) => setTag(e.target.value)} className="block border rounded px-2 py-1 text-sm mt-1 w-full" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }}>
            <option value="__all__">All contacts ({seg?.all ?? 0})</option>
            {(seg?.segments ?? []).map((x) => <option key={x.tag} value={x.tag}>{x.tag} ({x.n})</option>)}
          </select>
        </label>
        <label className="text-sm block" style={{ color: "var(--ui-text)" }}>Subject
          <input value={subject} onChange={(e) => setSubject(e.target.value)} className="block border rounded px-2 py-1 text-sm mt-1 w-full" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }} />
        </label>
        <label className="text-sm block" style={{ color: "var(--ui-text)" }}>Body (HTML)
          <textarea value={html} onChange={(e) => setHtml(e.target.value)} rows={8} className="block border rounded px-2 py-1 text-sm mt-1 w-full font-mono" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }} />
        </label>
        <p style={{ color: "var(--ui-text-muted)", fontSize: "0.8rem" }}>Merge fields: {"{{first_name}}"}, {"{{name}}"}, {"{{company}}"}, {"{{email}}"}.</p>
        <div className="flex flex-wrap gap-2 items-end">
          <label className="text-sm" style={{ color: "var(--ui-text)" }}>Test to
            <input value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="you@boreal.financial" className="block border rounded px-2 py-1 text-sm mt-1" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }} />
          </label>
          <button type="button" disabled={busy || !subject || !html || !testTo} onClick={() => void post(testTo)} className="ui-button ui-button--secondary">Send test</button>
          <button type="button" disabled={busy || !subject || !html || !count} onClick={async () => { if ((await confirmAction(`Send this email to ${count} recipients? It will hold for 5 minutes and you can cancel.`))) void post(); }} className="ui-button ui-button--primary">{busy ? "Sending..." : `Send to ${count}`}</button>
        </div>
        <SendStatus msg={msg} onCancel={(id) => { void cancelSendJob(id).then((ok) => setMsg(ok ? "Canceled - nothing was sent." : "Too late to cancel - already sending.")); }} />
      </div>
    </section>
  );
}
// BF_PORTAL_SMS_COMPOSER_v1 - bulk SMS + 36h fallback-email cascade (BF silo).
type SmsSegments = { configured: boolean; all: number; segments: { tag: string; n: number }[]; audiences?: { tag: string; label: string }[] }; // BF_PORTAL_SMS_AUDIENCES_v726 audiences
type SmsTemplateRow = { id: string; name: string; body: string | null; link_url: string | null }; // BF_PORTAL_BLOCK_v204_SMS_TEMPLATES
function SmsComposerPanel() {
  const [seg, setSeg] = useState<SmsSegments | null>(null);
  const [tag, setTag] = useState("__all__");
  // BF_PORTAL_SMS_MERGE_LABEL_v4 - the hint under this field claimed merge
  // fields do not work in SMS. They do: marketingSms.mergeSmsFields runs on
  // every send, substituting first_name, name, email and company.
  const [body, setBody] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [testTo, setTestTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // BF_PORTAL_BLOCK_v204_SMS_TEMPLATES
  const [templates, setTemplates] = useState<SmsTemplateRow[]>([]);
  const [tplName, setTplName] = useState("");
  const [currentSmsTemplateId, setCurrentSmsTemplateId] = useState<string | null>(null); // BF_PORTAL_TEMPLATE_ANALYTICS_v1
  const loadTemplates = () => {
    api.get<{ data?: { items?: SmsTemplateRow[] }; items?: SmsTemplateRow[] }>("/api/marketing/templates?channel=sms")
      .then((res) => setTemplates(res?.data?.items ?? res?.items ?? []))
      .catch(() => setTemplates([]));
  };
  const saveTemplate = async () => {
    if (!tplName.trim() || !body.trim()) return;
    await api.post("/api/marketing/templates", { channel: "sms", name: tplName.trim(), body, linkUrl: linkUrl.trim() || null });
    setTplName(""); loadTemplates();
  };
  useEffect(() => {
    api
      .get<{ data?: SmsSegments } & Partial<SmsSegments>>("/api/marketing/sms/segments")
      .then((res) => setSeg((res?.data ?? res) as SmsSegments))
      .catch(() => setSeg({ configured: false, all: 0, segments: [] }));
    loadTemplates();
  }, []);
  // BF_PORTAL_SMS_SEND_SAFETY_v710 - the button shows the server's exact
  // audience (consent, Canadian mobiles, one text per phone), from the same
  // planner the send uses; the segment list counts contacts, not texts.
  const [exact, setExact] = useState<number | null>(null);
  const loadExact = useCallback(() => {
    setExact(null);
    const q = tag === "__all__" ? "" : `?tag=${encodeURIComponent(tag)}`;
    api.get<{ data?: { n?: number }; n?: number }>(`/api/marketing/sms/audience-count${q}`)
      .then((res) => setExact(Number(res?.data?.n ?? res?.n ?? 0)))
      .catch(() => setExact(null));
  }, [tag]);
  useEffect(() => { loadExact(); }, [loadExact]);
  const count = exact ?? 0;
  // BF_PORTAL_v935_SMS_COST_PREVIEW - segments and an estimated cost before sending (the server builds the exact text:
  // plain quotes, short link, opt-out line).
  type SmsPreview = { segments: number; encoding: string; characters: number; replaced: string[]; nonGsm: string[]; perTextUsd: number; estimatedUsd: number; recipients: number };
  const [preview, setPreview] = useState<SmsPreview | null>(null);
  useEffect(() => {
    setPreview(null); // never show an estimate made for a different message, link or audience
    if (!body.trim()) return;
    let live = true;
    const t = setTimeout(() => {
      api.post<{ data?: SmsPreview } & Partial<SmsPreview>>("/api/marketing/sms/preview", { body, linkUrl: linkUrl || null, recipients: count })
        .then((r) => { const d = ((r as any)?.data ?? r) as SmsPreview; if (live && d && typeof d.segments === "number") setPreview(d); })
        .catch(() => { if (live) setPreview(null); });
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [body, linkUrl, count]);
  const post = async (test?: string) => {
    setBusy(true); setMsg(null);
    try {
      const payload: Record<string, unknown> = { body };
      // BF_PORTAL_SMS_TEST_LINK_v1 -- test sends need the same landing-page URL as audience sends.
      if (linkUrl.trim()) payload.linkUrl = linkUrl.trim();
      if (test) { payload.test = test; }
      else {
        if (tag !== "__all__") payload.tag = tag;
        if (currentSmsTemplateId) payload.templateId = currentSmsTemplateId; // BF_PORTAL_TEMPLATE_ANALYTICS_v1
        payload.expectedCount = count; // BF_PORTAL_SMS_SEND_SAFETY_v710 - the server refuses if this changed
      }
      const res = await api.post<{ data?: Record<string, unknown> } & Record<string, unknown>>("/api/marketing/sms/send", payload);
      const r = (res?.data ?? res) as { test?: boolean; ok?: boolean; smsSent?: number; emailSent?: number; failed?: number; configured?: boolean; error?: string; queued?: boolean; jobId?: string; total?: number };
      if (r?.configured === false) setMsg("SMS not connected yet (set the toll-free number once A2P-verified).");
      else if (r?.error) setMsg(r.error);
      else if (r?.test) setMsg(r.ok ? "Test sent." : `Test failed${r ? "" : ""}.`);
      else if (r?.queued) { void pollSendJob(String(r.jobId), Number(r.total ?? count), setMsg); }
      else setMsg(`SMS: ${r?.smsSent ?? 0}${r?.failed ? `, failed: ${r.failed}` : ""}.`);
    } catch {
      // BF_PORTAL_SMS_SEND_SAFETY_v710 - nothing is sent when this fails (the
      // server queues or refuses); re-read the audience before another try.
      setMsg("Not sent. The audience may have changed - check the number and send again.");
      loadExact();
    } finally { setBusy(false); }
  };
  if (seg && !seg.configured) {
    return <section className="drawer-section"><div className="drawer-section__title mb-2">SMS</div><p style={{ color: "var(--ui-text-muted)" }}>Not connected yet. Once your toll-free 800 number clears A2P verification, set TWILIO_SMS_FROM and bulk SMS will be available here.</p></section>;
  }
  return (
    <section className="drawer-section">
      <div className="drawer-section__title mb-2">SMS campaign</div>
      <div className="space-y-2">
        <label className="text-sm block" style={{ color: "var(--ui-text)" }}>Audience
          <select value={tag} onChange={(e) => setTag(e.target.value)} className="block border rounded px-2 py-1 text-sm mt-1 w-full" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }}>
            {/* BF_PORTAL_SMS_TEXTABLE_LABEL_v728 - this number is people who may be texted (consent, Canadian mobile), not every contact */}
            <option value="__all__">Everyone you can text ({seg?.all ?? 0})</option>
            {/* BF_PORTAL_SMS_AUDIENCES_v726 - audiences no tag can express; the exact count shows on the Send button */}
            {(seg?.audiences ?? []).map((a) => <option key={a.tag} value={a.tag}>{a.label}</option>)}
            {(seg?.segments ?? []).map((x) => <option key={x.tag} value={x.tag}>{x.tag} ({x.n})</option>)}
          </select>
          {seg && typeof (seg as any).ineligible === "number" && (seg as any).ineligible > 0 && (
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--ui-text-muted)" }} data-testid="sms-not-textable">
              {(seg as any).ineligible} other contact(s) with a mobile can't be texted: no consent on record, consent expired, opted out, or not a Canadian mobile.
            </p>
          )}
        </label>
        <label className="text-sm block" style={{ color: "var(--ui-text)" }}>Message
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={400} className="block border rounded px-2 py-1 text-sm mt-1 w-full" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }} />
        </label>
        <p style={{ color: "var(--ui-text-muted)", fontSize: "0.8rem" }}>{body.length} chars. Merge: {"{{first_name}}"}, {"{{name}}"}, {"{{company}}"} all work in SMS. Keep it short. A tracked link is appended if you add a landing page below.</p>
        {preview && (
          <p data-testid="sms-cost-preview" style={{ fontSize: "0.85rem", margin: 0, color: preview.segments > 3 || preview.encoding !== "GSM-7" ? "#b45309" : "var(--ui-text)" }}>
            Each text is <strong>{preview.segments} segment{preview.segments === 1 ? "" : "s"}</strong> (about ${preview.perTextUsd.toFixed(3)}), with the link and opt-out line added.
            {count > 0 && <> Sending to {count.toLocaleString()} people: about <strong>${(preview.perTextUsd * count).toFixed(2)}</strong>.</>}
            {preview.replaced.length > 0 && <> Curly quotes and dashes ({preview.replaced.join(" ")}) are sent as plain ones.</>}
            {preview.encoding !== "GSM-7" && <> Characters {preview.nonGsm.join(" ")} make every segment shorter (67 characters instead of 153); remove them to cut the cost.</>}
            {preview.segments > 3 && preview.encoding === "GSM-7" && <> Shorten the message to cut the cost.</>}
          </p>
        )}
        <label className="text-sm block" style={{ color: "var(--ui-text)" }}>Landing page (optional, tracked)
          <input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://boreal.financial/..." className="block border rounded px-2 py-1 text-sm mt-1 w-full" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }} />
        </label>
        {/* BF_PORTAL_BLOCK_v204_SMS_TEMPLATES */}
        <div className="border-t pt-2 flex flex-wrap gap-2 items-end" style={{ borderColor: "var(--ui-border)" }}>
          <label className="text-sm" style={{ color: "var(--ui-text)" }}>Load template
            <select onChange={(e) => { const t = templates.find((x) => x.id === e.target.value); if (t) { setBody(t.body ?? ""); setLinkUrl(t.link_url ?? ""); setCurrentSmsTemplateId(t.id); } else { setCurrentSmsTemplateId(null); } }} className="block border rounded px-2 py-1 text-sm mt-1" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }}>
              <option value="">&mdash; select &mdash;</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="text-sm" style={{ color: "var(--ui-text)" }}>Save as
            <input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="template name" className="block border rounded px-2 py-1 text-sm mt-1" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }} />
          </label>
          <button type="button" disabled={!tplName.trim() || !body.trim()} onClick={() => void saveTemplate()} className="ui-button ui-button--secondary">Save template</button>
        </div>
        <div className="flex flex-wrap gap-2 items-end">
          <label className="text-sm" style={{ color: "var(--ui-text)" }}>Test to
            <input value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="+1..." className="block border rounded px-2 py-1 text-sm mt-1" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }} />
          </label>
          <button type="button" disabled={busy || !body || !testTo} onClick={() => void post(testTo)} className="ui-button ui-button--secondary">Send test</button>
          <button type="button" disabled={busy || !body || !count || exact === null} onClick={async () => { if ((await confirmAction(`Send this SMS to ${count} people (one text per phone number)? It goes out in 5 minutes and you can cancel until then.`))) void post(); }} className="ui-button ui-button--primary">{busy ? "Queuing..." : exact === null ? "Counting..." : `Send to ${count}`}</button>
        </div>
        <SendStatus msg={msg} onCancel={(id) => { void cancelSendJob(id).then((ok) => setMsg(ok ? "Canceled - nothing was sent." : "Too late to cancel - already sending.")); }} />
      </div>
    </section>
  );
}
// BF_PORTAL_BLOCK_v205_SEQUENCES — drip sequence builder + list.
// BF_PORTAL_SEQ_AUDIENCE_TAGS_v1 — sequences support inclusive and exclusive tag audiences.
function SequencesPanel() {
  type SeqRow = { id: string; name: string; audience_tag: string | null; status: string; steps: number; enrolled: number; active: number; completed: number };
  type TplRow = { id: string; channel: string; name: string; body: string | null; subject: string | null; link_url: string | null };
  const cls = "block border rounded px-2 py-1 text-sm mt-1 w-full";
  const ist = { color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" } as const;

  const [rows, setRows] = useState<SeqRow[]>([]);
  const [segs, setSegs] = useState<{ tag: string; n: number }[]>([]);
  const [tpls, setTpls] = useState<TplRow[]>([]);
  const [name, setName] = useState("");
  const [includeTags, setIncludeTags] = useState<string[]>([]);
  const [excludeTags, setExcludeTags] = useState<string[]>([]);
  const [stopOnReply, setStopOnReply] = useState(true);
  const [seqQueues, setSeqQueues] = useState<{ id: string; name: string }[]>([]); // BF_PORTAL_SEQ_TASK_STEP_v1
  const [seqStaff, setSeqStaff] = useState<{ id: string; name: string }[]>([]); // BF_PORTAL_SEQ_STEP_ASSIGNEE_v1
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => {
    api.get<{ data?: { items?: SeqRow[] }; items?: SeqRow[] }>("/api/marketing/sequences")
      .then((r) => setRows(r?.data?.items ?? r?.items ?? [])).catch(() => setRows([]));
  };
  useEffect(() => {
    load();
    api.get<{ data?: { segments?: { tag: string; n: number }[] }; segments?: { tag: string; n: number }[] }>("/api/marketing/segments")
      .then((r) => setSegs(r?.data?.segments ?? r?.segments ?? [])).catch(() => setSegs([]));
    api.get<{ data?: { items?: TplRow[] }; items?: TplRow[] }>("/api/marketing/templates")
      .then((r) => setTpls(r?.data?.items ?? r?.items ?? [])).catch(() => setTpls([]));
    // BF_PORTAL_SEQ_TASK_STEP_v1 - queues for the task-step queue picker.
    api.get<{ data?: { queues?: { id: string; name: string }[] }; queues?: { id: string; name: string }[] }>("/api/tasks/queues")
      .then((r) => setSeqQueues((r as any)?.data?.queues ?? (r as any)?.queues ?? [])).catch(() => setSeqQueues([]));
    api.get<{ users?: Array<{ id: string; first_name?: string; last_name?: string; email?: string }> } | Array<{ id: string; first_name?: string; last_name?: string; email?: string }>>("/api/users")
      .then((response) => {
        const users = Array.isArray(response) ? response : response.users ?? [];
        setSeqStaff(users.map((user) => ({
          id: user.id,
          name: [user.first_name, user.last_name].filter(Boolean).join(" ") || user.email || user.id,
        })));
      }).catch(() => setSeqStaff([]));
  }, []);

  const save = async (steps: BFSequenceStep[]) => {
    if (!name.trim()) return;
    setBusy(true); setMsg(null);
    try {
      await api.post("/api/marketing/sequences", {
        name: name.trim(),
        includeTags,
        excludeTags,
        stopOnReply,
        steps,
      });
      setName(""); setIncludeTags([]); setExcludeTags([]); setStopOnReply(true);
      setMsg("Saved as draft. Activate it below to start enrolling contacts."); load();
    } catch { setMsg("Save failed."); } finally { setBusy(false); }
  };
  const activate = async (id: string) => {
    setMsg(null);
    try { const r = await api.post<{ data?: { enrolled?: number }; enrolled?: number }>(`/api/marketing/sequences/${id}/activate`, {}); setMsg(`Activated - ${r?.data?.enrolled ?? r?.enrolled ?? 0} contacts enrolled.`); }
    catch { setMsg("Activate failed."); }
    load();
  };
  const pause = async (id: string) => { try { await api.post(`/api/marketing/sequences/${id}/pause`, {}); } catch { /* noop */ } load(); };
  const del = async (id: string) => { try { await api.delete(`/api/marketing/sequences/${id}`); } catch { /* noop */ } load(); };

  return (
    <div className="space-y-4">
      <section className="drawer-section">
        <div className="drawer-section__title mb-2">New sequence</div>
        <div className="space-y-2">
          <label className="text-sm block" style={{ color: "var(--ui-text)" }}>Name
            <input value={name} onChange={(e) => setName(e.target.value)} className={cls} style={ist} />
          </label>
          {/* BF_PORTAL_SEQ_AUDIENCE_LAYOUT_v1 - compare both independently scrolling lists side by side. */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <fieldset className="min-w-0 text-sm" style={{ color: "var(--ui-text)" }}>
            <legend className="font-medium">Include tags</legend>
            <p style={{ color: "var(--ui-text-muted)", fontSize: "0.8rem" }}>None selected = all contacts</p>
            <div className="mt-1 grid max-h-48 gap-1 overflow-y-auto">
              {segs.map((s) => <label key={s.tag} className="flex items-center gap-2">
                <input type="checkbox" checked={includeTags.includes(s.tag)} onChange={(e) => setIncludeTags((tags) => e.target.checked ? [...tags, s.tag] : tags.filter((tag) => tag !== s.tag))} />
                <span>{s.tag} ({s.n})</span>
              </label>)}
            </div>
          </fieldset>
          <fieldset className="min-w-0 text-sm" style={{ color: "var(--ui-text)" }}>
            <legend className="font-medium">Exclude tags</legend>
            <p style={{ color: "var(--ui-text-muted)", fontSize: "0.8rem" }}>Removed even if included</p>
            <div className="mt-1 grid max-h-48 gap-1 overflow-y-auto">
              {segs.map((s) => <label key={s.tag} className="flex items-center gap-2">
                <input type="checkbox" checked={excludeTags.includes(s.tag)} onChange={(e) => setExcludeTags((tags) => e.target.checked ? [...tags, s.tag] : tags.filter((tag) => tag !== s.tag))} />
                <span>{s.tag} ({s.n})</span>
              </label>)}
            </div>
          </fieldset>
          </div>
          <label className="text-sm flex items-center gap-2" style={{ color: "var(--ui-text)" }}>
            <input type="checkbox" checked={stopOnReply} onChange={(e) => setStopOnReply(e.target.checked)} /> Stop a contact&apos;s sequence if they reply
          </label>
          <SequenceCanvas
            silo="bf"
            templates={tpls}
            queues={seqQueues}
            staff={seqStaff}
            busy={busy}
            onSave={(steps) => save(steps as BFSequenceStep[])}
          />
          {msg && <span className="text-sm" style={{ color: "var(--ui-text-muted)" }}>{msg}</span>}
        </div>
      </section>

      <section className="drawer-section">
        <div className="drawer-section__title mb-2">Sequences</div>
        {rows.length === 0 && <p style={{ color: "var(--ui-text-muted)" }}>No sequences yet.</p>}
        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-3 border rounded px-3 py-2" style={{ borderColor: "var(--ui-border)" }}>
              <span className="text-sm font-semibold" style={{ color: "var(--ui-text)" }}>{r.name}</span>
              <span className="text-xs px-2 py-0.5 rounded" style={{ background: "var(--ui-surface-strong)", color: "var(--ui-text-muted)" }}>{r.status}</span>
              <span className="text-xs" style={{ color: "var(--ui-text-muted)" }}>{r.steps} steps &middot; {r.enrolled} enrolled &middot; {r.active} active &middot; {r.completed} done</span>
              <span className="flex gap-2 ml-auto">
                {r.status !== "active" && <button type="button" onClick={() => void activate(r.id)} className="ui-button ui-button--primary">Activate</button>}
                {r.status === "active" && <button type="button" onClick={() => void pause(r.id)} className="ui-button ui-button--secondary">Pause</button>}
                <button type="button" onClick={() => void del(r.id)} className="ui-button ui-button--secondary">Delete</button>
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

// BF_PORTAL_BLOCK_v207_SEQUENCE_PERF — per-sequence performance (attributable metrics).
function SequencePerfPanel() {
  type Row = { id: string; name: string; status: string; enrolled: number; active: number; completed: number; replied: number; emails_sent: number; email_opens: number; email_clicks: number; sms_sent: number; sms_clicks: number; unsubscribed: number };
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    api.get<{ data?: { items?: Row[] }; items?: Row[] }>("/api/marketing/sequences")
      .then((r) => setRows(r?.data?.items ?? r?.items ?? [])).catch(() => setRows([]));
  }, []);
  if (rows.length === 0) return null;
  const th = "text-right px-2";
  return (
    <section className="drawer-section">
      <div className="drawer-section__title mb-2">Sequence performance</div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" style={{ color: "var(--ui-text)" }}>
          <thead>
            <tr style={{ color: "var(--ui-text-muted)" }}>
              <th className="text-left py-1 pr-3">Sequence</th>
              <th className={th}>Enrolled</th>
              <th className={th}>Active</th>
              <th className={th}>Done</th>
              <th className={th}>Replied</th>
              <th className={th}>Emails</th>
              <th className={th}>Opens</th>
              <th className={th}>Clicks</th>
              <th className={th}>SMS</th>
              <th className={th}>SMS clicks</th>
              <th className={th}>Unsub</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} style={{ borderTop: "1px solid var(--ui-border)" }}>
                <td className="py-1 pr-3">{r.name} <span style={{ color: "var(--ui-text-muted)", fontSize: "0.8rem" }}>({r.status})</span></td>
                <td className={th}>{r.enrolled}</td>
                <td className={th}>{r.active}</td>
                <td className={th}>{r.completed}</td>
                <td className={th}>{r.replied}</td>
                <td className={th}>{r.emails_sent}</td>
                <td className={th}>{r.email_opens}</td>
                <td className={th}>{r.email_clicks}</td>
                <td className={th}>{r.sms_sent}</td>
                <td className={th}>{r.sms_clicks}</td>
                <td className={th}>{r.unsubscribed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function AnalyticsFunnel() {
  const [days, setDays] = useState(90);
  const [steps, setSteps] = useState<FunnelStep[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .get<{ data?: { steps?: FunnelStep[] }; steps?: FunnelStep[] }>(
        "/api/marketing/funnel",
        { params: { days } },
      )
      .then((res) => {
        if (cancelled) return;
        const next = res?.data?.steps ?? res?.steps ?? [];
        setSteps(Array.isArray(next) ? next : []);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load funnel");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [days]);

  const top = steps[0]?.count ?? 0;

  return (
    <section className="drawer-section">
      <div className="flex items-center justify-between mb-3">
        <div className="drawer-section__title">Application funnel</div>
        <select value={days} onChange={(e) => setDays(Number(e.target.value) || 90)} className="border rounded px-2 py-1 text-sm" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }}>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
          <option value={365}>Last 365 days</option>
        </select>
      </div>
      {loading && <p style={{ color: "var(--ui-text-muted)" }}>Loading funnel…</p>}
      {error && <p role="alert" style={{ color: "#dc2626" }}>{error}</p>}
      {!loading && !error && steps.length === 0 && <p style={{ color: "var(--ui-text-muted)" }}>No applications in this period yet.</p>}
      {!loading && !error && steps.length > 0 && (
        <div className="space-y-2">
          {steps.map((s) => {
            const width = top > 0 ? Math.max(2, Math.round((s.count / top) * 100)) : 0;
            return <div key={s.key}><div className="flex items-center justify-between text-sm" style={{ color: "var(--ui-text)" }}><span>{s.label}</span><span style={{ color: "var(--ui-text-muted)" }}>{s.count} · {s.pctOfStart}% of start{s.dropFromPrev > 0 ? ` · −${s.dropFromPrev}% vs prev` : ""}</span></div><div style={{ height: 10, borderRadius: 6, background: "var(--ui-border)", overflow: "hidden", marginTop: 4 }}><div style={{ width: `${width}%`, height: "100%", background: "var(--ui-accent-blue)" }} /></div></div>;
          })}
        </div>
      )}
    </section>
  );
}

// BF_PORTAL_MARKETING_GA4_DISPLAY_v1 — Analytics tab also renders live Google
// BF_PORTAL_GOOGLE_ADS_ANALYTICS_v707 - Conversion by source is folded into Story.

// Analytics (GA4) traffic from GET /api/marketing/ga4 (respondOk envelope).
type Ga4Row = { dim: string; sessions: number; users: number };
type Ga4Trend = { date: string; sessions: number };
type Ga4Report = {
  configured: boolean;
  days?: number;
  cached?: boolean;
  error?: string;
  summary?: { activeUsers: number; newUsers: number; sessions: number; pageViews: number; avgSessionSec: number; engagementRate?: number; engagedSessions?: number };
  channels?: Ga4Row[];
  sources?: Ga4Row[];
  campaigns?: Ga4Row[];
  adContent?: Ga4Row[];
  events?: Ga4Row[];
  landingPages?: Ga4Row[];
  topPages?: Ga4Row[];
  newVsReturning?: Ga4Row[];
  countries?: Ga4Row[];
  cities?: Ga4Row[];
  browsers?: Ga4Row[];
  operatingSystems?: Ga4Row[];
  devices?: Ga4Row[];
  trend?: Ga4Trend[];
};

function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const r = Math.round(sec % 60);
  return `${m}m ${r.toString().padStart(2, "0")}s`;
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ flex: "1 1 130px", minWidth: 120, background: "var(--ui-surface-strong)", border: "1px solid var(--ui-border)", borderRadius: 10, padding: "12px 14px" }}>
      <div style={{ fontSize: 20, fontWeight: 700, color: "var(--ui-text)" }}>{value}</div>
      <div style={{ fontSize: 12, color: "var(--ui-text-muted)", marginTop: 2 }}>{label}</div>
    </div>
  );
}

function BarList({ title, rows, unit = "sessions" }: { title: string; rows: Ga4Row[]; unit?: string }) {
  const max = rows.reduce((m, r) => Math.max(m, r.sessions), 0);
  return (
    <section className="drawer-section" style={{ flex: "1 1 320px", minWidth: 280 }}>
      <div className="drawer-section__title">{title}</div>
      {rows.length === 0 && <p style={{ color: "var(--ui-text-muted)" }}>No data in this period.</p>}
      <div className="space-y-2">
        {rows.map((r, i) => {
          const width = max > 0 ? Math.max(2, Math.round((r.sessions / max) * 100)) : 0;
          return (
            <div key={`${r.dim}-${i}`}>
              <div className="flex items-center justify-between text-sm" style={{ color: "var(--ui-text)" }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "62%" }} title={r.dim}>{r.dim || "(not set)"}</span>
                <span style={{ color: "var(--ui-text-muted)", whiteSpace: "nowrap" }}>{r.sessions.toLocaleString()} {unit} · {r.users.toLocaleString()} users</span>
              </div>
              <div style={{ height: 8, borderRadius: 6, background: "var(--ui-border)", overflow: "hidden", marginTop: 4 }}>
                <div style={{ width: `${width}%`, height: "100%", background: "var(--ui-accent-blue)" }} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Sparkline({ data }: { data: Ga4Trend[] }) {
  if (!data || data.length === 0) return null;
  const w = 600, h = 56, pad = 4;
  const max = data.reduce((m, d) => Math.max(m, d.sessions), 0) || 1;
  const stepX = data.length > 1 ? (w - pad * 2) / (data.length - 1) : 0;
  const pts = data.map((d, i) => `${pad + i * stepX},${h - pad - (d.sessions / max) * (h - pad * 2)}`).join(" ");
  return (
    <section className="drawer-section">
      <div className="drawer-section__title">Sessions over time</div>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ width: "100%", height: 64 }}>
        <polyline points={pts} fill="none" stroke="var(--ui-accent-blue)" strokeWidth={2} />
      </svg>
      <div className="flex items-center justify-between" style={{ fontSize: 11, color: "var(--ui-text-muted)" }}>
        <span>{data[0]?.date}</span>
        <span>peak {max.toLocaleString()} / day</span>
        <span>{data[data.length - 1]?.date}</span>
      </div>
    </section>
  );
}

function Ga4Panel() {
  const [days, setDays] = useState(90);
  const [report, setReport] = useState<Ga4Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .get<{ data?: Ga4Report } & Partial<Ga4Report>>("/api/marketing/ga4", { params: { days } })
      .then((res) => {
        if (cancelled) return;
        const r = ((res as any)?.data ?? res) as Ga4Report;
        setReport(r ?? null);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load analytics");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [days]);

  const sm = report?.summary;

  return (
    <div className="space-y-4">
      <section className="drawer-section">
        <div className="flex items-center justify-between mb-3">
          <div className="drawer-section__title">Website traffic · Google Analytics</div>
          <select value={days} onChange={(e) => setDays(Number(e.target.value) || 90)} className="border rounded px-2 py-1 text-sm" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={365}>Last 365 days</option>
          </select>
        </div>
        {loading && <p style={{ color: "var(--ui-text-muted)" }}>Loading analytics…</p>}
        {error && <p role="alert" style={{ color: "#dc2626" }}>{error}</p>}
        {!loading && !error && report && !report.configured && (
          <p style={{ color: "var(--ui-text-muted)" }}>Google Analytics isn’t connected on the server yet. Once the GA4 service account is set, live users, sessions, traffic sources, landing pages, geography, and device data will appear here.</p>
        )}
        {!loading && !error && report?.configured && report.error && (
          <p role="alert" style={{ color: "#dc2626" }}>Google Analytics error: {report.error}</p>
        )}
        {!loading && !error && report?.configured && (
          <div className="flex flex-wrap gap-2">
            <StatCard label="Active users" value={(sm?.activeUsers ?? 0).toLocaleString()} />
            <StatCard label="New users" value={(sm?.newUsers ?? 0).toLocaleString()} />
            <StatCard label="Sessions" value={(sm?.sessions ?? 0).toLocaleString()} />
            <StatCard label="Page views" value={(sm?.pageViews ?? 0).toLocaleString()} />
            <StatCard label="Avg. session" value={fmtDuration(sm?.avgSessionSec ?? 0)} />
            <StatCard label="Engaged sessions" value={(sm?.engagedSessions ?? 0).toLocaleString()} />
            <StatCard label="Engagement rate" value={`${sm?.engagementRate ?? 0}%`} />
          </div>
        )}
      </section>
      {!loading && !error && report?.configured && !report.error && (
        <>
          <Sparkline data={report.trend ?? []} />
          <div className="flex flex-wrap gap-3">
            <BarList title="Acquisition channels" rows={report.channels ?? []} />
            <BarList title="Top sources / mediums" rows={report.sources ?? []} />
          </div>
          <div className="flex flex-wrap gap-3">
            <BarList title="Campaigns" rows={report.campaigns ?? []} />
            <BarList title="Ad content (utm_content)" rows={report.adContent ?? []} />
          </div>
          <div className="flex flex-wrap gap-3">
            <BarList title="Events" rows={report.events ?? []} unit="events" />
            <BarList title="New vs returning" rows={report.newVsReturning ?? []} />
          </div>
          <div className="flex flex-wrap gap-3">
            <BarList title="Top landing pages" rows={report.landingPages ?? []} />
            <BarList title="Most viewed pages" rows={report.topPages ?? []} unit="views" />
          </div>
          <div className="flex flex-wrap gap-3">
            <BarList title="Countries" rows={report.countries ?? []} />
            <BarList title="Cities" rows={report.cities ?? []} />
          </div>
          <div className="flex flex-wrap gap-3">
            <BarList title="Browsers" rows={report.browsers ?? []} />
            <BarList title="Operating systems" rows={report.operatingSystems ?? []} />
          </div>
          <div className="flex flex-wrap gap-3">
            <BarList title="Devices" rows={report.devices ?? []} />
          </div>
        </>
      )}
    </div>
  );
}


type ClarityMetric = { metricName: string; rows: Record<string, any>[] };
type ClarityProjectReport = { name: string; dashboardUrl?: string | null; days?: number; cached?: boolean; error?: string; metrics?: ClarityMetric[] };
type ClarityReport = { configured: boolean; days?: number; projects?: ClarityProjectReport[] };

// BF_PORTAL_CLARITY_LABELS_v1 - Clarity's export names (DeadClickCount, sessionsWithMetricPercentage...) shown in words.
const CLARITY_METRICS: Record<string, string> = {
  DeadClickCount: "Dead clicks", ExcessiveScroll: "Excessive scrolling", RageClickCount: "Rage clicks", QuickbackClick: "Quick backs",
  ScriptErrorCount: "Script errors", ErrorClickCount: "Error clicks", ScrollDepth: "Scroll depth", Traffic: "Traffic",
  EngagementTime: "Engagement time", Browser: "Browsers", Device: "Devices", OS: "Operating systems", Country: "Countries",
  PageTitle: "Page titles", ReferrerUrl: "Referrers", PopularPages: "Popular pages",
};
const CLARITY_KEYS: Record<string, string> = {
  sessionsCount: "Sessions", sessionsWithMetricPercentage: "Sessions affected", sessionsWithoutMetricPercentage: "Sessions not affected",
  pagesViews: "Page views", subTotal: "Count", averageScrollDepth: "Average scroll depth", totalSessionCount: "Sessions",
  totalBotSessionCount: "Bot sessions", distinctUserCount: "Users", pagesPerSessionPercentage: "Pages per session",
  totalTime: "Total time (s)", activeTime: "Active time (s)", name: "Name", url: "Page", visitsCount: "Visits",
};
function clarityMetricLabel(name: string): string { return CLARITY_METRICS[name] ?? name.replace(/([a-z])([A-Z])/g, "$1 $2"); }
function clarityRowParts(row: Record<string, unknown>): Array<[string, string]> {
  return Object.entries(row)
    .filter(([k]) => k !== "sessionsWithoutMetricPercentage")
    .map(([k, v]) => {
      const label = CLARITY_KEYS[k] ?? k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
      const n = typeof v === "number" ? v : Number(v);
      const text = /Percentage$|averageScrollDepth/.test(k) && Number.isFinite(n) ? `${Math.round(n * 10) / 10}%` : Number.isFinite(n) && String(v).includes(".") ? String(Math.round(n * 100) / 100) : String(v);
      return [label, text] as [string, string];
    });
}

function ClarityPanel() {
  const [report, setReport] = useState<ClarityReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false; setLoading(true); setError(null);
    api
      .get<{ data?: ClarityReport } & Partial<ClarityReport>>("/api/marketing/clarity", { params: { days: 3 } })
      .then((res) => { if (cancelled) return; const r = ((res as any)?.data ?? res) as ClarityReport; setReport(r ?? null); })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load Clarity"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);
  return (
    <section className="drawer-section">
      <div className="drawer-section__title">Behavior · Microsoft Clarity <span style={{ color: "var(--ui-text-muted)", fontWeight: 400, fontSize: 12 }}>· last 3 days</span></div>
      {loading && <p style={{ color: "var(--ui-text-muted)" }}>Loading Clarity…</p>}
      {error && <p role="alert" style={{ color: "#dc2626" }}>{error}</p>}
      {!loading && !error && report && !report.configured && (
        <p style={{ color: "var(--ui-text-muted)" }}>Microsoft Clarity isn’t connected on the server yet. Add a Clarity Data Export API token (one per project) and behavior metrics — sessions, engagement, scroll depth, and frustration signals (rage clicks, dead clicks, quick-backs) — will appear here. Heatmaps and session recordings open in the Clarity dashboard.</p>
      )}
      {!loading && !error && report?.configured && (report.projects ?? []).map((proj, pi) => (
        <div key={pi} style={{ marginTop: pi ? 16 : 8 }}>
          <div className="flex items-center justify-between mb-2">
            <div style={{ fontWeight: 600 }}>{proj.name}</div>
            {proj.dashboardUrl && (
              <a href={proj.dashboardUrl} target="_blank" rel="noreferrer" className="ui-button ui-button--secondary" style={{ fontSize: 12 }}>Open heatmaps & recordings →</a>
            )}
          </div>
          {proj.error && <p role="alert" style={{ color: "#dc2626", fontSize: 12 }}>{proj.error}</p>}
          {!proj.error && (proj.metrics ?? []).length === 0 && <p style={{ color: "var(--ui-text-muted)", fontSize: 12 }}>No data in the last 3 days.</p>}
          {!proj.error && (proj.metrics ?? []).length > 0 && (
            <div className="flex flex-wrap gap-3">
              {(proj.metrics ?? []).map((m, i) => (
                <div key={i} style={{ flex: "1 1 240px", minWidth: 220, border: "1px solid var(--ui-border)", borderRadius: 8, padding: 10 }}>
                  <div style={{ fontWeight: 600, marginBottom: 6 }}>{clarityMetricLabel(m.metricName)}</div>
                  {(m.rows ?? []).slice(0, 8).map((row, j) => (
                    <div key={j} style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: "4px 0", borderTop: j ? "1px solid var(--ui-border)" : "none" }}>
                      {clarityRowParts(row).map(([k, v]) => (
                        <span key={k} style={{ color: "var(--ui-text-muted)", fontSize: 12 }}>{k}: <strong style={{ color: "var(--ui-text)" }}>{v}</strong></span>
                      ))}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
          {proj.cached && <p style={{ color: "var(--ui-text-muted)", fontSize: 11, marginTop: 4 }}>Cached — Clarity allows only 10 pulls/day per project.</p>}
        </div>
      ))}
    </section>
  );
}

// BF_PORTAL_TEMPLATE_ANALYTICS_v1 - per-template sends/opens/clicks/replies from GET /api/marketing/templates/analytics.
type TemplateAnalyticsRow = { id: string; channel: string | null; name: string; sends: number; opens: number; clicks: number; replies: number };
function TemplateAnalyticsPanel() {
  const [rows, setRows] = useState<TemplateAnalyticsRow[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    api.get<{ data?: { items?: TemplateAnalyticsRow[] }; items?: TemplateAnalyticsRow[] }>("/api/marketing/templates/analytics")
      // BF_PORTAL_HIDE_TEST_TEMPLATES_v1 (Dec 23) - "test", "test 2" and "BF test" sat among the real campaigns.
      .then((r) => { if (!cancelled) setRows((r?.data?.items ?? r?.items ?? []).filter((x) => !/^(bf\s+)?test(\s*\d+)?$/i.test(String(x.name ?? "").trim()))); })
      .catch(() => { if (!cancelled) setRows([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);
  return (
    <section className="drawer-section">
      <div className="drawer-section__title mb-2">Template performance</div>
      {loading ? (
        <p style={{ color: "var(--ui-text-muted)", fontSize: "0.85rem" }}>Loading&hellip;</p>
      ) : rows.length === 0 ? (
        <p style={{ color: "var(--ui-text-muted)", fontSize: "0.85rem" }}>No templates yet. Save one in the Email or SMS tab, then send from it &mdash; stats appear here going forward.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="text-sm" style={{ width: "100%", borderCollapse: "collapse", color: "var(--ui-text)" }}>
            <thead>
              <tr style={{ textAlign: "left", color: "var(--ui-text-muted)" }}>
                <th style={{ padding: "6px 8px" }}>Template</th><th style={{ padding: "6px 8px" }}>Channel</th><th style={{ padding: "6px 8px", textAlign: "right" }}>Sends</th><th style={{ padding: "6px 8px", textAlign: "right" }}>Opens</th><th style={{ padding: "6px 8px", textAlign: "right" }}>Clicks</th><th style={{ padding: "6px 8px", textAlign: "right" }}>Replies</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} style={{ borderTop: "1px solid var(--ui-border)" }}>
                  <td style={{ padding: "6px 8px", maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.name}</td>
                  <td style={{ padding: "6px 8px", color: "var(--ui-text-muted)" }}>{(r.channel ?? "").toUpperCase()}</td>
                  <td style={{ padding: "6px 8px", textAlign: "right" }}>{r.sends}</td><td style={{ padding: "6px 8px", textAlign: "right" }}>{r.channel === "sms" ? "\u2014" : r.opens}</td><td style={{ padding: "6px 8px", textAlign: "right" }}>{r.channel === "sms" ? "\u2014" : r.clicks}</td><td style={{ padding: "6px 8px", textAlign: "right" }}>{r.replies}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const MarketingDashboard = () => {
  // BF_PORTAL_v864_CONTENT_TAB - automations moved to Settings > Content; old ?tab=automations links go there.
  const [toContent] = useState(() => new URLSearchParams(window.location.search).get("tab") === "automations");
  // BF_PORTAL_PARTNERS_TABS_v720 - ?tab=referrers (old Broker Files links land on Referrers > Brokers).
  const [tab, setTab] = useState<MarketingTab>(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "report" || t === "social" || t === "ads") return t; // BF_PORTAL_LINKEDIN_CONNECT_v1 - ?tab=ads (back from the LinkedIn Ads sign-in) // BF_PORTAL_v937_SOCIAL_POSTING - ?tab=social (back from a network sign-in) // BF_PORTAL_v874_MARKETING_TOOLS - ?tab=report|kit|scoring
    if (t === "contacts") return "contacts"; // BF_PORTAL_SHARED_CONTACTS_v1
    if (t === "email") return "email"; // BF_PORTAL_EMAIL_TAB_BACK_v1
    if (t === "flows" || t === "sequences") return "flows"; // BF_PORTAL_CRM_FLOWS_v1 - old Sequences links
    return t === "referrers" ? "referrers" : t === "apps" ? "apps" : "analytics"; // BF_PORTAL_v811_MOBILE_APPS - ?tab=apps
  });
  // BF_PORTAL_v811_MOBILE_APPS - the Mobile apps tab is Boreal Financial's client app, so it shows in the BF silo only.
  const siloName = String(useContext(SiloContext)?.silo ?? "BF").toUpperCase();
  const isBf = siloName === "BF";
  const marketingSilo = siloName === "BF" || siloName === "BI" || siloName === "SLF"; // BF_PORTAL_v874_MARKETING_TOOLS
  const tabs = MARKETING_TABS.filter((t) => (t.id !== "apps" || isBf) && (!SILO_TOOL_TABS.has(t.id) || marketingSilo));
  const [adsTab, setAdsTab] = useState<AdsTab>("story");
  const [adsService, setAdsService] = useState<AdsService>(() => (new URLSearchParams(window.location.search).get("ads") === "linkedin" ? "linkedin" : "google")); // BF_PORTAL_ADS_SERVICES_v709 // BF_PORTAL_LINKEDIN_CONNECT_v1

  if (toContent) return <Navigate to="/settings/content?section=automations" replace />;
  // BF_PORTAL_v947_BROKERAGE_SETUP - website kit, lead scoring rules and connecting social accounts are brokerage
  // set-up now (Settings). Old links, and the return from a network sign-in, land there.
  const q = new URLSearchParams(window.location.search);
  if (q.get("tab") === "kit") return <Navigate to="/settings/website-kit" replace />;
  if (q.get("tab") === "scoring") return <Navigate to="/settings/lead-scoring" replace />;
  if (q.get("tab") === "social" && q.get("social")) return <Navigate to={`/settings/social-accounts?${q.toString()}`} replace />;
  return (
    <div className="space-y-4">
      {/* BF_PORTAL_UI_REVIEW_v1 - underline tabs, like every other page */}
      <div className="flex flex-wrap" style={{ gap: 4, borderBottom: "1px solid var(--ui-border)" }} data-testid="marketing-tabs">
        {tabs.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={tab === entry.id}
            style={{ background: "none", border: "none", borderBottom: tab === entry.id ? "2px solid var(--ui-accent-blue)" : "2px solid transparent", marginBottom: -1, padding: "8px 12px", fontSize: 14, fontWeight: tab === entry.id ? 700 : 500, color: tab === entry.id ? "var(--ui-text)" : "var(--ui-text-muted)", cursor: "pointer" }}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {tab === "ads" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2" data-testid="ads-services">
            {ADS_SERVICES.map(([id, label]) => (
              <button key={id} type="button" className={`ui-button ${adsService === id ? "ui-button--primary" : "ui-button--secondary"}`} onClick={() => setAdsService(id)}>{label}</button>
            ))}
          </div>
          {adsService === "google" && (
          <div className="space-y-4">
          <div className="flex flex-wrap gap-2" data-testid="ads-google-tabs">
            {ADS_TABS.map(([id, label]) => (
              <button key={id} type="button" className={`ui-button ${adsTab === id ? "ui-button--primary" : "ui-button--secondary"}`} onClick={() => setAdsTab(id)}>{label}</button>
            ))}
          </div>
          {adsTab === "story" && <AdsStoryPanel />}
          {adsTab === "campaigns" && <div className="space-y-4"><GoogleAdsPanel /><MayaSuggestionsPanel /><DiagnosticsPanel only={["ads"]} /><UtmBuilderPanel /></div>}
          {adsTab === "negatives" && <NegativesPanel />}
          {adsTab === "visitors" && (<div className="space-y-4"><VisitorsPanel /><ClicksPanel /></div>)}
          {adsTab === "dropoff" && (<div className="space-y-4"><DropoffPanel /><AbandonedPanel /></div>)}
          {adsTab === "audiences" && (<div className="space-y-4"><AudiencesNote /><CustomerMatchPanel /><IcpBuilderPanel /></div>)}{/* BF_PORTAL_CUSTOMER_MATCH_LISTS_v711 */}
          {adsTab === "website" && (<div className="space-y-4"><Ga4Panel /><ClarityPanel /></div>)}
          {adsTab === "health" && (<div className="space-y-4"><GoogleHealthPanel /><AdsConversionStatus /><AdsConversionsPanel /><DiagnosticsPanel only={["queue", "funnel", "failures"]} /></div>)}
          </div>
          )}
          {adsService === "linkedin" && (<div className="space-y-4"><LinkedInConnectPanel /><LinkedInLeadsPanel /><LinkedInPagesPanel /><LinkedInCommentsPanel /><LinkedInEventsPanel /><LinkedInCompanyAudiencePanel /><LinkedInAdsPanel /><LinkedInSuggestionsPanel /><LinkedInConversionsPanel /><LinkedInAudiencePanel /></div>)}
          {adsService === "microsoft" && <div style={{ padding: 16, color: "var(--ui-text-muted)" }}>Microsoft Ads - coming soon.</div>}
          {adsService === "meta" && <MetaAdsPanel />}{/* BF_PORTAL_v909_META_ADS */}
          {adsService === "chatgpt" && <ChatgptAdsPanel />}{/* BF_PORTAL_v913_CHATGPT_ADS */}
        </div>
      )}
      {tab === "apps" && isBf && <MobileAppsPanel />}{/* BF_PORTAL_v811_MOBILE_APPS */}
      {/* BF_PORTAL_v874_MARKETING_TOOLS */}
      {tab === "report" && marketingSilo && <CampaignReportPanel />}
      {/* BF_PORTAL_EMAIL_TAB_BACK_v1 - the email creator and, under it, how each template performed */}
      {tab === "email" && <BrandedEmailComposer />}
      {tab === "email" && <TemplateAnalyticsPanel />}
      {tab === "links" && <LinkClicksPanel />}{/* BF_PORTAL_BF_LINKS_TAB_v15 */}
      {tab === "sms" && <SmsComposerPanel />}
      {tab === "social" && <SocialPanel />}{/* BF_PORTAL_v937_SOCIAL_POSTING */}
      {tab === "flows" && <CrmFlowsPanel silo={siloName === "SLF" ? "SLF" : "BF"} />}{/* BF_PORTAL_CRM_FLOWS_v1 */}
      {tab === "contacts" && <SharedContactsPanel />}{/* BF_PORTAL_SHARED_CONTACTS_v1 */}
      {tab === "analytics" && (
        <div className="space-y-4">
          <AnalyticsFunnel />
          <SequencePerfPanel />
        </div>
      )}
      {tab === "referrers" && <ReferrersAndBrokers initial={(() => { const s = new URLSearchParams(window.location.search).get("sub"); return s === "brokers" ? s : "referrers"; })()} />}{/* BF_PORTAL_PARTNERS_TABS_v720 */}
    </div>
  );
};

export default MarketingDashboard;
