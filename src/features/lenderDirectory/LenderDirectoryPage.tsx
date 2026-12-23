// BF_PORTAL_LENDER_DIRECTORY_v1 (Todd 2026-12-02) - every US and Canadian lender in one place. Any filter works on its
// own: "every SBA lender", "every lender that funds in Montana", or a whole deal (state, product, amount, credit...).
// Tabs: Search, Proposed changes (research, new versions and lenders' own updates waiting for review), Import.
import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { BROKER_LABELS, PRODUCT_LABELS, TYPE_LABELS, dirApi, downloadDirectoryCsv, type Filters, type SearchResult } from "./api";
import { LenderResult, REGIONS, btn, card, input, label } from "./shared";
import ChangesReview from "./ChangesReview";
import DirectoryImport from "./DirectoryImport";

const BF_BUCKETS: Array<[string, string]> = [
  ["TERM_LOAN", "Term loan"], ["LINE_OF_CREDIT", "Line of credit"], ["EQUIPMENT_FINANCE", "Equipment finance / lease"], ["SBA_GOVERNMENT", "SBA (any)"],
  ["COMMERCIAL_REAL_ESTATE", "Commercial real estate"], ["FACTORING", "Factoring"], ["PURCHASE_ORDER_FINANCE", "Purchase order finance"],
  ["ASSET_BASED_LENDING", "Asset-based lending"], ["MERCHANT_CASH_ADVANCE", "Merchant cash advance / revenue-based"], ["STARTUP_CAPITAL", "Startup capital"],
  ["MEDIA", "Media"],
];
const FILTER_KEY = "lenderDirectory.filters";

export default function LenderDirectoryPage() {
  const { user } = useAuth() as any;
  const isAdmin = user?.role === "Admin";
  const [tab, setTab] = useState<"search" | "changes" | "import">("search");
  const [draft, setDraft] = useState<Filters>(() => { try { return JSON.parse(sessionStorage.getItem(FILTER_KEY) ?? "{}"); } catch { return {}; } });
  const [filters, setFilters] = useState<Filters>(draft);
  const [includeNo, setIncludeNo] = useState(() => String(draft.broker ?? "").includes("no"));
  const [page, setPage] = useState(0);
  const facets = useQuery({ queryKey: ["lender-directory-facets"], queryFn: dirApi.facets });
  const results = useQuery<SearchResult>({ queryKey: ["lender-directory-search", filters, page], queryFn: () => dirApi.search(filters, page * 50, 50), placeholderData: keepPreviousData });
  const [csvBusy, setCsvBusy] = useState(false);
  useEffect(() => { try { sessionStorage.setItem(FILTER_KEY, JSON.stringify(filters)); } catch { /* ignore */ } }, [filters]);

  const set = (k: keyof Filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setDraft((d) => ({ ...d, [k]: e.target.value }));
  const run = (e?: React.FormEvent) => {
    e?.preventDefault();
    const everyone = "yes,referral_only,unknown,no";
    const broker = draft.broker === "all" ? everyone : draft.broker ? draft.broker : includeNo ? everyone : "";
    setPage(0); setFilters({ ...draft, broker });
  };
  const clear = () => { setDraft({}); setIncludeNo(false); setPage(0); setFilters({}); };
  const productOptions = useMemo(() => {
    const codes = Object.keys(facets.data?.products ?? {}).filter((c) => !BF_BUCKETS.some(([b]) => b === c)).sort();
    return codes.map((c) => [c, `${PRODUCT_LABELS[c] ?? c} (${facets.data?.products[c]})`] as [string, string]);
  }, [facets.data]);
  const r = results.data;
  const pending = facets.data?.pending_changes ?? 0;

  return (
    <div style={{ padding: 16, maxWidth: "var(--bf-page-max)", color: "var(--ui-text)" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>Lender directory</h1>
        <span style={{ color: "var(--ui-text-muted)", fontSize: 13 }}>
          {facets.data ? `${facets.data.total.toLocaleString()} lenders` : ""}
          {facets.data?.last_import ? ` · last loaded ${new Date(facets.data.last_import.created_at).toLocaleDateString()}${facets.data.last_import.file_name ? ` (${facets.data.last_import.file_name})` : ""}` : ""}
        </span>
      </div>
      <div role="tablist" style={{ display: "flex", gap: 6, margin: "12px 0", borderBottom: "1px solid var(--ui-border)" }}>
        {([["search", "Search"], ["changes", `Proposed changes${pending ? ` (${pending})` : ""}`], ...(isAdmin ? [["import", "Import"]] : [])] as Array<[typeof tab, string]>).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} type="button" onClick={() => setTab(k)}
            style={{ padding: "8px 12px", background: "none", border: 0, borderBottom: tab === k ? "2px solid var(--accent, #1E3A8A)" : "2px solid transparent", fontWeight: tab === k ? 600 : 400, color: "var(--ui-text)", cursor: "pointer" }}>{l}</button>
        ))}
      </div>

      {tab === "changes" ? <ChangesReview isAdmin={isAdmin} onChanged={() => { void facets.refetch(); void results.refetch(); }} /> : null}
      {tab === "import" && isAdmin ? <DirectoryImport onDone={() => { void facets.refetch(); void results.refetch(); }} /> : null}

      {tab === "search" ? (
        <>
          <form onSubmit={run} style={{ ...card, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 10 }} data-testid="dir-filters">
            <div><label style={label} htmlFor="dir-q">Name contains</label><input id="dir-q" style={input} value={draft.q ?? ""} onChange={set("q")} /></div>
            <div><label style={label} htmlFor="dir-region">Funds in (state / province)</label>
              <select id="dir-region" style={input} value={draft.region ?? ""} onChange={set("region")}>
                <option value="">Anywhere</option>
                <optgroup label="Canada">{REGIONS.filter((x) => x.country === "CA").map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</optgroup>
                <optgroup label="United States">{REGIONS.filter((x) => x.country === "US").map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</optgroup>
              </select></div>
            <div><label style={label} htmlFor="dir-country">Country</label>
              <select id="dir-country" style={input} value={draft.country ?? ""} onChange={set("country")}><option value="">Both</option><option value="CA">Canada</option><option value="US">United States</option></select></div>
            <div><label style={label} htmlFor="dir-product">Product</label>
              <select id="dir-product" style={input} value={draft.product ?? ""} onChange={set("product")}>
                <option value="">Any product</option>
                {BF_BUCKETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                {productOptions.length ? <optgroup label="Exact product">{productOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</optgroup> : null}
              </select></div>
            <div><label style={label} htmlFor="dir-type">Lender type</label>
              <select id="dir-type" style={input} value={draft.type ?? ""} onChange={set("type")}>
                <option value="">Any type</option>
                {Object.entries(facets.data?.types ?? {}).sort((a, b) => b[1] - a[1]).map(([t, n]) => <option key={t} value={t}>{TYPE_LABELS[t] ?? t} ({n})</option>)}
              </select></div>
            <div><label style={label} htmlFor="dir-broker">Broker deals</label>
              <select id="dir-broker" style={input} value={draft.broker === "yes,referral_only,unknown,no" ? "all" : draft.broker ?? ""} onChange={set("broker")}>
                <option value="">Yes, referrals or unknown</option><option value="yes">Takes broker deals only</option>
                <option value="yes,referral_only">Takes broker deals or referrals</option><option value="all">Everyone</option>
              </select></div>
            <div><label style={label} htmlFor="dir-occ">PGI (OCC 1194)</label>
              <select id="dir-occ" style={input} value={draft.occ ?? ""} onChange={set("occ")}>
                <option value="">Any</option><option value="yes">Eligible ({facets.data?.occ?.yes ?? 0})</option>
                <option value="yes,maybe">Eligible or maybe</option><option value="state_licence">State licence only</option>
              </select></div>
            <div><label style={label} htmlFor="dir-amount">Amount</label><input id="dir-amount" inputMode="numeric" style={input} placeholder="e.g. 250,000" value={draft.amount ?? ""} onChange={set("amount")} /></div>
            <div><label style={label} htmlFor="dir-credit">Credit score</label><input id="dir-credit" inputMode="numeric" style={input} placeholder="e.g. 680" value={draft.credit ?? ""} onChange={set("credit")} /></div>
            <div><label style={label} htmlFor="dir-tib">Months in business</label><input id="dir-tib" inputMode="numeric" style={input} placeholder="e.g. 24" value={draft.tib ?? ""} onChange={set("tib")} /></div>
            <div><label style={label} htmlFor="dir-revenue">Annual revenue</label><input id="dir-revenue" inputMode="numeric" style={input} placeholder="e.g. 1,000,000" value={draft.revenue ?? ""} onChange={set("revenue")} /></div>
            <div><label style={label} htmlFor="dir-industry">Industry</label><input id="dir-industry" style={input} placeholder="e.g. trucking" value={draft.industry ?? ""} onChange={set("industry")} /></div>
            <div style={{ display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 6 }}>
              <label style={{ fontSize: 13 }}><input type="checkbox" checked={draft.in_bf === "1"} onChange={(e) => setDraft((d) => ({ ...d, in_bf: e.target.checked ? "1" : "" }))} /> Only lenders in my list</label>
              {(draft.broker ?? "") === "" ? <label style={{ fontSize: 13 }}><input type="checkbox" checked={includeNo} onChange={(e) => setIncludeNo(e.target.checked)} /> Include lenders that refuse brokers</label> : null}
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
              <button type="submit" style={btn(true)}>Search</button>
              <button type="button" style={btn()} onClick={clear}>Clear</button>
            </div>
          </form>

          <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "12px 0", flexWrap: "wrap" }}>
            <strong data-testid="dir-total">{results.isFetching && !r ? "Searching…" : r ? `${r.total.toLocaleString()} lender${r.total === 1 ? "" : "s"}` : ""}</strong>
            {r ? <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>
              {Object.entries(r.by_broker).map(([k, n]) => `${BROKER_LABELS[k] ?? k}: ${n}`).join(" · ")}
            </span> : null}
            <button type="button" style={{ ...btn(), marginLeft: "auto" }} disabled={csvBusy || !r?.total}
              onClick={async () => { setCsvBusy(true); try { await downloadDirectoryCsv(filters); } finally { setCsvBusy(false); } }}>
              {csvBusy ? "Preparing…" : "Download list (CSV)"}
            </button>
          </div>
          {results.error ? <div role="alert" style={{ color: "#b91c1c" }}>{results.error instanceof Error ? results.error.message : "Search failed."}</div> : null}
          {r?.rows.map((row) => <LenderResult key={row.lender_id} row={row} />)}
          {r && r.total > 50 ? (
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
              <button type="button" style={btn()} disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</button>
              <span style={{ fontSize: 13 }}>Page {page + 1} of {Math.ceil(r.total / 50)}</span>
              <button type="button" style={btn()} disabled={(page + 1) * 50 >= r.total} onClick={() => setPage((p) => p + 1)}>Next</button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
