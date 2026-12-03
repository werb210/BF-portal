// BF_PORTAL_BLOCK_v759_CONTACT_CSV_IMPORT — import contacts from a HubSpot
// BF_PORTAL_DROPZONE_WIRE_v1
import FileDropZone from "@/components/FileDropZone";
// (or any) CSV export. Parses the file in the browser, auto-maps columns to
// BF contact fields with manual override, previews, and POSTs the mapped rows
// to /api/crm/contacts/import (upsert by email).
import { useContext, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { api } from "@/api";
import { AuthContext } from "@/auth/AuthContext";

type Field =
  | "first_name"
  | "last_name"
  | "name"
  | "email"
  | "phone"
  | "company_name"
  | "job_title"
  | "lead_status"
  | "owner"
  | "marketing_contact" // BF_PORTAL_v958_MARKETING_CONTACTS
  | "tags" | "address_city" | "address_state"; // BF_PORTAL_IMPORT_REFERRAL_PARTNER_v1

const FIELDS: { key: Field; label: string }[] = [
  { key: "email", label: "Email" },
  { key: "first_name", label: "First name" },
  { key: "last_name", label: "Last name" },
  { key: "name", label: "Full name (used if no first/last)" },
  { key: "phone", label: "Phone" },
  { key: "company_name", label: "Company" },
  { key: "job_title", label: "Job title" },
  { key: "lead_status", label: "Lead status" },
  // BF_PORTAL_v900_IMPORT_OWNER - staff email or full name; unmatched rows are assigned to you.
  { key: "owner", label: "Owner (staff email or name)" },
  // BF_PORTAL_v958_MARKETING_CONTACTS - Yes / No per row; blank follows the box below.
  { key: "marketing_contact", label: "Marketing contact (Yes / No)" },
  // BF_PORTAL_IMPORT_REFERRAL_PARTNER_v1 - a column of tags (e.g. the trade), and the city and state.
  { key: "tags", label: "Tags (separate several with ;)" },
  { key: "address_city", label: "City" },
  { key: "address_state", label: "State / province" },
];

// Minimal RFC-4180 CSV parser: handles quoted fields, embedded commas/newlines,
// escaped double-quotes, and CRLF or LF line endings.
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const n = text.length;
  const pushField = () => {
    row.push(field);
    field = "";
  };
  const pushRow = () => {
    pushField();
    rows.push(row);
    row = [];
  };
  while (i < n) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === ",") {
      pushField();
      i++;
      continue;
    }
    if (ch === "\r") {
      i++;
      continue;
    }
    if (ch === "\n") {
      pushRow();
      i++;
      continue;
    }
    field += ch;
    i++;
  }
  if (field !== "" || row.length > 0) pushRow();
  return rows;
}

function guess(header: string): Field | "" {
  const h = header.toLowerCase().replace(/[^a-z]/g, "");
  if (h.includes("marketingcontact") || h === "marketing" || h === "marketable") return "marketing_contact"; // BF_PORTAL_v958_MARKETING_CONTACTS
  if (h.includes("owner") || h.includes("assignedto") || h === "rep" || h.includes("salesrep")) return "owner";
  if (h.includes("email")) return "email";
  if (h.includes("firstname") || h === "first") return "first_name";
  if (h.includes("lastname") || h === "last" || h.includes("surname")) return "last_name";
  if (h.includes("jobtitle") || h === "title" || h.includes("position")) return "job_title";
  if (h.includes("company") || h.includes("organization") || h.includes("organisation")) return "company_name";
  if (h.includes("phone") || h.includes("mobile") || h.includes("tel")) return "phone";
  if (h.includes("leadstatus") || h.includes("status") || h.includes("stage")) return "lead_status";
  if (h.includes("fullname") || h === "name" || h === "contact" || h === "contactname") return "name";
  if (h === "tags" || h === "tag" || h.includes("trade")) return "tags";
  if (h === "city" || h === "town") return "address_city";
  if (h === "state" || h === "province" || h === "stateprovince") return "address_state";
  return "";
}

const overlay: CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(15,23,42,0.45)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  zIndex: 1000,
  padding: 16,
};
const card: CSSProperties = {
  background: "var(--ui-surface-strong)",
  borderRadius: 12,
  width: "min(720px, 100%)",
  maxHeight: "90vh",
  overflow: "auto",
  padding: 24,
  boxShadow: "0 20px 60px rgba(0,0,0,0.25)",
};
const btnPrimary: CSSProperties = {
  background: "var(--accent)",
  color: "#fff",
  padding: "9px 16px",
  borderRadius: 8,
  fontWeight: 600,
  border: 0,
  cursor: "pointer",
};
const btnGhost: CSSProperties = {
  background: "var(--ui-surface-strong)",
  border: "1px solid var(--ui-border)",
  padding: "9px 16px",
  borderRadius: 8,
  cursor: "pointer",
};

type ImportResult = {
  created: number;
  updated: number;
  skipped: number;
  total: number;
  owners_unmatched?: string[];
  matched_by_name?: number; // BF_PORTAL_CRM_HISTORY_RECYCLE_v1
  matched_by_phone?: number;
  referred?: number; // BF_PORTAL_IMPORT_REFERRAL_PARTNER_v1
};
type Partner = { id: string; company_name: string | null; first_name: string | null; last_name: string | null };
const CHUNK = 1000; // large lists go up in pieces so no single request runs too long

export default function ImportContactsModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [headers, setHeaders] = useState<string[]>([]);
  const [dataRows, setDataRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<Field, number>>(
    () => Object.fromEntries(FIELDS.map((f) => [f.key, -1])) as Record<Field, number>,
  );
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [smsConsent, setSmsConsent] = useState(false); // BF_PORTAL_IMPORT_CONSENT_v1
  const [marketingContacts, setMarketingContacts] = useState(false); // BF_PORTAL_v958_MARKETING_CONTACTS
  const fileRef = useRef<HTMLInputElement>(null);
  // BF_PORTAL_IMPORT_REFERRAL_PARTNER_v1 - tag every row, and (Admin) credit the whole list to a referral partner.
  const auth = useContext(AuthContext) as any; // no provider in some embeds/tests: then no partner choice
  const isAdmin = auth?.user?.role === "Admin";
  const [fileTags, setFileTags] = useState("");
  const [referrerId, setReferrerId] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [partnerList, setPartnerList] = useState<Partner[]>([]);
  const loadPartners = async () => {
    try { const r = await api.get<any>("/api/admin/referrers"); setPartnerList(((r?.referrers ?? []) as Partner[]).filter((x) => x && x.id)); }
    catch { setPartnerList([]); }
  };
  useEffect(() => { if (isAdmin) void loadPartners(); }, [isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps
  const partners = { data: partnerList, refetch: loadPartners };
  const addPartner = async () => {
    const name = window.prompt("Referral partner's company name (e.g. Site Level Financial)")?.trim();
    if (!name) return;
    try {
      const r = await api.post<{ id: string }>("/api/admin/referrers", { company_name: name });
      await partners.refetch(); setReferrerId(r.id);
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not add the partner."); }
  };

  const onFile = async (file: File) => {
    setErr(null);
    setResult(null);
    try {
      const text = await file.text();
      const grid = parseCsv(text).filter((r) => r.some((c) => c.trim() !== ""));
      if (grid.length < 2) {
        setErr("That CSV needs a header row and at least one contact.");
        return;
      }
      const hdr = (grid[0] ?? []).map((h) => h.trim());
      setHeaders(hdr);
      setDataRows(grid.slice(1));
      setFileName(file.name);
      const m = Object.fromEntries(FIELDS.map((f) => [f.key, -1])) as Record<Field, number>;
      hdr.forEach((h, idx) => {
        const g = guess(h);
        if (g && m[g] === -1) m[g] = idx;
      });
      setMapping(m);
    } catch {
      setErr("Could not read that file. Make sure it's a .csv export.");
    }
  };

  const rows = useMemo(() => {
    return dataRows.map((r) => {
      const o: Record<string, string> = {};
      for (const f of FIELDS) {
        const ci = mapping[f.key];
        if (ci >= 0) o[f.key] = (r[ci] ?? "").trim();
      }
      return o;
    });
  }, [dataRows, mapping]);

  const mappedAny = useMemo(() => Object.values(mapping).some((v) => v >= 0), [mapping]);

  const doImport = async () => {
    setBusy(true);
    setErr(null);
    const tags = fileTags.split(/[;,]/).map((t) => t.trim()).filter(Boolean);
    const total: ImportResult = { created: 0, updated: 0, skipped: 0, total: rows.length, owners_unmatched: [], matched_by_name: 0, matched_by_phone: 0, referred: 0 };
    try {
      for (let i = 0; i < rows.length; i += CHUNK) {
        if (rows.length > CHUNK) setProgress(`Importing ${Math.min(i + CHUNK, rows.length).toLocaleString()} of ${rows.length.toLocaleString()}…`);
        const res = await api.post<ImportResult>("/api/crm/contacts/import", {
          rows: rows.slice(i, i + CHUNK), smsConsentExpress: smsConsent, marketingContacts, // BF_PORTAL_IMPORT_CONSENT_v1
          ...(tags.length ? { fileTags: tags } : {}), ...(referrerId ? { referrerId } : {}),
        });
        total.created += res.created; total.updated += res.updated; total.skipped += res.skipped;
        total.matched_by_name! += res.matched_by_name ?? 0; total.matched_by_phone! += res.matched_by_phone ?? 0; total.referred! += res.referred ?? 0;
        total.owners_unmatched = [...new Set([...(total.owners_unmatched ?? []), ...(res.owners_unmatched ?? [])])];
      }
      setResult(total);
      onDone();
    } catch (e) {
      const done = total.created + total.updated + total.skipped;
      setErr(`${e instanceof Error ? e.message : "Import failed"}${done ? ` (${done.toLocaleString()} rows were already imported; importing the file again updates them rather than adding them twice)` : ""}`);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <div style={overlay} onClick={onClose}>
      <div style={card} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: 18, color: "var(--ui-text)" }}>Import contacts from CSV</h2>
          <button
            onClick={onClose}
            style={{ border: 0, background: "transparent", fontSize: 22, cursor: "pointer", color: "var(--ui-text-muted)" }}
          >
            ×
          </button>
        </div>

        {result ? (
          <div>
            <div
              style={{
                background: "#ecfdf5",
                border: "1px solid #a7f3d0",
                borderRadius: 8,
                padding: 16,
                color: "#065f46",
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: 6 }}>Import complete</div>
              <div>
                {result.created} created · {result.updated} updated · {result.skipped} skipped (of {result.total})
              </div>
              {result.referred ? <div data-testid="import-referred" style={{ marginTop: 6, fontSize: 13 }}>{result.referred.toLocaleString()} credited to the referral partner, each with its own referral code.</div> : null}
              {(result.matched_by_name ?? 0) + (result.matched_by_phone ?? 0) > 0 ? (
                <div data-testid="import-matched-loosely" style={{ marginTop: 6, fontSize: 13 }}>
                  {(result.matched_by_name ?? 0) + (result.matched_by_phone ?? 0)} of the updated were already in the CRM under a slightly different spelling
                  {result.matched_by_phone ? " or with the same phone number" : ""}, so they were updated instead of added twice.
                </div>
              ) : null}
              {result.owners_unmatched && result.owners_unmatched.length > 0 ? (
                <div data-testid="import-owners-unmatched" style={{ marginTop: 8, color: "#78350f", background: "#fffbeb", border: "1px solid #fcd34d", borderRadius: 6, padding: "6px 8px", fontSize: 13 }}>
                  These owners did not match a staff member, so those contacts were assigned to you: {result.owners_unmatched.join(", ")}
                </div>
              ) : null}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
              <button style={btnPrimary} onClick={onClose}>Done</button>
            </div>
          </div>
        ) : headers.length === 0 ? (
          <div>
            <p style={{ color: "var(--ui-text-muted)", fontSize: 14, marginTop: 0 }}>
              In HubSpot: Contacts → Export → CSV. Then choose that file here. We match on email — existing contacts
              are updated, new ones are created. An Owner column (staff email or name) assigns each contact; otherwise they&apos;ll be assigned to you.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onFile(f);
              }}
            />
            {/* BF_PORTAL_DROPZONE_WIRE_v1 - v640 shipped FileDropZone with no
                consumers. On iPad in Split View the natural gesture is dragging
                the export straight out of Files.app; the button stays because a
                bare drop target is undiscoverable and unusable by keyboard. */}
            <FileDropZone accept={[".csv"]} onFiles={(files) => { if (files[0]) void onFile(files[0]); }}>
              <p style={{ margin: 0, color: "var(--ui-text-muted)", fontSize: 14 }}>
                Drop your CSV here, or
              </p>
              <button style={btnPrimary} onClick={() => fileRef.current?.click()}>Choose CSV file…</button>
            </FileDropZone>
            {err && <div style={{ color: "#b91c1c", marginTop: 12, fontSize: 13 }}>{err}</div>}
          </div>
        ) : (
          <div>
            <div style={{ fontSize: 13, color: "var(--ui-text-muted)", marginBottom: 12 }}>
              <strong>{fileName}</strong> — {dataRows.length} rows. Confirm how columns map:
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
              {FIELDS.map((f) => (
                <label key={f.key} style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
                  <span style={{ color: "var(--ui-text)", fontWeight: 600 }}>{f.label}</span>
                  <select
                    value={mapping[f.key]}
                    onChange={(e) => setMapping((m) => ({ ...m, [f.key]: Number(e.target.value) }))}
                    style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid var(--ui-border)" }}
                  >
                    <option value={-1}>— not imported —</option>
                    {headers.map((h, idx) => (
                      <option key={idx} value={idx}>{h || `Column ${idx + 1}`}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>

            <div style={{ fontSize: 12, color: "var(--ui-text-muted)", marginBottom: 6 }}>Preview (first 3):</div>
            <div style={{ border: "1px solid var(--ui-border)", borderRadius: 8, overflow: "hidden", marginBottom: 16 }}>
              {rows.slice(0, 3).map((r, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: "8px 12px",
                    borderTop: idx ? "1px solid var(--ui-surface-muted)" : 0,
                    fontSize: 13,
                    color: "var(--ui-text)",
                  }}
                >
                  {[r.first_name, r.last_name].filter(Boolean).join(" ") || r.name || "(no name)"} ·{" "}
                  {r.email || "(no email)"} · {r.company_name || ""}
                </div>
              ))}
            </div>

            {err && <div style={{ color: "#b91c1c", marginBottom: 12, fontSize: 13 }}>{err}</div>}
            {/* BF_PORTAL_IMPORT_LAYOUT_v1 (Todd 2026-12-03: "that layout is a mess") - options stacked full width, then the buttons. */}
            <div style={{ display: "flex", flexDirection: "column", gap: 2, borderTop: "1px solid var(--ui-border)", paddingTop: 10 }}>
              {/* BF_PORTAL_IMPORT_CONSENT_v1 - stamp express SMS/email consent on import */}
              <label style={{ flexBasis: "100%", display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 6 }}>
                <input type="checkbox" checked={smsConsent} onChange={(e) => setSmsConsent(e.target.checked)} />
                These contacts gave express SMS/email consent (application terms) - mark them SMS-marketable
              </label>
              {/* BF_PORTAL_v958_MARKETING_CONTACTS - imported contacts are not marketing contacts unless ticked. */}
              <label style={{ flexBasis: "100%", display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 6 }}>
                <input type="checkbox" checked={marketingContacts} onChange={(e) => setMarketingContacts(e.target.checked)} data-testid="import-marketing-contacts" />
                Make these marketing contacts (they get campaign emails and texts). Left unticked, they are kept in the CRM but not marketed to.
              </label>
              {/* BF_PORTAL_IMPORT_REFERRAL_PARTNER_v1 */}
              <label style={{ flexBasis: "100%", display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 6 }}>
                Tag every contact:
                <input value={fileTags} onChange={(e) => setFileTags(e.target.value)} placeholder="e.g. Construction – SLF" aria-label="Tag every contact"
                  style={{ flex: 1, padding: "4px 8px", border: "1px solid var(--ui-border)", borderRadius: 6, background: "var(--ui-surface)", color: "var(--ui-text)" }} />
              </label>
              {isAdmin ? (
                <label style={{ flexBasis: "100%", display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 6 }}>
                  Referred by:
                  <select value={referrerId} onChange={(e) => (e.target.value === "__new" ? void addPartner() : setReferrerId(e.target.value))} aria-label="Referred by"
                    style={{ flex: 1, padding: "4px 8px", border: "1px solid var(--ui-border)", borderRadius: 6, background: "var(--ui-surface)", color: "var(--ui-text)" }}>
                    <option value="">No one</option>
                    {(partners.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.company_name || [p.first_name, p.last_name].filter(Boolean).join(" ") || p.id}</option>)}
                    <option value="__new">Add a referral partner…</option>
                  </select>
                </label>
              ) : null}
              {progress ? <div role="status" style={{ flexBasis: "100%", fontSize: 13, marginBottom: 6 }}>{progress}</div> : null}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 10 }}>
              <button
                style={btnGhost}
                onClick={() => {
                  setHeaders([]);
                  setDataRows([]);
                  setFileName("");
                }}
              >
                Choose a different file
              </button>
              <button
                style={{ ...btnPrimary, opacity: busy || !mappedAny ? 0.6 : 1 }}
                disabled={busy || !mappedAny}
                onClick={doImport}
              >
                {busy ? "Importing…" : `Import ${dataRows.length} contacts`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
