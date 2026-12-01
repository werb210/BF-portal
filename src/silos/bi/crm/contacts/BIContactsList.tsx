// BF_PORTAL_BLOCK_v664_BI_CONTACTS_BULK
import { LeadScoreBadge, useLeadScores } from "@/components/marketing/LeadScore"; // BF_PORTAL_v929_BI_LEAD_SCORES
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { api, apiGetEnvelope } from "@/api";
import { listStaffUsers } from "@/api/sharedShell"; // BF_PORTAL_v789_SHARED_SHELL
import { useAuth } from "@/hooks/useAuth";
import { exportFileName, fetchAllRows, rowsToCsv, saveCsv, type ExportColumn } from "@/pages/crm/crmExport"; // BF_PORTAL_v914_BI_CRM_PARITY
import { bulkDeleteMessage, skippedFrom } from "@/pages/crm/bulkDeleteResult"; // BF_PORTAL_v914_BI_CRM_PARITY
import { CrmSegmentBar } from "@/components/crm/CrmSegmentBar"; // BF_PORTAL_CRM_SEGMENTS_v1
import ColumnsMenu from "@/components/crm/ColumnsMenu";
import { crmToolbar, crmSearch, crmSelect, crmButton, crmPrimary, crmMarketingSelect } from "@/components/crm/crmToolbar";
import { formatDateTimeShort, humanizeCode } from "@/utils/labels"; // BF_PORTAL_CRM_CONSISTENCY_v1 // BF_PORTAL_CRM_TOOLBAR_ONE_ROW_v1
import ContactCardScanField from "@/components/crm/ContactCardScanField"; // v114-card-scan-mount
import { BI_CRM_BACKEND } from "@/components/crm/unified/crmUnifiedApi"; // BF_PORTAL_v856_CRM_UNIFY
import { CrmBulkTagActions, CrmTagChips, CrmTagViewBy, useTagCatalogue } from "@/components/crm/unified/CrmTags";
import { confirmAction } from "@/lib/confirmAction";
import ReachFilter, { asReach, type Reach } from "@/pages/crm/ReachFilter"; // BF_PORTAL_CRM_REACH_FILTER_v1
import LinksFilter, { asLinks, type Links } from "@/pages/crm/LinksFilter"; // BF_PORTAL_BI_LINKS_FILTER_v1

// BF_PORTAL_BI_MARKETING_REASON_v1 (Todd 2026-11-30) - "No" says why.
const BI_BLOCK_LABEL: Record<string, string> = {
  bounced: "No - bad email (bounced)", spam: "No - marked as spam", unsubscribed: "No - unsubscribed",
  said_no: "No - replied no", staff: "No - asked staff to stop",
};
export function biMarketingLabel(r: { marketing_contact?: boolean | null; marketing_block?: string | null }): string {
  if (r.marketing_contact !== false) return r.marketing_block === "bounced" ? "Yes - bad email (bounced)" : "Yes";
  return BI_BLOCK_LABEL[r.marketing_block ?? ""] ?? "No";
}
type SortCol = "name" | "company_name" | "tags" | "lead_status" | "owner_name" | "marketing_contact" | "created_at"; // BF_PORTAL_CRM_COLUMNS_MATCH_v1

type BIContactRow = {
  id: string;
  full_name: string | null;
  email?: string | null; // BF_PORTAL_v914_BI_CRM_PARITY - for Export
  phone_e164?: string | null;
  company_name: string | null;
  outreach_status: string | null;
  outreach_owner_id: string | null;
  tags: string[] | null;
  marketing_contact?: boolean | null; // BF_PORTAL_CRM_COLUMNS_MATCH_v1
  marketing_block?: string | null; // BF_PORTAL_BI_MARKETING_REASON_v1
  created_at: string;
};


// BF_PORTAL_v914_BI_CRM_PARITY - same behaviour as the Financial CRM: real total and "1-200 of N" paging, the tab
// count, Export of every matching contact, and the view remembered when you open a contact and come back.
export const BI_CONTACTS_PAGE_SIZE = 200;
export default function BIContactsList({ onUnfilteredTotal }: { onUnfilteredTotal?: (n: number) => void } = {}) {
  const { user } = useAuth();
  const isAdmin = user?.role === "Admin";
  const [rows, setRows] = useState<BIContactRow[]>([]);
  const saved = useMemo<Record<string, unknown>>(() => { try { return JSON.parse(sessionStorage.getItem("bi.crm.contacts.filters") || "{}") as Record<string, unknown>; } catch { return {}; } }, []); // BF_PORTAL_v914_BI_CRM_PARITY
  const [q, setQ] = useState(typeof saved.q === "string" ? saved.q : "");
  const [sort, setSort] = useState<{ col: SortCol; dir: "asc" | "desc" }>(() => { const sv = saved.sort as { col?: SortCol; dir?: "asc" | "desc" } | undefined; return sv && typeof sv.col === "string" ? { col: sv.col, dir: sv.dir === "asc" ? "asc" : "desc" } : { col: "created_at", dir: "desc" }; });
  const [total, setTotal] = useState(0); // BF_PORTAL_v914_BI_CRM_PARITY
  const [exporting, setExporting] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  // BF_PORTAL_BLOCK_v813_BI_CRM_IMPORT — import a spreadsheet straight into the BI CRM (same importer as Outreach).
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  async function importFile(file: File) {
    setImporting(true); setImportMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r: any = await api(`/api/v1/bi/crm/outreach/import`, { method: "POST", body: fd } as any);
      const imported = Number(r?.imported ?? 0), updated = Number(r?.updated ?? 0), suppressed = Number(r?.suppressed ?? 0), skipped = Number(r?.skipped ?? 0);
      setImportMsg(`Imported ${imported} · updated ${updated} · suppressed ${suppressed} · skipped ${skipped}`);
      setRefreshKey((k) => k + 1);
    } catch (e: any) {
      setImportMsg(`Import failed: ${e?.message ?? String(e)}`);
    } finally { setImporting(false); }
  }
  function onPickImport(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) void importFile(f);
  }
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busyMass, setBusyMass] = useState<"delete" | "tag" | "assign" | null>(null);
  // BF_PORTAL_BLOCK_v809_BI_ASSIGN_CREATE
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ full_name: "", email: "", phone_e164: "", title: "" });
  const [creating, setCreating] = useState(false);
  // BF_PORTAL_BLOCK_v807_BI_OWNER_PARITY — resolve owner UUID -> staff name + owner filter (BF parity).
  const [owners, setOwners] = useState<Array<{ id: string; first_name?: string; last_name?: string }>>([]);
  const [ownerId, setOwnerId] = useState(typeof saved.ownerId === "string" ? saved.ownerId : "");
  // BF_PORTAL_CRM_CONSISTENCY_v1 - the same Marketing filter as Boreal Financial and Keystone (BI-Server ?marketing=yes|no).
  const [marketingFilter, setMarketingFilter] = useState<"" | "yes" | "no">(saved.marketingFilter === "yes" || saved.marketingFilter === "no" ? saved.marketingFilter : "");
  const [reach, setReach] = useState<Reach>(asReach(saved.reach)); // BF_PORTAL_CRM_REACH_FILTER_v1
  const [links, setLinks] = useState<Links>(asLinks(saved.links, "contact")); // BF_PORTAL_BI_LINKS_FILTER_v1
  const [crmPage, setCrmPage] = useState(typeof saved.crmPage === "number" && saved.crmPage > 0 ? saved.crmPage : 1); // BF_PORTAL_BLOCK_v696_CRM_PAGER_v1
  const [tagOptions, setTagOptions] = useState<string[]>([]); // BF_PORTAL_BLOCK_v749_VIEWBY
  const [tagFilter, setTagFilter] = useState<Set<string>>(new Set(Array.isArray(saved.tagFilter) ? (saved.tagFilter as string[]) : [])); // BF_PORTAL_BLOCK_v749_VIEWBY
  const tagKey = Array.from(tagFilter).sort().join(","); // BF_PORTAL_BLOCK_v749_VIEWBY
  const chipBtn = (active: boolean): CSSProperties => ({ // BF_PORTAL_BLOCK_v749_VIEWBY
    fontSize: 12, padding: "3px 10px", borderRadius: 999,
    border: active ? "1px solid #6366f1" : "1px solid var(--ui-border)",
    background: active ? "#4f46e5" : "transparent",
    color: active ? "#fff" : "var(--ui-text-soft)", cursor: "pointer", whiteSpace: "nowrap",
  });
  function toggleTag(t: string) { // BF_PORTAL_BLOCK_v749_VIEWBY
    setTagFilter((p) => { const n = new Set(p); if (n.has(t)) n.delete(t); else n.add(t); return n; });
    setCrmPage(1);
  }
  const [hasNext, setHasNext] = useState(false); // BF_PORTAL_BLOCK_v697_CRM_PAGER_FIX_v1
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(new Set());
  const { catalogue: tagCatalogue, reload: reloadTags } = useTagCatalogue(BI_CRM_BACKEND, refreshKey); // BF_PORTAL_v856_CRM_UNIFY
  const toggleCol = (k: string) => setHiddenCols((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  useEffect(() => { // BF_PORTAL_BLOCK_v749_VIEWBY — distinct tags for the View-by filter
    let cancelled = false;
    (async () => {
      try { const r: any = await api(`/api/v1/bi/crm/contacts/tag-list`); if (!cancelled) setTagOptions(Array.isArray(r?.tags) ? r.tags : []); }
      catch { /* non-fatal */ }
    })();
    return () => { cancelled = true; };
  }, [refreshKey]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await listStaffUsers();
        if (!cancelled) setOwners(list);
      } catch {
        if (!cancelled) setOwners([]);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // BF_PORTAL_v789_HOOK_DEPS - memoised so the rows memo below can list it.
  const ownerName = useCallback((id: string | null): string => {
    if (!id) return "\u2014";
    const owner = owners.find((u) => u.id === id);
    const name = owner ? `${owner.first_name ?? ""} ${owner.last_name ?? ""}`.trim() : "";
    return name || "\u2014";
  }, [owners]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true); setErr(null); setLoadFailed(false);
    (async () => {
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set("q", q.trim());
        params.set("sort", `${sort.col}:${sort.dir}`);
        params.set("page", String(crmPage)); // BF_PORTAL_BLOCK_v696_CRM_PAGER_v1
        params.set("pageSize", String(BI_CONTACTS_PAGE_SIZE));
        if (tagKey) params.set("tags", tagKey); // BF_PORTAL_BLOCK_v749_VIEWBY
        if (ownerId) params.set("owner_id", ownerId); // BF_PORTAL_BLOCK_v807_BI_OWNER_PARITY
        if (marketingFilter) params.set("marketing", marketingFilter); // BF_PORTAL_CRM_CONSISTENCY_v1
        if (reach) params.set("reach", reach);
        if (links) params.set("links", links); // BF_PORTAL_BI_LINKS_FILTER_v1 // BF_PORTAL_CRM_REACH_FILTER_v1
        const r: any = await apiGetEnvelope(`/api/v1/bi/crm/contacts${params.toString() ? `?${params}` : ""}`) /* BF_PORTAL_v921_BI_TOTALS - envelope keeps the real total */;
        const list: BIContactRow[] = Array.isArray(r) ? r : Array.isArray(r?.items) ? r.items : Array.isArray(r?.data) ? r.data : [];
        const t = Number(r?.total ?? list.length); // BF_PORTAL_v914_BI_CRM_PARITY - the server's real total
        if (!cancelled) {
          setRows(list); setTotal(t); setHasNext(crmPage * BI_CONTACTS_PAGE_SIZE < t);
          if (!q.trim() && !ownerId && !tagKey) onUnfilteredTotal?.(t);
        }
      } catch (e: any) {
        if (!cancelled) { setErr(`Could not load contacts. Please refresh. (${e?.message ?? "unknown_error"})`); setLoadFailed(true); }
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [q, sort.col, sort.dir, refreshKey, crmPage, tagKey, ownerId, marketingFilter, reach, links]); // BF_PORTAL_BLOCK_v696_CRM_PAGER_v1

  useEffect(() => { // BF_PORTAL_v914_BI_CRM_PARITY
    try { sessionStorage.setItem("bi.crm.contacts.filters", JSON.stringify({ q, ownerId, marketingFilter, reach, links, tagFilter: Array.from(tagFilter), sort, crmPage })); } catch { /* private window */ }
  }, [q, ownerId, marketingFilter, reach, links, tagFilter, sort, crmPage]);
  const rangeStart = total === 0 ? 0 : (crmPage - 1) * BI_CONTACTS_PAGE_SIZE + 1;
  const rangeEnd = Math.min(crmPage * BI_CONTACTS_PAGE_SIZE, total);
  async function exportAll() { // BF_PORTAL_v914_BI_CRM_PARITY - every contact in this view, not just the page on screen
    setExporting("Preparing…");
    try {
      const all = await fetchAllRows<BIContactRow>(async (p, size) => {
        const params = new URLSearchParams();
        if (q.trim()) params.set("q", q.trim());
        params.set("sort", `${sort.col}:${sort.dir}`); params.set("page", String(p)); params.set("pageSize", String(size));
        if (tagKey) params.set("tags", tagKey);
        if (ownerId) params.set("owner_id", ownerId);
        if (marketingFilter) params.set("marketing", marketingFilter);
        if (reach) params.set("reach", reach);
        if (links) params.set("links", links); // BF_PORTAL_BI_LINKS_FILTER_v1
        const r: any = await apiGetEnvelope(`/api/v1/bi/crm/contacts?${params}`) /* BF_PORTAL_v921_BI_TOTALS - envelope keeps the real total */;
        const list: BIContactRow[] = Array.isArray(r?.data) ? r.data : Array.isArray(r) ? r : [];
        return { rows: list, total: Number(r?.total ?? list.length) };
      }, (n, t) => setExporting(`Preparing ${n.toLocaleString()} of ${t.toLocaleString()}…`));
      if (!all.length) { window.alert("No contacts match this view, so there is nothing to export."); return; }
      const cols: ExportColumn<BIContactRow>[] = [
        { label: "Name", value: (r) => r.full_name },
        { label: "Email", value: (r) => r.email },
        { label: "Phone", value: (r) => r.phone_e164 },
        ...(!hiddenCols.has("company_name") ? [{ label: "Company", value: (r: BIContactRow) => r.company_name }] : []),
        ...(!hiddenCols.has("tags") ? [{ label: "Tags", value: (r: BIContactRow) => r.tags }] : []),
        ...(!hiddenCols.has("lead_status") ? [{ label: "Lead status", value: (r: BIContactRow) => r.outreach_status }] : []),
        ...(!hiddenCols.has("owner_name") ? [{ label: "Owner", value: (r: BIContactRow) => ownerName(r.outreach_owner_id) }] : []),
        ...(!hiddenCols.has("marketing_contact") ? [{ label: "Marketing contact", value: (r: BIContactRow) => biMarketingLabel(r) }] : []),
        { label: "Create date", value: (r) => r.created_at },
      ];
      await saveCsv(exportFileName("insurance-contacts"), rowsToCsv(all, cols));
    } catch (e) {
      if ((e as { name?: string })?.name !== "AbortError") window.alert(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setExporting(null); }
  }
  const onSort = (col: SortCol) => setSort((s) => ({ col, dir: s.col === col && s.dir === "asc" ? "desc" : "asc" }));
  const sortIndicator = (col: SortCol) => (sort.col === col ? (sort.dir === "asc" ? " ↑" : " ↓") : "");

  function toggleSel(id: string) {
    setSelected((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }
  async function massDelete() {
    if (!isAdmin || selected.size === 0) return;
    if (!(await confirmAction(`Delete ${selected.size} contact(s)? This cannot be undone.`))) return;
    setBusyMass("delete");
    try {
      const r: any = await api(`/api/v1/bi/crm/contacts/bulk-delete`, { method: "POST", body: { ids: Array.from(selected) } } as any);
      setSelected(new Set()); setRefreshKey((k) => k + 1);
      const skipped = skippedFrom(r); // BF_PORTAL_v914_BI_CRM_PARITY - say which were kept and why
      if (skipped.length) window.alert(bulkDeleteMessage("contact", Number(r?.deleted ?? 0), skipped));
    } catch (e: any) {
      const skipped = skippedFrom(e);
      window.alert(skipped.length ? bulkDeleteMessage("contact", 0, skipped) : `Mass delete failed: ${e?.message ?? String(e)}`);
    }
    finally { setBusyMass(null); }
  }
  async function massTag(tag: string) { // BF_PORTAL_BLOCK_v745_TAG_PRESET_PULLDOWN
    if (!isAdmin || selected.size === 0 || !tag) return;
    setBusyMass("tag");
    try {
      await api(`/api/v1/bi/crm/contacts/bulk-tag`, { method: "POST", body: { ids: Array.from(selected), tag } } as any);
      setSelected(new Set()); setRefreshKey((k) => k + 1);
    } catch (e: any) { window.alert(`Mass tag failed: ${e?.message ?? String(e)}`); }
    finally { setBusyMass(null); }
  }
  // BF_PORTAL_BLOCK_v809_BI_ASSIGN_CREATE — assign selected contacts to a staff owner (v808).
  async function massAssign(ownerId: string) {
    if (!isAdmin || selected.size === 0 || !ownerId) return;
    setBusyMass("assign");
    try {
      await api(`/api/v1/bi/crm/contacts/bulk-assign`, { method: "POST", body: { ids: Array.from(selected), owner_id: ownerId } } as any);
      setSelected(new Set()); setRefreshKey((k) => k + 1);
    } catch (e: any) { window.alert(`Assign failed: ${e?.message ?? String(e)}`); }
    finally { setBusyMass(null); }
  }
  async function createContact() {
    const f = createForm;
    if (!f.full_name.trim() && !f.email.trim() && !f.phone_e164.trim()) { window.alert("Enter a name, email, or phone."); return; }
    setCreating(true);
    try {
      await api(`/api/v1/bi/crm/contacts`, { method: "POST", body: { full_name: f.full_name.trim() || undefined, email: f.email.trim() || undefined, phone_e164: f.phone_e164.trim() || undefined, title: f.title.trim() || undefined } } as any);
      setCreateOpen(false); setCreateForm({ full_name: "", email: "", phone_e164: "", title: "" }); setRefreshKey((k) => k + 1);
    } catch (e: any) { window.alert(`Create failed: ${e?.message ?? String(e)}`); }
    finally { setCreating(false); }
  }

  const leadScores = useLeadScores(useMemo(() => rows.map((r) => r.id), [rows])); // BF_PORTAL_v929_BI_LEAD_SCORES
  const tableRows = useMemo(() => rows.map((r) => (
    <tr key={r.id} style={trStyle} data-testid="bi-contact-row">
      {isAdmin && (
        <td style={{ padding: "8px 0", textAlign: "center" }}>
          <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggleSel(r.id)} />
        </td>
      )}
      <td style={tdStyle}><Link to={`/silo/bi/crm/contacts/${r.id}`} style={linkStyle}>{r.full_name || "(no name)"}</Link>{leadScores[r.id] && <> <LeadScoreBadge score={leadScores[r.id]!} /></>}</td>
      {!hiddenCols.has("company_name") && <td style={tdStyle}>{r.company_name ?? "—"}</td>}
      {!hiddenCols.has("tags") && <td style={tdStyle}><CrmTagChips tags={r.tags} catalogue={tagCatalogue} /></td>}{/* BF_PORTAL_BLOCK_v698_TAGS_COLUMN_v1 */}
      {!hiddenCols.has("lead_status") && <td style={tdStyle}>{r.outreach_status ? humanizeCode(r.outreach_status) : "New"}</td>}{/* BF_PORTAL_CRM_CONSISTENCY_v1 - "Contacted", like Financial's "New" */}
      {!hiddenCols.has("owner_name") && <td style={tdStyle}>{ownerName(r.outreach_owner_id)}</td>}
      {!hiddenCols.has("marketing_contact") && <td style={tdStyle} data-testid="marketing-cell">{biMarketingLabel(r)}</td>}
      <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>{formatDateTimeShort(r.created_at)}</td>{/* BF_PORTAL_CRM_CONSISTENCY_v1 - same date format as Financial */}
    </tr>
  )), [rows, isAdmin, selected, ownerName, hiddenCols, tagCatalogue, leadScores]); // BF_PORTAL_v856_CRM_UNIFY

  const colCount = isAdmin ? 8 : 7; // BF_PORTAL_BLOCK_v698_TAGS_COLUMN_v1 (+Tags col)

  return (
    <div style={page} data-testid="bi-contacts-list">
      {/* BF_PORTAL_CRM_TOOLBAR_ONE_ROW_v1 - same controls, order and size as the Boreal Financial contact list. */}
      <div style={crmToolbar}>
        <input value={q} onChange={(e) => { setQ(e.target.value); setCrmPage(1); }} placeholder="Search contacts" style={crmSearch} aria-label="Search contacts" />
        <select value={ownerId} onChange={(e) => { setOwnerId(e.target.value); setCrmPage(1); }} style={crmSelect} aria-label="Filter by owner" data-testid="bi-owner-filter">
          <option value="">Owner</option>
          {owners.map((o) => (<option key={o.id} value={o.id}>{`${o.first_name ?? ""} ${o.last_name ?? ""}`.trim() || o.id}</option>))}
        </select>
        <select data-testid="marketing-filter" value={marketingFilter} onChange={(e) => { setMarketingFilter(e.target.value as "" | "yes" | "no"); setCrmPage(1); }} style={crmMarketingSelect} aria-label="Marketing">
          <option value="" hidden>Marketing</option>
          <option value="yes">Marketing contacts</option>
          <option value="no">Non-marketing contacts</option>
        </select>
        {marketingFilter && (
          <button type="button" onClick={() => { setMarketingFilter(""); setCrmPage(1); }} style={{ ...crmButton, padding: "0 10px" }} aria-label="Clear marketing filter" title="Show all contacts" data-testid="marketing-filter-clear">×</button>
        )}
        <ReachFilter value={reach} onChange={(v) => { setReach(v); setCrmPage(1); }} style={crmMarketingSelect} clearStyle={{ ...crmButton, padding: "0 10px" }} />
        <LinksFilter entity="contact" value={links} onChange={(v) => { setLinks(v); setCrmPage(1); }} style={crmMarketingSelect} clearStyle={{ ...crmButton, padding: "0 10px" }} />
        <button type="button" disabled={exporting !== null} onClick={() => void exportAll()} style={crmButton} data-testid="bi-contacts-export">{exporting ?? "Export"}</button>
        <ColumnsMenu options={[{ key: "company_name", label: "Company" }, { key: "tags", label: "Tags" }, { key: "lead_status", label: "Lead status" }, { key: "owner_name", label: "Owner" }, { key: "marketing_contact", label: "Marketing" }]} hidden={hiddenCols} onToggle={toggleCol} style={crmButton} />
        <button type="button" onClick={() => importInputRef.current?.click()} disabled={importing} style={{ ...crmButton, opacity: importing ? 0.6 : 1 }}>{importing ? "Importing…" : "Import"}</button>
        <input ref={importInputRef} type="file" accept=".csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" style={{ display: "none" }} onChange={onPickImport} data-testid="bi-crm-import-input" />
        {/* BF_PORTAL_v907_SEGMENT_RESET - a segment replaces the view; "All contacts" clears it. */}
        <CrmSegmentBar allLabel="All contacts" current={{ q, ownerId, tagFilter: Array.from(tagFilter), sort }} onApply={(f) => {
          setQ(typeof f.q === "string" ? f.q : "");
          setOwnerId(typeof f.ownerId === "string" ? f.ownerId : "");
          setTagFilter(new Set(Array.isArray(f.tagFilter) ? (f.tagFilter as string[]) : []));
          if (f.sort && typeof f.sort === "object") setSort(f.sort as { col: SortCol; dir: "asc" | "desc" });
          setCrmPage(1);
        }} />
        <button type="button" onClick={() => setCreateOpen(true)} style={crmPrimary} aria-label="Create contact">+ Contact</button>
      </div>
      <div style={{ fontSize: 13, color: "var(--ui-text-muted)", margin: "-8px 0 8px" }} aria-live="polite">{total.toLocaleString()} {total === 1 ? "contact" : "contacts"}</div>

      {importMsg && <div style={{ fontSize: 12, color: "#34d399", padding: "0 0 8px" }} role="status">{importMsg}</div>}
      {/* BF_PORTAL_v856_CRM_UNIFY - the shared View-by chips (same in every CRM); "__none__" = untagged. */}
      <CrmTagViewBy backend={BI_CRM_BACKEND} entity="contact" value={Array.from(tagFilter)}
        onChange={(next) => { setTagFilter(new Set(next)); setCrmPage(1); }} catalogue={tagCatalogue} onCatalogueChanged={reloadTags} />

      {isAdmin && selected.size > 0 && (
        <div style={massBar}>
          <span style={{ fontWeight: 600, fontSize: 13 }}>{selected.size} selected</span>
          <button disabled={busyMass !== null} onClick={massDelete} style={delBtn}>{busyMass === "delete" ? "Deleting…" : "Delete"}</button>
          {/* BF_PORTAL_v856_CRM_UNIFY - Tag as... and Remove tag (Active included), same as every CRM. */}
          <CrmBulkTagActions backend={BI_CRM_BACKEND} entity="contact" ids={Array.from(selected)} catalogue={tagCatalogue}
            onDone={() => { setSelected(new Set()); setRefreshKey((k) => k + 1); }} />
          <select value="" disabled={busyMass !== null} onChange={(e) => { const v = e.target.value; if (v) void massAssign(v); }} style={tagBox}>
            <option value="">{busyMass === "assign" ? "Assigning…" : "Assign owner…"}</option>
            {owners.map((o) => (<option key={o.id} value={o.id}>{`${o.first_name ?? ""} ${o.last_name ?? ""}`.trim() || o.id}</option>))}
          </select>
          <button onClick={() => setSelected(new Set())} style={clearBtn}>Clear</button>
        </div>
      )}

      {createOpen && (
        <div onClick={() => !creating && setCreateOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--ui-surface)", border: "1px solid var(--ui-border)", borderRadius: 10, padding: 20, width: 380, maxWidth: "90vw", color: "var(--ui-text)" }}>
            <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>New BI contact</h3>
            {/* v114-card-scan-mount */}
            <ContactCardScanField onPrefill={(prefill) => setCreateForm((current) => ({
              ...current,
              full_name: current.full_name || [prefill.firstName, prefill.lastName].filter(Boolean).join(" "),
              email: current.email || prefill.email,
              phone_e164: current.phone_e164 || prefill.phone,
              title: current.title || prefill.title,
            }))} />
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <input value={createForm.full_name} onChange={(e) => setCreateForm((f) => ({ ...f, full_name: e.target.value }))} placeholder="Full name" style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid var(--ui-border)", background: "var(--ui-surface-muted)", color: "var(--ui-text)", fontSize: 13 }} />
              <input value={createForm.email} onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))} placeholder="Email" style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid var(--ui-border)", background: "var(--ui-surface-muted)", color: "var(--ui-text)", fontSize: 13 }} />
              <input value={createForm.phone_e164} onChange={(e) => setCreateForm((f) => ({ ...f, phone_e164: e.target.value }))} placeholder="Phone (E.164)" style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid var(--ui-border)", background: "var(--ui-surface-muted)", color: "var(--ui-text)", fontSize: 13 }} />
              <input value={createForm.title} onChange={(e) => setCreateForm((f) => ({ ...f, title: e.target.value }))} placeholder="Title (optional)" style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid var(--ui-border)", background: "var(--ui-surface-muted)", color: "var(--ui-text)", fontSize: 13 }} />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button type="button" disabled={creating} onClick={() => setCreateOpen(false)} style={clearBtn}>Cancel</button>
              <button type="button" disabled={creating} onClick={() => void createContact()} style={{ background: "var(--accent)", color: "#fff", border: 0, borderRadius: 6, padding: "6px 14px", fontSize: 13, cursor: "pointer" }}>{creating ? "Saving…" : "Create"}</button>
            </div>
          </div>
        </div>
      )}

      {/* BF_PORTAL_BLOCK_v698_CRM_PAGER_TOP_v1 — top pager */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 12, marginBottom: 12 }}>
        <span style={{ fontSize: 13, color: "var(--ui-text-muted)" }}>{rangeStart.toLocaleString()}-{rangeEnd.toLocaleString()} of {total.toLocaleString()}</span>
        <button type="button" disabled={crmPage <= 1} onClick={() => setCrmPage((p) => Math.max(1, p - 1))} style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid var(--ui-border)", background: crmPage <= 1 ? "var(--ui-surface-muted)" : "#fff", color: "var(--ui-accent-blue)", fontWeight: 600, cursor: crmPage <= 1 ? "default" : "pointer" }}>Prev</button>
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
            {!hiddenCols.has("tags") && <Th onClick={() => onSort("tags")}>Tags{sortIndicator("tags")}</Th>}{/* BF_PORTAL_BLOCK_v698_TAGS_COLUMN_v1 */}
            {!hiddenCols.has("lead_status") && <Th onClick={() => onSort("lead_status")}>Lead status{sortIndicator("lead_status")}</Th>}
            {!hiddenCols.has("owner_name") && <Th onClick={() => onSort("owner_name")}>Owner{sortIndicator("owner_name")}</Th>}
            {!hiddenCols.has("marketing_contact") && <Th onClick={() => onSort("marketing_contact")}>Marketing{sortIndicator("marketing_contact")}</Th>}
            <Th onClick={() => onSort("created_at")}>Create date{sortIndicator("created_at")}</Th>
          </tr>
        </thead>
        <tbody>
          {loading && <tr><td colSpan={colCount} style={emptyCell}>Loading…</td></tr>}
          {loadFailed && <tr><td colSpan={colCount} style={{ ...emptyCell, color: "#b00020" }}>{err ?? "Could not load contacts. Please refresh."}</td></tr>}
          {!loading && !loadFailed && rows.length === 0 && <tr><td colSpan={colCount} style={emptyCell}>No BI contacts yet.</td></tr>}
          {!loading && !loadFailed && tableRows}
        </tbody>
      </table>
      {/* BF_PORTAL_BLOCK_v696_CRM_PAGER_v1 */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 12, marginTop: 12 }}>
        <span style={{ fontSize: 13, color: "var(--ui-text-muted)" }}>{rangeStart.toLocaleString()}-{rangeEnd.toLocaleString()} of {total.toLocaleString()}</span>
        <button type="button" disabled={crmPage <= 1} onClick={() => setCrmPage((p) => Math.max(1, p - 1))} style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid var(--ui-border)", background: crmPage <= 1 ? "var(--ui-surface-muted)" : "#fff", color: "var(--ui-accent-blue)", fontWeight: 600, cursor: crmPage <= 1 ? "default" : "pointer" }}>Prev</button>
        <button type="button" disabled={!hasNext} onClick={() => setCrmPage((p) => p + 1)} style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid var(--ui-border)", background: !hasNext ? "var(--ui-surface-muted)" : "#fff", color: "var(--ui-accent-blue)", fontWeight: 600, cursor: !hasNext ? "default" : "pointer" }}>Next</button>
      </div>
    </div>
  );
}

function Th({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) {
  return <th onClick={onClick} style={onClick ? { ...thStyle, cursor: "pointer" } : thStyle}>{children}</th>;
}

const page: CSSProperties = { background: "var(--ui-surface-strong)", color: "var(--ui-text)", padding: 24, borderRadius: 8 };
const massBar: CSSProperties = { display: "flex", gap: 8, padding: 12, background: "#fef3c7", border: "1px solid #fde68a", borderRadius: 8, marginBottom: 12, alignItems: "center" };
const delBtn: CSSProperties = { padding: "6px 12px", borderRadius: 6, background: "#dc2626", color: "#fff", border: 0, cursor: "pointer", fontSize: 13 };
const tagBox: CSSProperties = { padding: "6px 10px", border: "1px solid var(--ui-border)", borderRadius: 6, fontSize: 13 };
const clearBtn: CSSProperties = { padding: "6px 12px", borderRadius: 6, background: "var(--ui-surface-strong)", border: "1px solid var(--ui-border)", cursor: "pointer", fontSize: 13 };
const table: CSSProperties = { width: "100%", borderCollapse: "collapse", background: "var(--ui-surface-strong)" };
const theadRow: CSSProperties = { borderBottom: "1px solid var(--ui-border)", background: "var(--ui-surface-muted)" };
const thStyle: CSSProperties = { padding: 12, textAlign: "left", cursor: "pointer", color: "var(--ui-text-muted)", textTransform: "uppercase", fontSize: 12, userSelect: "none" };
const tdStyle: CSSProperties = { padding: 12, color: "var(--ui-text)" };
const trStyle: CSSProperties = { borderBottom: "1px solid var(--ui-border-soft)" };
const linkStyle: CSSProperties = { color: "var(--ui-accent-blue)", textDecoration: "none" };
const emptyCell: CSSProperties = { padding: 24, textAlign: "center", color: "var(--ui-text-muted)" };
const tagChip: CSSProperties = { display: "inline-block", fontSize: 11, color: "var(--ui-text)", background: "var(--ui-border)", borderRadius: 10, padding: "1px 8px" }; // BF_PORTAL_BLOCK_v698_TAGS_COLUMN_v1
