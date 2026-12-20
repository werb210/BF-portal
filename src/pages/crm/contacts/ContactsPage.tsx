import { formatDateTimeShort } from "@/utils/labels";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { CrmSegmentBar } from "@/components/crm/CrmSegmentBar"; // BF_PORTAL_CRM_SEGMENTS_v1
import { LeadScoreBadge, useLeadScores } from "@/components/marketing/LeadScore"; // BF_PORTAL_v874_MARKETING_TOOLS
import { Link } from "react-router-dom";
import { useCrmBase } from "@/pages/crm/crmBase"; // BF_PORTAL_v850_KS_CRM
import { api } from "@/api";
import ColumnsMenu from "@/components/crm/ColumnsMenu";
import { contactDisplayName } from "@/utils/contactName";
import { crmApi, type ContactRow } from "@/api/crm";
import { canDelete } from "@/auth/canDelete";
import { useCan } from "@/roles/permissionStore"; // BF_PORTAL_v870_CRM_DATA_MODEL
import { useSilo } from "@/hooks/useSilo";
import { useAuth } from "@/hooks/useAuth";
import { useCrmStore } from "@/state/crm.store";
import CreateContactModal from "./CreateContactModal";
import ImportContactsModal from "./ImportContactsModal";
import { crmToolbar, crmSearch, crmSelect, crmButton, crmPrimary, crmMarketingSelect } from "@/components/crm/crmToolbar"; // BF_PORTAL_CRM_TOOLBAR_ONE_ROW_v1
import { useBfCrmBackend } from "@/components/crm/unified/crmUnifiedApi"; // BF_PORTAL_v856_CRM_UNIFY
import { CrmBulkTagActions, CrmTagChips, CrmTagViewBy, useTagCatalogue } from "@/components/crm/unified/CrmTags"; // BF_PORTAL_v856_CRM_UNIFY
import { exportFileName, fetchAllRows, rowsToCsv, saveCsv, type ExportColumn } from "@/pages/crm/crmExport"; // BF_PORTAL_v907_CRM_EXPORT
import { bulkDeleteMessage, skippedFrom } from "@/pages/crm/bulkDeleteResult"; // BF_PORTAL_v907_PARTIAL_BULK_DELETE
import { refusedDeleteMessage } from "@/retention/retention"; // BF_PORTAL_v855_RETENTION
import CustomFieldFilters from "@/crmFields/CustomFieldFilters"; // BF_PORTAL_v870_CRM_DATA_MODEL
import { useCustomFieldColumns } from "@/crmFields/useCustomFieldColumns"; // BF_PORTAL_v870_CRM_DATA_MODEL
import { displayValue, filterParams, type CustomFilter } from "@/crmFields/customFieldsApi";
import SavedViewsBar, { type ViewFilters } from "./SavedViewsBar"; // BF_PORTAL_CRM_SAVED_VIEWS_v1
import ReachFilter, { asReach, type Reach } from "@/pages/crm/ReachFilter"; // BF_PORTAL_CRM_REACH_FILTER_v1
import LinksFilter, { asLinks, type Links } from "@/pages/crm/LinksFilter"; // BF_PORTAL_LINKS_FILTER_v1
import { confirmAction } from "@/lib/confirmAction";

type SortCol = "name" | "company_name" | "tags" | "lead_status" | "owner_name" | "marketing_contact" | "created_at" | `cf_${string}`; // BF_PORTAL_CRM_COLUMNS_MATCH_v1


// v884: onUnfilteredTotal lets the CRM tab show the same number as the pager. The server's /api/crm/counts also counts
// archived (merged) contacts, which the list hides, so the two disagreed (2,501 vs 2,467).
// BF_PORTAL_v958_MARKETING_CONTACTS - "Unsubscribed" is its own answer: that person took themselves off, and cannot be put back.
// BF_PORTAL_CRM_MARKETING_REASON_v1 (Todd 2026-11-30) - say why: a bounced address or spam report is not an unsubscribe.
const BLOCK_LABEL: Record<string, string> = {
  bounced: "Bad email (bounced)", spam: "Marked as spam", unsubscribed: "Unsubscribed",
  unsubscribed_all: "Unsubscribed from all Boreal email", opted_out: "Opted out by staff",
};
export function marketingLabel(r: { marketing_contact?: boolean | null; marketing_opt_out?: boolean | null; marketing_block?: string | null }): string {
  if (r.marketing_opt_out === true) return BLOCK_LABEL[r.marketing_block ?? ""] ?? "Unsubscribed";
  if (r.marketing_contact === false) return "No";
  // BF_PORTAL_MARKETING_ONLY_UNSUBSCRIBES_v1 - still a marketing contact, but email can't be sent to that address.
  if (r.marketing_block === "bounced") return "Yes - bad email (bounced)";
  if (r.marketing_block === "spam") return "Yes - marked as spam (not emailed)";
  return "Yes";
}

function blockedText(b: { bounced: number; spam: number; unsubscribed: number; opted_out: number }): string {
  const parts = [
    b.unsubscribed ? `${b.unsubscribed.toLocaleString()} unsubscribed` : "",
    b.bounced ? `${b.bounced.toLocaleString()} bad email addresses (bounced)` : "",
    b.spam ? `${b.spam.toLocaleString()} marked as spam` : "",
    b.opted_out ? `${b.opted_out.toLocaleString()} opted out by staff` : "",
  ].filter(Boolean);
  return parts.length ? `; ${parts.join("; ")}` : "";
}

export default function ContactsPage({ onUnfilteredTotal }: { onUnfilteredTotal?: (n: number) => void } = {}) {
  const { silo } = useSilo();
  const crmBase = useCrmBase(); // BF_PORTAL_v850_KS_CRM
  const { user } = useAuth();
  const roleCan = { create: useCan("contacts", "create"), del: useCan("contacts", "delete"), exp: useCan("contacts", "export") }; // BF_PORTAL_v870_CRM_DATA_MODEL
  const showDelete = canDelete(user?.role as any) && roleCan.del;
  const isAdmin = user?.role === "Admin";
  // BF_PORTAL_CRM_FILTER_PERSIST_v1 - remember the list view (tag/owner/search/sort/page) so
  // opening a contact and hitting Back restores it instead of resetting to the default view.
  const savedFilters = useMemo<Record<string, unknown>>(() => {
    try { return JSON.parse(sessionStorage.getItem("crm.contacts.filters") || "{}") as Record<string, unknown>; } catch { return {}; }
  }, []);
  const [rows, setRows] = useState<ContactRow[]>([]);
  const [q, setQ] = useState<string>(typeof savedFilters.q === "string" ? savedFilters.q : "");
  const [owners, setOwners] = useState<Array<{ id: string; first_name?: string; last_name?: string }>>([]);
  const [ownerId, setOwnerId] = useState<string>(typeof savedFilters.ownerId === "string" ? savedFilters.ownerId : "");
  const [tagFilter, setTagFilter] = useState<string>(typeof savedFilters.tagFilter === "string" ? savedFilters.tagFilter : ""); // BF_PORTAL_BLOCK_v806_TAG_FILTER
  const [sort, setSort] = useState<{ col: SortCol; dir: "asc" | "desc" }>(() => {
    const sv = savedFilters.sort as { col?: SortCol; dir?: "asc" | "desc" } | undefined;
    return sv && typeof sv.col === "string" ? { col: sv.col, dir: sv.dir === "asc" ? "asc" : "desc" } : { col: "created_at", dir: "desc" };
  });
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  // BF_PORTAL_BF_CONTACTS_PAGER_v1 - the server has always supported ?page/&pageSize
  // (GET /api/crm/contacts, default 200, max 500) and BI already ships a pager, but
  // BF never sent a page at all - so it silently showed only the FIRST 200 contacts
  // with no way to reach the rest. With 2,777 contacts that hid ~93% of the list.
  const [crmPage, setCrmPage] = useState<number>(typeof savedFilters.crmPage === "number" && savedFilters.crmPage > 0 ? savedFilters.crmPage : 1);
  // BF_PORTAL_CRM_TOTALS_v1 - v3 inferred hasNext from "a full page came back", which
  // mis-fires on exact multiples of the page size (a dead Next click onto an empty
  // page). The server now returns a real total, so paging is exact and we can show
  // the range.
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [tagInput, setTagInput] = useState("");
  const [busyMass, setBusyMass] = useState<"delete" | "tag" | "active" | "assign" | "marketing" | null>(null);
  // BF_PORTAL_v958_MARKETING_CONTACTS - only marketing contacts get campaign emails / texts.
  const [marketingFilter, setMarketingFilter] = useState<"" | "yes" | "no">(savedFilters.marketingFilter === "yes" || savedFilters.marketingFilter === "no" ? savedFilters.marketingFilter : "");
  const [reach, setReach] = useState<Reach>(asReach(savedFilters.reach)); // BF_PORTAL_CRM_REACH_FILTER_v1
  const [links, setLinks] = useState<Links>(asLinks(savedFilters.links, "contact")); // BF_PORTAL_LINKS_FILTER_v1
  const [mkSummary, setMkSummary] = useState<{ total: number; marketing: number; emailable: number; unsubscribed: number; noEmail: number; blocked?: { bounced: number; spam: number; unsubscribed: number; opted_out: number } | null; budget: { allowance: number; used: number; remaining: number | null; addon: boolean } | null } | null>(null);
  const [assignOwnerId, setAssignOwnerId] = useState("");
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(new Set());
  // BF_PORTAL_v870_CRM_DATA_MODEL - custom field columns (chosen in Columns) and filters.
  const [cfFilters, setCfFilters] = useState<CustomFilter[]>(Array.isArray(savedFilters.cfFilters) ? (savedFilters.cfFilters as CustomFilter[]) : []);
  const cf = useCustomFieldColumns("contact");
  const cfParamKey = JSON.stringify(cfFilters);
  const crmBackend = useBfCrmBackend(); // BF_PORTAL_v856_CRM_UNIFY
  const { catalogue: tagCatalogue, reload: reloadTags } = useTagCatalogue(crmBackend, refreshKey); // BF_PORTAL_v856_CRM_UNIFY
  const toggleCol = (k: string) => setHiddenCols((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await api.get<{ users?: Array<{ id: string; first_name?: string; last_name?: string }> } | Array<{ id: string; first_name?: string; last_name?: string }>>("/api/users");
        const list = Array.isArray(r) ? r : (r?.users ?? []);
        if (!cancelled) setOwners(list);
      } catch {
        if (!cancelled) setOwners([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErr(null);
    (async () => {
      try {
        const r = await crmApi.listContactsPaged({ // BF_PORTAL_CRM_TOTALS_v1
          silo: String(silo).toLowerCase(),
          // v193_contact_search: server reads `search` not `q`.
          search: q,
          q,
          sort: `${sort.col}:${sort.dir}`,
          owner_id: ownerId || undefined,
          tag: tagFilter || undefined, // BF_PORTAL_BLOCK_v806_TAG_FILTER
          marketing: marketingFilter || undefined, // BF_PORTAL_v958_MARKETING_CONTACTS
          reach: reach || undefined, // BF_PORTAL_CRM_REACH_FILTER_v1
          links: links || undefined, // BF_PORTAL_LINKS_FILTER_v1
          page: crmPage, // BF_PORTAL_BF_CONTACTS_PAGER_v1
          pageSize: CONTACTS_PAGE_SIZE,
          ...filterParams(cfFilters), // BF_PORTAL_v870_CRM_DATA_MODEL
        });
        if (!cancelled) {
          setRows(r.rows); setTotal(r.total);
          if (!q.trim() && !ownerId && !tagFilter && cfFilters.length === 0 && typeof r.total === "number") onUnfilteredTotal?.(r.total);
        }
      } catch (e: any) {
        if (!cancelled) setErr(e?.message ?? "Could not load contacts.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [silo, q, sort.col, sort.dir, ownerId, tagFilter, refreshKey, crmPage, cfParamKey, marketingFilter, reach, links]); // eslint-disable-line react-hooks/exhaustive-deps

  // BF_PORTAL_v958_MARKETING_CONTACTS - how many contacts are marketing contacts (and, where a plan sets one, the month's allowance).
  useEffect(() => {
    let cancelled = false;
    Promise.resolve(typeof crmApi.marketingSummary === "function" ? crmApi.marketingSummary() : null).then((m) => {
      if (cancelled) return;
      const ok = m && typeof m.total === "number" && typeof m.marketing === "number";
      const b = ok && m.budget && typeof m.budget.allowance === "number" ? { ...m.budget, used: Number(m.budget.used ?? 0) } : null;
      setMkSummary(ok ? { total: m.total, marketing: m.marketing, emailable: Number(m.emailable ?? 0), unsubscribed: Number(m.unsubscribed ?? 0), noEmail: Number(m.no_email ?? 0), blocked: m.blocked ?? null, budget: b } : null);
    }).catch(() => { if (!cancelled) setMkSummary(null); });
    return () => { cancelled = true; };
  }, [refreshKey, silo]);

  // BF_PORTAL_BF_CONTACTS_PAGER_v1 - any change to the filters/sort re-queries from
  // the top; staying on page 7 of a now-2-page result would render an empty table.
  // BF_PORTAL_CRM_FILTER_PERSIST_v1 - save the view on change, and don't clobber the
  // restored page on the initial mount (only reset to page 1 when filters actually change).
  useEffect(() => {
    try { sessionStorage.setItem("crm.contacts.filters", JSON.stringify({ q, ownerId, tagFilter, sort, crmPage, cfFilters, marketingFilter, reach, links })); } catch { /* ignore */ }
  }, [q, ownerId, tagFilter, sort, crmPage, cfFilters, marketingFilter, reach, links]);
  const filtersMountRef = useRef(false);
  useEffect(() => {
    if (!filtersMountRef.current) { filtersMountRef.current = true; return; }
    setCrmPage(1);
  }, [silo, q, sort.col, sort.dir, ownerId, tagFilter, cfParamKey, marketingFilter, reach, links]); // eslint-disable-line react-hooks/exhaustive-deps

  // BF_PORTAL_CRM_TOTALS_v1 - exact, from the server's total.
  const hasNext = crmPage * CONTACTS_PAGE_SIZE < total;
  const rangeStart = total === 0 ? 0 : (crmPage - 1) * CONTACTS_PAGE_SIZE + 1;
  const rangeEnd = Math.min(crmPage * CONTACTS_PAGE_SIZE, total);

  const onSort = (col: SortCol) =>
    setSort(s => ({ col, dir: s.col === col && s.dir === "asc" ? "desc" : "asc" }));

  const sortIndicator = (col: SortCol) =>
    sort.col === col ? (sort.dir === "asc" ? " ↑" : " ↓") : "";
  function toggleSel(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  async function massDelete() {
    if (!isAdmin || selected.size === 0) return;
    if (!(await confirmAction(`Hard-delete ${selected.size} contact(s)? This cannot be undone. Use only for Apollo imports — never for applicants.`))) return;
    setBusyMass("delete");
    try {
      const r = await crmApi.bulkDeleteContacts(Array.from(selected));
      setSelected(new Set());
      setRefreshKey((k) => k + 1);
      // BF_PORTAL_v907_PARTIAL_BULK_DELETE - say which were left and why.
      const skipped = skippedFrom(r);
      if (skipped.length) window.alert(bulkDeleteMessage("contact", Number((r as { deleted?: number })?.deleted ?? 0), skipped));
    } catch (err) {
      const skipped = skippedFrom(err);
      if (skipped.length && !refusedDeleteMessage(err)) { window.alert(bulkDeleteMessage("contact", 0, skipped)); return; }
      // BF_PORTAL_CONTACT_DELETE_MESSAGE_v689 - the server refuses (409) to delete a contact that is on an
      // application. Say so plainly instead of showing a bare error code.
      const e = err as { status?: number; details?: unknown; message?: string };
      const blocked = e?.status === 409 || /409|fk_protected/i.test(String(e?.message ?? "") + JSON.stringify(e?.details ?? ""));
      const kept = refusedDeleteMessage(err); // BF_PORTAL_v855_RETENTION - a legal hold blocks the batch
      window.alert(kept ? kept : blocked
        ? "This contact is on an application, so it can't be deleted. To fix a wrong phone number or name, open the contact and edit it instead."
        : `Mass delete failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally { setBusyMass(null); }
  }
  async function massTag() {
    if (!isAdmin || selected.size === 0 || !tagInput.trim()) return;
    if (!(await confirmAction(`Apply tag "${tagInput.trim()}" to ${selected.size} contact(s)? Tags can trigger background jobs (lender/applicant fan-out).`))) return;
    setBusyMass("tag");
    try {
      await crmApi.bulkTagContacts(Array.from(selected), tagInput.trim());
      setSelected(new Set());
      setTagInput("");
      setRefreshKey((k) => k + 1);
    } catch (err) {
      window.alert(`Mass tag failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally { setBusyMass(null); }
  }


  // BF_PORTAL_BLOCK_v802_ACTIVE_TAG — one-click "active" tag (consistent lowercase, no typos).
  async function tagActive() {
    // BF_PORTAL_BLOCK_v827_TAG_ACTIVE_NO_CONFIRM — drop window.confirm(): iPad/iOS Safari
    // (especially in standalone/PWA mode) suppresses JS confirm dialogs, so confirm() returned
    // false and the tag silently never applied. "Active" is a benign, reversible tag, so no
    // confirmation is needed.
    if (!isAdmin || selected.size === 0) return;
    setBusyMass("active");
    try {
      await crmApi.bulkTagContacts(Array.from(selected), "active");
      setSelected(new Set());
      setRefreshKey((k) => k + 1);
    } catch (err) {
      window.alert(`Tag failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally { setBusyMass(null); }
  }

  // BF_PORTAL_v958_MARKETING_CONTACTS
  async function massMarketing(marketing: boolean) {
    if (!isAdmin || selected.size === 0) return;
    setBusyMass("marketing");
    try {
      const r = await crmApi.bulkMarketingContacts({ ids: Array.from(selected) }, marketing);
      if (marketing && (r?.skipped_unsubscribed ?? 0) > 0) window.alert(`${r.skipped_unsubscribed} of these unsubscribed from marketing and were left out.`);
      setSelected(new Set());
      setRefreshKey((k) => k + 1);
    } catch (err) {
      window.alert(`Could not change marketing contacts: ${err instanceof Error ? err.message : String(err)}`);
    } finally { setBusyMass(null); }
  }
  // Everyone shown by the current tag filter at once (all pages, not just the ticked rows).
  async function tagMarketing(marketing: boolean) {
    if (!isAdmin || !tagFilter) return;
    setBusyMass("marketing");
    try {
      const r = await crmApi.bulkMarketingContacts({ tags: tagFilter.split(",").filter(Boolean) }, marketing);
      window.alert(`${(r?.updated ?? 0).toLocaleString()} contact(s) ${marketing ? "are now" : "are no longer"} marketing contacts.`);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      window.alert(`Could not change marketing contacts: ${err instanceof Error ? err.message : String(err)}`);
    } finally { setBusyMass(null); }
  }

  async function massAssign() {
    if (!isAdmin || selected.size === 0 || !assignOwnerId) return;
    setBusyMass("assign");
    try {
      await crmApi.bulkAssignContacts(Array.from(selected), assignOwnerId);
      setSelected(new Set());
      setAssignOwnerId("");
      setRefreshKey((k) => k + 1);
    } catch (err) {
      window.alert(`Mass assign failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally { setBusyMass(null); }
  }

  // BF_PORTAL_v874_MARKETING_TOOLS - lead scores next to each name (the silo's rules; only contacts you may see).
  const scoreIds = useMemo(() => rows.map((r) => r.id), [rows]);
  const leadScores = useLeadScores(scoreIds);
  // BF_PORTAL_v907_CRM_EXPORT - every contact matching the current view, in the columns shown.
  const [exporting, setExporting] = useState<string | null>(null);
  async function exportAll() {
    setExporting("Preparing…");
    try {
      const all = await fetchAllRows<ContactRow>((p, size) => crmApi.listContactsPaged({
        silo: String(silo).toLowerCase(), search: q, q, sort: `${sort.col}:${sort.dir}`, owner_id: ownerId || undefined,
        tag: tagFilter || undefined, marketing: marketingFilter || undefined, reach: reach || undefined, links: links || undefined, page: p, pageSize: size, ...filterParams(cfFilters),
      }), (n, t) => setExporting(`Preparing ${n.toLocaleString()} of ${t.toLocaleString()}…`));
      if (!all.length) { window.alert("No contacts match this view, so there is nothing to export."); return; }
      const cols: ExportColumn<ContactRow>[] = [
        { label: "Name", value: (r) => contactDisplayName(r.name, { company: r.company_name, email: r.email }) },
        { label: "Email", value: (r) => r.email },
        { label: "Phone", value: (r) => r.phone },
        ...(!hiddenCols.has("company_name") ? [{ label: "Company", value: (r: ContactRow) => r.company_name }] : []),
        ...(!hiddenCols.has("tags") ? [{ label: "Tags", value: (r: ContactRow) => r.tags }] : []),
        ...(!hiddenCols.has("lead_status") ? [{ label: "Lead status", value: (r: ContactRow) => r.lead_status ?? "New" }] : []),
        ...(!hiddenCols.has("owner_name") ? [{ label: "Owner", value: (r: ContactRow) => r.owner_name }] : []),
        ...(!hiddenCols.has("marketing_contact") ? [{ label: "Marketing contact", value: (r: ContactRow) => marketingLabel(r) }] : []),
        ...cf.shown.map((f) => ({ label: f.label, value: (r: ContactRow) => displayValue(f, (r as { custom_fields?: Record<string, unknown> }).custom_fields?.[f.name]) })),
        { label: "Create date", value: (r) => r.created_at },
      ];
      await saveCsv(exportFileName("contacts"), rowsToCsv(all, cols));
    } catch (e) {
      if ((e as { name?: string })?.name !== "AbortError") window.alert(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setExporting(null); }
  }

  const tableRows = useMemo(() => rows.map(r => (
    <tr key={r.id} style={trStyle}>
      {isAdmin && (
        <td style={{ padding: "8px 0", textAlign: "center" }}>
          <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggleSel(r.id)} />
        </td>
      )}
      <td style={tdStyle}>
        <Link to={`${crmBase}/contacts/${r.id}`} style={linkStyle}>{contactDisplayName(r.name, { company: r.company_name, email: r.email })}</Link>
        {leadScores[r.id] && <> <LeadScoreBadge score={leadScores[r.id]!} /></>}
      </td>
      {!hiddenCols.has("company_name") && <td style={tdStyle}>{r.company_name ?? "—"}</td>}
      {!hiddenCols.has("tags") && (
      <td style={tdStyle}>{/* BF_PORTAL_BLOCK_v811_TAGS_COLUMN */}
        <CrmTagChips tags={r.tags} catalogue={tagCatalogue} />{/* BF_PORTAL_v856_CRM_UNIFY */}
      </td>
      )}
      {!hiddenCols.has("lead_status") && (
      <td style={tdStyle}>{(
        r.lead_status === "applicant" ||
        ((r as any).types_of_financing ?? []).includes("APPLICANT") ||
        Number((r as any).applications_count ?? 0) > 0
          ? "Applicant"
          : r.lead_status === "lender"
          ? "Lender"
          : (r.lead_status ?? "New")
      )}</td>
      )}
      {!hiddenCols.has("owner_name") && <td style={tdStyle}>{r.owner_name ?? "—"}</td>}
      {!hiddenCols.has("marketing_contact") && <td style={tdStyle} data-testid="marketing-cell">{marketingLabel(r)}</td>}{/* BF_PORTAL_v958_MARKETING_CONTACTS */}
      {cf.shown.map((f) => <td key={f.name} style={tdStyle}>{displayValue(f, (r as { custom_fields?: Record<string, unknown> }).custom_fields?.[f.name]) || "—"}</td>)}{/* BF_PORTAL_v870_CRM_DATA_MODEL */}
      <td style={tdStyle}>{formatDateTimeShort(r.created_at)}</td>
    </tr>
  )), [isAdmin, rows, selected, hiddenCols, crmBase, tagCatalogue, cf.shown, leadScores]); // BF_PORTAL_v856_CRM_UNIFY BF_PORTAL_v874_MARKETING_TOOLS

  // BF_PORTAL_CRM_SAVED_VIEWS_v1 - the filters on screen, and applying a saved view's filters.
  const currentView: ViewFilters = {
    ...(q.trim() ? { q: q.trim() } : {}), ...(tagFilter ? { tag: tagFilter } : {}), ...(ownerId ? { ownerId } : {}),
    ...(marketingFilter ? { marketing: marketingFilter } : {}), ...(reach ? { reach } : {}), ...(cfFilters.length ? { custom: cfFilters } : {}),
  };
  const applyView = (f: ViewFilters) => {
    setQ(f.q ?? ""); setTagFilter(f.tag ?? ""); setOwnerId(f.ownerId ?? "");
    setMarketingFilter(f.marketing === "yes" || f.marketing === "no" ? f.marketing : "");
    setReach(asReach(f.reach));
    setCfFilters(Array.isArray(f.custom) ? (f.custom as CustomFilter[]) : []);
  };

  return (
    <div style={page}>
      <SavedViewsBar current={currentView} onApply={applyView} canRemove={(v) => isAdmin || (!!user?.id && v.created_by === user.id)} />
      <div style={crmToolbar}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search contacts"
          aria-label="Search contacts"
          style={crmSearch}
        />
        <select
          data-testid="owner-filter"
          value={ownerId}
          onChange={(e) => {
            const value = e.target.value;
            setOwnerId(value);
            useCrmStore.setState((state) => ({
              ...state,
              filters: { ...state.filters, owner: value || null },
            }));
          }}
          style={crmSelect}
          aria-label="Owner"
        >
          <option value="">Owner</option>
          {owners.map((o) => (
            <option key={o.id} value={o.id}>{`${o.first_name ?? ""} ${o.last_name ?? ""}`.trim() || o.id}</option>
          ))}
        </select>
        {/* BF_PORTAL_v958_MARKETING_CONTACTS */}
        <select data-testid="marketing-filter" value={marketingFilter} onChange={(e) => setMarketingFilter(e.target.value as "" | "yes" | "no")} style={crmMarketingSelect} aria-label="Marketing">
          {/* BF_PORTAL_MARKETING_TWO_OPTIONS_v1 - a contact is a marketing contact or it is not: the list offers just those
              two. "Marketing" is only the label shown until one is picked (hidden from the list); x clears it. */}
          <option value="" hidden>Marketing</option>
          <option value="yes">Marketing contacts</option>
          <option value="no">Non-marketing contacts</option>
        </select>
        {marketingFilter && (
          <button type="button" onClick={() => setMarketingFilter("")} style={{ ...crmButton, padding: "0 10px" }} aria-label="Clear marketing filter" title="Show all contacts" data-testid="marketing-filter-clear">×</button>
        )}
        <ReachFilter value={reach} onChange={setReach} style={crmMarketingSelect} clearStyle={{ ...crmButton, padding: "0 10px" }} />
        <LinksFilter entity="contact" value={links} onChange={setLinks} style={crmMarketingSelect} clearStyle={{ ...crmButton, padding: "0 10px" }} />
        {roleCan.exp && <button style={crmButton} disabled={exporting !== null} onClick={() => void exportAll()} data-testid="contacts-export">{exporting ?? "Export"}</button>}
        <ColumnsMenu options={[{ key: "company_name", label: "Company" }, { key: "tags", label: "Tags" }, { key: "lead_status", label: "Lead status" }, { key: "owner_name", label: "Owner" }, { key: "marketing_contact", label: "Marketing" }, ...cf.columnOptions]} hidden={cf.hiddenWith(hiddenCols)} onToggle={(k) => (cf.isCfKey(k) ? cf.toggle(k) : toggleCol(k))} style={crmButton} />
        {roleCan.create && <button onClick={() => setImportOpen(true)} style={crmButton}>Import</button>}
        {/* BF_PORTAL_v907_SEGMENT_RESET - a segment replaces the whole view (anything it does not set goes back to the
            default), and "All contacts" clears it. Before, filters a segment did not mention stayed on, so choosing
            another segment or clearing it never returned to all contacts. */}
        <CrmSegmentBar current={{ q, ownerId, tagFilter, sort, cfFilters }} onApply={(f) => {
          setQ(typeof f.q === "string" ? f.q : "");
          setOwnerId(typeof f.ownerId === "string" ? f.ownerId : "");
          setTagFilter(typeof f.tagFilter === "string" ? f.tagFilter : "");
          setSort(f.sort && typeof f.sort === "object" ? (f.sort as { col: SortCol; dir: "asc" | "desc" }) : { col: "created_at", dir: "desc" });
          setCfFilters(Array.isArray(f.cfFilters) ? (f.cfFilters as CustomFilter[]) : []);
          useCrmStore.setState((state) => ({ ...state, filters: { ...state.filters, owner: (typeof f.ownerId === "string" && f.ownerId) || null } }));
          setCrmPage(1);
        }} allLabel="All contacts" />
        <button onClick={() => setCreateOpen(true)} style={crmPrimary} aria-label="Create contact">+ Contact</button>
      </div>
      {/* BF_PORTAL_v856_CRM_UNIFY - the shared View-by chips; several tags = any of them. */}
      <CrmTagViewBy backend={crmBackend} entity="contact" value={tagFilter ? tagFilter.split(",") : []}
        onChange={(next) => setTagFilter(next.join(","))} catalogue={tagCatalogue} onCatalogueChanged={reloadTags} />
      <CustomFieldFilters fields={cf.fields} value={cfFilters} onChange={setCfFilters} />{/* BF_PORTAL_v870_CRM_DATA_MODEL */}
      {/* BF_PORTAL_v958_MARKETING_CONTACTS - who gets marketing. Pick them here: tick rows, or filter by a tag and mark everyone with it. */}
      {mkSummary && (
        <div data-testid="marketing-summary" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", padding: "10px 12px", border: "1px solid var(--ui-border)", borderRadius: 8, marginBottom: 12, fontSize: 13, background: "var(--ui-surface-strong)" }}>
          {/* BF_PORTAL_UI_REVIEW_v1 - figures, not a sentence */}
          <span><strong>{mkSummary.emailable.toLocaleString()}</strong> can be emailed</span>
          {mkSummary.noEmail > 0 && <span style={{ color: "var(--ui-text-muted)" }}><strong>{mkSummary.noEmail.toLocaleString()}</strong> have no email</span>}
          {mkSummary.unsubscribed > 0 && <span style={{ color: "var(--ui-text-muted)" }}><strong>{mkSummary.unsubscribed.toLocaleString()}</strong> unsubscribed</span>}
          <span style={{ color: "var(--ui-text-muted)" }} title={mkSummary.blocked ? blockedText(mkSummary.blocked).replace(/^;\s*/, "") : undefined}>{mkSummary.marketing.toLocaleString()} of {mkSummary.total.toLocaleString()} are marketing contacts</span>
          {mkSummary.budget && (
            <span style={{ color: mkSummary.budget.remaining !== null && mkSummary.emailable > mkSummary.budget.remaining ? "#b45309" : "var(--ui-text-muted)" }}>
              {mkSummary.budget.addon
                ? `${mkSummary.budget.used.toLocaleString()} campaign emails sent this month (Marketing add-on: no stop).`
                : `${(mkSummary.budget.remaining ?? 0).toLocaleString()} of ${mkSummary.budget.allowance.toLocaleString()} campaign emails left this month.`}
              {!mkSummary.budget.addon && mkSummary.budget.remaining !== null && mkSummary.emailable > mkSummary.budget.remaining ? " An email to every marketing contact would go over." : ""}
            </span>
          )}
          {isAdmin && tagFilter && (
            <span style={{ display: "flex", gap: 6, marginLeft: "auto" }}>
              <button disabled={busyMass !== null} onClick={() => void tagMarketing(true)} style={{ padding: "5px 10px", borderRadius: 6, border: "1px solid var(--ui-border)", background: "#fff", cursor: "pointer", fontSize: 12 }}>Make everyone with this tag marketing</button>
              <button disabled={busyMass !== null} onClick={() => void tagMarketing(false)} style={{ padding: "5px 10px", borderRadius: 6, border: "1px solid var(--ui-border)", background: "#fff", cursor: "pointer", fontSize: 12 }}>Make everyone with this tag not marketing</button>
            </span>
          )}
        </div>
      )}
      {isAdmin && selected.size > 0 && (
        <div style={{ display: "flex", gap: 8, padding: 12, background: "#fef3c7", border: "1px solid #fde68a", borderRadius: 8, marginBottom: 12, alignItems: "center" }}>
          <span style={{ fontWeight: 600, fontSize: 13 }}>{selected.size} selected</span>
          <button disabled={busyMass !== null} onClick={massDelete} style={{ padding: "6px 12px", borderRadius: 6, background: "#dc2626", color: "#fff", border: 0, cursor: "pointer", fontSize: 13 }}>{busyMass === "delete" ? "Deleting…" : "Delete"}</button>
          {/* BF_PORTAL_v856_CRM_UNIFY - Tag as... and Remove tag (Active included), same as every CRM. */}
          <CrmBulkTagActions backend={crmBackend} entity="contact" ids={Array.from(selected)} catalogue={tagCatalogue}
            onDone={() => { setSelected(new Set()); setRefreshKey((k) => k + 1); }} />
          {/* BF_PORTAL_v958_MARKETING_CONTACTS */}
          <button disabled={busyMass !== null} onClick={() => void massMarketing(true)} data-testid="bulk-marketing-yes" style={{ padding: "6px 12px", borderRadius: 6, background: "var(--ui-surface-strong)", border: "1px solid var(--ui-border)", cursor: "pointer", fontSize: 13 }}>{busyMass === "marketing" ? "Saving…" : "Make marketing"}</button>
          <button disabled={busyMass !== null} onClick={() => void massMarketing(false)} data-testid="bulk-marketing-no" style={{ padding: "6px 12px", borderRadius: 6, background: "var(--ui-surface-strong)", border: "1px solid var(--ui-border)", cursor: "pointer", fontSize: 13 }}>Not marketing</button>
          <select value={assignOwnerId} onChange={(e) => setAssignOwnerId(e.target.value)} style={{ padding: "6px 10px", border: "1px solid var(--ui-border)", borderRadius: 6, fontSize: 13, background: "var(--ui-surface-strong)" }}>
            <option value="">Assign owner…</option>
            {owners.map((o) => (<option key={o.id} value={o.id}>{`${o.first_name ?? ""} ${o.last_name ?? ""}`.trim() || o.id}</option>))}
          </select>
          <button disabled={busyMass !== null || !assignOwnerId} onClick={massAssign} style={{ padding: "6px 12px", borderRadius: 6, background: "var(--accent)", color: "#fff", border: 0, cursor: assignOwnerId ? "pointer" : "not-allowed", fontSize: 13 }}>{busyMass === "assign" ? "Assigning…" : "Assign"}</button>
          <button onClick={() => setSelected(new Set())} style={{ padding: "6px 12px", borderRadius: 6, background: "var(--ui-surface-strong)", border: "1px solid var(--ui-border)", cursor: "pointer", fontSize: 13 }}>Clear</button>
        </div>
      )}

      {/* BF_PORTAL_BF_CONTACTS_PAGER_v1 - same Prev/Next control BI already uses. */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 12, marginBottom: 12 }}>
        <span style={{ fontSize: 13, color: "var(--ui-text-muted)" }}>
          {total === 0 ? "No contacts" : `${rangeStart}-${rangeEnd} of ${total.toLocaleString()}`}
        </span>
        <button type="button" disabled={crmPage <= 1} onClick={() => setCrmPage((p) => Math.max(1, p - 1))} style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid var(--ui-border)", background: crmPage <= 1 ? "var(--ui-surface-muted)" : "#fff", color: "var(--ui-accent-blue)", fontWeight: 600, cursor: crmPage <= 1 ? "default" : "pointer", opacity: crmPage <= 1 ? 0.4 : 1 }}>Prev</button>
        <button type="button" disabled={!hasNext} onClick={() => setCrmPage((p) => p + 1)} style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid var(--ui-border)", background: !hasNext ? "var(--ui-surface-muted)" : "#fff", color: "var(--ui-accent-blue)", fontWeight: 600, cursor: !hasNext ? "default" : "pointer" }}>Next</button>
      </div>
      <table style={table}>
        <thead>
          <tr style={theadRow}>
            {isAdmin && (
              <th style={{ width: 32, padding: "8px 0" }}>
                <input type="checkbox" checked={selected.size > 0 && rows.length > 0 && rows.every((c) => selected.has(c.id))} onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((c) => c.id)) : new Set())} />
              </th>
            )}
            <Th onClick={() => onSort("name")}>Name{sortIndicator("name")}</Th>
            {!hiddenCols.has("company_name") && <Th onClick={() => onSort("company_name")}>Company{sortIndicator("company_name")}</Th>}
            {!hiddenCols.has("tags") && <Th onClick={() => onSort("tags")}>Tags{sortIndicator("tags")}</Th>}{/* BF_PORTAL_BLOCK_v811_TAGS_COLUMN */}
            {!hiddenCols.has("lead_status") && <Th onClick={() => onSort("lead_status")}>Lead status{sortIndicator("lead_status")}</Th>}
            {!hiddenCols.has("owner_name") && <Th onClick={() => onSort("owner_name")}>Owner{sortIndicator("owner_name")}</Th>}
            {!hiddenCols.has("marketing_contact") && <Th onClick={() => onSort("marketing_contact")}>Marketing{sortIndicator("marketing_contact")}</Th>}
            {cf.shown.map((f) => <Th key={f.name} onClick={() => onSort(`cf_${f.name}`)}>{f.label}{sortIndicator(`cf_${f.name}`)}</Th>)}
            <Th onClick={() => onSort("created_at")}>Create date{sortIndicator("created_at")}</Th>
          </tr>
        </thead>
        <tbody>
          {loading && <tr><td colSpan={(isAdmin ? 8 : 7) - (hiddenCols.has("marketing_contact") ? 1 : 0) + cf.shown.length} style={emptyCell}>Loading…</td></tr>}
          {err && <tr><td colSpan={(isAdmin ? 8 : 7) - (hiddenCols.has("marketing_contact") ? 1 : 0) + cf.shown.length} style={{ ...emptyCell, color: "#b00020" }}>{err}</td></tr>}
          {!loading && !err && rows.length === 0 && (
            <tr><td colSpan={(isAdmin ? 8 : 7) - (hiddenCols.has("marketing_contact") ? 1 : 0) + cf.shown.length} style={emptyCell}>
              {/* BF_PORTAL_CRM_EMPTY_SEARCH_v1 - a remembered search made the list look broken ("No contacts in this silo") when
                  the person searched for is in another business (Insurance or Keystone keep their own contacts). */}
              {q.trim() || ownerId || tagFilter || marketingFilter || reach || links || cfFilters.length > 0 ? (
                <>
                  No contacts match{q.trim() ? <> &ldquo;{q.trim()}&rdquo;</> : " these filters"} here. Insurance and Keystone keep their own contacts, so
                  switch business at the top to look there.{" "}
                  <button
                    type="button"
                    data-testid="crm-clear-filters"
                    onClick={() => { setQ(""); setOwnerId(""); setTagFilter(""); setMarketingFilter(""); setCfFilters([]); }}
                    style={{ border: 0, background: "none", color: "var(--ui-link, #2563eb)", cursor: "pointer", textDecoration: "underline", padding: 0, font: "inherit" }}
                  >
                    Clear search and filters
                  </button>
                </>
              ) : (
                "No contacts yet."
              )}
            </td></tr>
          )}
          {!loading && !err && tableRows}
        </tbody>
      </table>


      {/* BF_PORTAL_BOTTOM_PAGER_v1 - same controls mirrored under the table, so a long list does not force a scroll back to the top to page. */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 12, marginTop: 12 }}>
        <span style={{ fontSize: 13, color: "var(--ui-text-muted)" }}>
          {total === 0 ? "No contacts" : `${rangeStart}-${rangeEnd} of ${total.toLocaleString()}`}
        </span>
        <button type="button" disabled={crmPage <= 1} onClick={() => setCrmPage((p) => Math.max(1, p - 1))} style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid var(--ui-border)", background: crmPage <= 1 ? "var(--ui-surface-muted)" : "#fff", color: "var(--ui-accent-blue)", fontWeight: 600, cursor: crmPage <= 1 ? "default" : "pointer", opacity: crmPage <= 1 ? 0.4 : 1 }}>Prev</button>
        <button type="button" disabled={!hasNext} onClick={() => setCrmPage((p) => p + 1)} style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid var(--ui-border)", background: !hasNext ? "var(--ui-surface-muted)" : "#fff", color: "var(--ui-accent-blue)", fontWeight: 600, cursor: !hasNext ? "default" : "pointer" }}>Next</button>
      </div>

      {createOpen && (
        <CreateContactModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onSaved={() => setRefreshKey((k) => k + 1)}
        />
      )}
      {importOpen && (
        <ImportContactsModal
          onClose={() => setImportOpen(false)}
          onDone={() => setRefreshKey((k) => k + 1)}
        />
      )}
    </div>
  );
}

function Th({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) {
  return <th onClick={onClick} style={onClick ? { ...thStyle, cursor: "pointer" } : thStyle}>{children}</th>;
}

// BF_PORTAL_BF_CONTACTS_PAGER_v1 - matches the server default (max 500).
const CONTACTS_PAGE_SIZE = 200;

const page: CSSProperties = { background: "var(--ui-surface-strong)", color: "var(--ui-text)", padding: 24 };
const table: CSSProperties = { width: "100%", borderCollapse: "collapse", background: "var(--ui-surface-strong)" };
const theadRow: CSSProperties = { borderBottom: "1px solid var(--ui-border)", background: "var(--ui-surface-muted)" };
const thStyle: CSSProperties = {
  padding: 12, textAlign: "left", cursor: "pointer", color: "var(--ui-text-muted)",
  textTransform: "uppercase", fontSize: 12, userSelect: "none",
};
const tdStyle: CSSProperties = { padding: 12, color: "var(--ui-text)" };
const tagChip: CSSProperties = { fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "var(--ui-surface-muted)", color: "var(--ui-text-muted)", whiteSpace: "nowrap" }; // BF_PORTAL_BLOCK_v811_TAGS_COLUMN
const activeChip: CSSProperties = { fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "#16a34a", color: "#fff", whiteSpace: "nowrap", fontWeight: 600 };
const trStyle: CSSProperties = { borderBottom: "1px solid var(--ui-border-soft)" };
const linkStyle: CSSProperties = { color: "#0091ae", textDecoration: "none" };
const emptyCell: CSSProperties = { padding: 24, textAlign: "center", color: "var(--ui-text-muted)" };
