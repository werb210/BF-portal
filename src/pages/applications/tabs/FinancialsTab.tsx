// BF_PORTAL_BLOCK_1_28B_TAB_CONTENT_REBUILD
// BF_PORTAL_BLOCK_v183_FINANCIALS_TAB_FULL_BUILD_v1
//
// Reads /api/portal/applications/:id/financials (added in BF-Server v202).
// Server returns:
//   { documents: [...financial-category docs...],
//     fields:    [...OCR-extracted fields with display labels resolved...] }
//
// Rendered as a single cross-document pivot table:
// - columns = docs (oldest first)
// - rows    = distinct display labels across all docs (case-insensitive dedupe)
// - cell    = best value for that label in that doc (highest confidence, then first seen)

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
// BF_PORTAL_BLOCK_v189_TAB_FIXES_ROUNDUP_v1 — switched off the @/utils/api strict envelope wrapper
import { api } from "@/api";
import { formatMoneyValue } from "@/utils/labels";
import { FINANCIAL_LINES, financialLineFor } from "./financialLines"; // BF_PORTAL_v906_FINANCIAL_LINES
import StatementFigures from "./StatementFigures"; // BF_PORTAL_v941_FINANCIALS_FROM_STATEMENTS

interface Props { applicationId?: string }

type FinancialDoc = {
  documentId: string;
  category: string | null;
  filename: string | null;
  status: string | null;
  ocrStatus: string | null;
  uploadedAt: string | null;
};

type FinancialField = {
  documentId: string;
  sourceDocumentType: string | null;
  fieldKey: string;
  displayLabel: string;
  value: string;
  confidence: number;
};

type Response = {
  documents: FinancialDoc[];
  fields: FinancialField[];
};

const NUMERIC_FIELD_LABELS = new Set([
  "accounts_payable", "accounts_receivable", "cash_on_hand", "current_assets", "current_liabilities",
  "total_assets", "total_liabilities", "depreciation_and_amortization", "net_income", "gross_income",
  "total_revenue", "equipment_value", "cost_of_sales", "general_and_admin_costs", "ebitda",
]);

const NUMERIC_TOKEN_RE = /^[$\-]?[\d,.\s]+%?$/;
const BARE_AMOUNT_RE = /^-?\$?\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/;
const NOT_MONEY_RE = /(^|_)(name|number|no|sin|bn|phone|year|years|date|percent|pct|ratio|count|employees|postal|zip|id|term|months|days|score|age)(_|$)/;

function normalizeFieldLabel(label: string): string {
  return label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

function renderFinancialValue(labelKey: string, rawValue: unknown, forceNumeric = false): ReactNode {
  // v695: financial/OCR values can arrive as numbers (or null), not just
  // strings — coerce before any string ops so `.split` can't throw
  // "(t || "").split is not a function".
  const text = rawValue == null ? "" : String(rawValue);
  // v884: a bare amount (230436.87) reads as money ($230,436.87) unless the field is a name, number, date or count.
  const key = normalizeFieldLabel(labelKey);
  const money = BARE_AMOUNT_RE.test(text.trim()) && !NOT_MONEY_RE.test(key) ? formatMoneyValue(text.trim()) : text;
  if (!forceNumeric && !NUMERIC_FIELD_LABELS.has(key)) return money || "—";
  const nonNumericTokens = text.split(/\s+/).filter(Boolean).filter((token) => !NUMERIC_TOKEN_RE.test(token)).length;
  if (nonNumericTokens <= 3) return money || "—";
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      <span title={text} style={{ color: "var(--ui-text-muted)" }}>—</span>
      <span style={pivotStyles.ocrUncertainBadge}>OCR uncertain</span>
    </span>
  );
}

export default function FinancialsTab({ applicationId }: Props) {
  const [data, setData] = useState<Response | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!applicationId) { setLoading(false); return; }
    setLoading(true);
    api.get<Response>(`/api/portal/applications/${applicationId}/financials`)
      .then((r) => { setData(r ?? { documents: [], fields: [] }); setError(null); })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load financials"))
      .finally(() => setLoading(false));
  }, [applicationId]);

  const pivot = useMemo(() => {
    if (!data) return null;
    const sortedDocs = [...data.documents].sort((a, b) => {
      const aTs = a.uploadedAt ? new Date(a.uploadedAt).getTime() : Number.POSITIVE_INFINITY;
      const bTs = b.uploadedAt ? new Date(b.uploadedAt).getTime() : Number.POSITIVE_INFINITY;
      return aTs - bTs;
    });

    // BF_PORTAL_v906_FINANCIAL_LINES - one row per standard financial line, in statement order; everything else
    // (email, invoice date, terms, names, dates) goes to "Document details".
    const matrix = new Map<string, Map<string, FinancialField>>();
    const details: FinancialField[] = [];
    for (const field of data.fields) {
      const line = financialLineFor(field.displayLabel, field.fieldKey);
      if (!line) {
        if (String(field.value ?? "").trim()) details.push(field);
        continue;
      }
      if (!matrix.has(line.key)) matrix.set(line.key, new Map());
      const row = matrix.get(line.key)!;
      const existing = row.get(field.documentId);
      if (!existing) {
        row.set(field.documentId, field);
      } else {
        const existingConfidence = Number.isFinite(existing.confidence) ? existing.confidence : Number.NEGATIVE_INFINITY;
        const incomingConfidence = Number.isFinite(field.confidence) ? field.confidence : Number.NEGATIVE_INFINITY;
        if (incomingConfidence > existingConfidence) row.set(field.documentId, field);
      }
    }
    const sortedRows = FINANCIAL_LINES.filter((l) => matrix.has(l.key)).map((l) => ({ key: l.key, label: l.label }));
    return { sortedDocs, sortedRows, matrix, details };
  }, [data]);

  if (!applicationId) return <div style={styles.placeholder}>Select an application to view financials.</div>;
  if (loading)        return <div style={styles.placeholder}>Loading financials…</div>;
  if (error)          return <div style={styles.error}>{error}</div>;

  const totalDocs = data?.documents.length ?? 0;
  if (totalDocs === 0) {
    return (
      <div style={styles.page}>
        <header style={styles.headerRow}>
          <h2 style={styles.title}>Financials</h2>
        </header>
        <div style={styles.emptyAll}>
          No financial documents have been uploaded yet. Once the applicant uploads
          P&L, Balance Sheet, Cash Flow, or Tax Returns, OCR-extracted fields will
          appear here automatically.
        </div>
      </div>
    );
  }

  const sortedDocs = pivot?.sortedDocs ?? [];
  const sortedRows = pivot?.sortedRows ?? [];
  const matrix = pivot?.matrix ?? new Map<string, Map<string, FinancialField>>();
  const anyPending = sortedDocs.some((doc) => {
    const ocr = (doc.ocrStatus ?? "").toLowerCase();
    return ocr === "pending" || ocr === "processing" || ocr === "queued";
  });

  return (
    <div style={styles.page}>
      <header style={styles.headerRow}>
        <h2 style={styles.title}>Financials</h2>
        <div style={styles.subtitle}>
          {totalDocs} document{totalDocs === 1 ? "" : "s"} on file
        </div>
      </header>

      {applicationId ? <StatementFigures applicationId={applicationId} /> : null}

      {/* BF_PORTAL_v941_FINANCIALS_FROM_STATEMENTS - the quick per-document OCR read stays, folded away. */}
      <details data-testid="ocr-per-document">
        <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 600, marginBottom: 8 }}>What the quick scan read from each document</summary>
      <section style={styles.section}>
        {sortedRows.length === 0 ? (
          <div style={styles.docNote}>
            {anyPending
              ? "OCR processing - extracted fields will appear here when ready."
              : "OCR finished but found no financial statement lines (revenue, assets, liabilities...) in these documents."}
          </div>
        ) : (
          <div style={pivotStyles.wrapper}>
            <table style={{ ...pivotStyles.table, minWidth: sortedDocs.length > 4 ? 720 : "100%" }}>
              <thead>
                <tr>
                  <th style={{ ...pivotStyles.thBase, ...pivotStyles.fieldHeader }}>Line</th>
                  {sortedDocs.map((doc) => {
                    const hasFields = data?.fields.some((f) => f.documentId === doc.documentId) ?? false;
                    return (
                      <th key={doc.documentId} style={{ ...pivotStyles.thBase, ...pivotStyles.docHeader }}>
                        <div style={pivotStyles.docHeaderName} title={doc.filename ?? "(untitled)"}>
                          {doc.filename ?? "(untitled)"}
                        </div>
                        <div style={pivotStyles.docHeaderPills}>
                          <DocStatusPill status={doc.status} />
                          <OcrStatusPill ocrStatus={doc.ocrStatus} hasFields={hasFields} />
                        </div>
                        <div style={pivotStyles.docHeaderDate}>uploaded {fmtDate(doc.uploadedAt)}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((row) => (
                  <tr key={row.key}>
                    <th style={{ ...pivotStyles.tdBase, ...pivotStyles.fieldCell }}>{row.label}</th>
                    {sortedDocs.map((doc) => {
                      const field = matrix.get(row.key)?.get(doc.documentId);
                      return (
                        <td key={`${row.key}-${doc.documentId}`} style={pivotStyles.tdBase}>
                          {field ? (
                            <div style={pivotStyles.valueWrap}>
                              <span style={pivotStyles.valueText}>{renderFinancialValue(row.key, field.value, true)}</span>
                              <ConfidencePill confidence={field.confidence} />
                            </div>
                          ) : (
                            <span style={pivotStyles.emptyDash}>—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </details>

      {/* BF_PORTAL_v906_FINANCIAL_LINES - non-financial fields OCR found, per document. */}
      {(pivot?.details ?? []).length > 0 && (
        <section style={styles.section} data-testid="financials-document-details">
          <h3 style={styles.sectionTitle}>Document details <span style={styles.sectionCount}>(not financial figures)</span></h3>
          {sortedDocs.map((doc) => {
            const list = (pivot?.details ?? []).filter((f) => f.documentId === doc.documentId);
            if (!list.length) return null;
            return (
              <div key={doc.documentId} style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ui-text-muted)", marginBottom: 4 }}>{doc.filename ?? "(untitled)"}</div>
                <dl style={{ display: "grid", gridTemplateColumns: "max-content 1fr", gap: "2px 16px", margin: 0, fontSize: 12 }}>
                  {list.map((f, i) => (
                    <div key={`${f.fieldKey}-${i}`} style={{ display: "contents" }}>
                      <dt style={{ color: "var(--ui-text-muted)" }}>{f.displayLabel}</dt>
                      <dd style={{ margin: 0, color: "var(--ui-text)", overflowWrap: "anywhere" }}>{String(f.value)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}

const pivotStyles: Record<string, CSSProperties> = {
  wrapper: { overflowX: "auto", border: "1px solid rgba(148, 163, 184, 0.3)", borderRadius: 10, background: "rgba(15, 23, 42, 0.02)" },
  table: { width: "100%", borderCollapse: "separate", borderSpacing: 0, minWidth: 720 },
  thBase: { background: "rgba(15, 23, 42, 0.95)", color: "rgba(248, 250, 252, 0.96)", borderBottom: "1px solid rgba(148, 163, 184, 0.45)", padding: "8px 12px", fontSize: 12, textAlign: "left" as const, verticalAlign: "top" as const },
  tdBase: { background: "rgba(15, 23, 42, 0.03)", color: "var(--ui-text)", borderBottom: "1px solid rgba(148, 163, 184, 0.2)", borderRight: "1px solid rgba(148, 163, 184, 0.2)", padding: "8px 12px", fontSize: 12, verticalAlign: "top" as const, minWidth: 200, maxWidth: 260, width: 240, wordBreak: "break-word" as const },
  fieldHeader: { position: "sticky" as const, left: 0, zIndex: 5, minWidth: 220, borderRight: "1px solid rgba(148, 163, 184, 0.45)" },
  docHeader: { position: "sticky" as const, top: 0, zIndex: 4, minWidth: 200, maxWidth: 260, width: 240, padding: "8px 12px", verticalAlign: "top" as const, borderRight: "1px solid rgba(148, 163, 184, 0.45)" },
  fieldCell: { position: "sticky" as const, left: 0, zIndex: 3, fontWeight: 600, color: "rgba(15, 23, 42, 0.92)", background: "rgba(248, 250, 252, 0.97)", borderRight: "1px solid rgba(148, 163, 184, 0.3)" },
  docHeaderName: { fontWeight: 700, fontSize: 12, whiteSpace: "nowrap" as const, overflow: "hidden", textOverflow: "ellipsis", maxWidth: 220, marginBottom: 6 },
  docHeaderPills: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" as const, marginBottom: 6 },
  docHeaderDate: { color: "rgba(226, 232, 240, 0.9)", fontSize: 11 },
  valueWrap: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 },
  valueText: { color: "var(--ui-text)", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" as const },
  emptyDash: { color: "rgba(71, 85, 105, 0.85)" },
  ocrUncertainBadge: { borderRadius: 999, background: "rgba(156, 163, 175, 0.16)", color: "var(--ui-text-muted)", padding: "1px 5px", fontSize: 10, fontWeight: 700 },
};


function DocStatusPill({ status }: { status: string | null }) {
  if (!status) return null;
  const s = status.toLowerCase();
  const tone =
    s === "accepted" ? styles.pillGreen :
    s === "rejected" ? styles.pillRed :
                       styles.pillAmber;
  const label =
    s === "accepted" ? "Accepted" :
    s === "rejected" ? "Rejected" :
                       "Not reviewed"; // v941: the document has not been accepted on the Documents tab yet
  return <span style={{ ...styles.pillBase, ...tone }}>{label}</span>;
}

function OcrStatusPill({ ocrStatus, hasFields }: { ocrStatus: string | null; hasFields: boolean }) {
  const s = (ocrStatus ?? "").toLowerCase();
  if (s === "completed" || hasFields) {
    return <span style={{ ...styles.ocrBase, ...styles.ocrGreen }}>OCR ✓</span>;
  }
  if (s === "failed") {
    return <span style={{ ...styles.ocrBase, ...styles.ocrRed }}>OCR failed</span>;
  }
  if (s === "processing") {
    return <span style={{ ...styles.ocrBase, ...styles.ocrBlue }}>OCR processing…</span>;
  }
  // BF_PORTAL_v837_NO_OCR_LABEL - a document that is never OCR'd is not "queued".
  if (s === "skipped") {
    return <span style={{ ...styles.ocrBase, color: "var(--ui-text-muted)", border: "1px solid var(--ui-border)" }}>No OCR needed</span>;
  }
  return <span style={{ ...styles.ocrBase, ...styles.ocrBlue }}>OCR queued</span>;
}

function ConfidencePill({ confidence }: { confidence: number }) {
  if (typeof confidence !== "number" || !Number.isFinite(confidence)) {
    return <span style={{ ...styles.confBase, ...styles.confLow }}>—</span>;
  }
  const pct = confidence > 1 ? Math.round(confidence) : Math.round(confidence * 100);
  const tone = pct >= 85 ? styles.confHigh : pct >= 60 ? styles.confMid : styles.confLow;
  return <span style={{ ...styles.confBase, ...tone }}>{pct}%</span>;
}

function fmtDate(v: string | null): string {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });
}

const styles: Record<string, CSSProperties> = {
  page: { padding: "16px 4px", maxWidth: "var(--bf-page-max)" },
  placeholder: { padding: 24, color: "var(--ui-text-muted)" },
  error: { padding: 24, color: "#b91c1c" },
  headerRow: { display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 16, gap: 12 },
  title: { fontSize: 20, fontWeight: 700, margin: 0, color: "var(--ui-text)" },
  subtitle: { fontSize: 13, color: "var(--ui-text-muted)", margin: 0 },
  emptyAll: { padding: 32, color: "var(--ui-text-muted)", lineHeight: 1.5, textAlign: "center", border: "1px dashed var(--ui-border)", borderRadius: 8, background: "var(--ui-surface-muted)" },

  section: { background: "var(--ui-surface-strong)", border: "1px solid var(--ui-border)", borderRadius: 12, padding: "12px 16px", marginBottom: 12, boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)" },
  sectionTitle: { fontSize: 13, fontWeight: 700, margin: "0 0 12px", color: "var(--ui-text)", display: "flex", alignItems: "center", gap: 8 },
  sectionCount: { color: "var(--ui-text-muted)", fontSize: 12, fontWeight: 500 },
  docList: { display: "flex", flexDirection: "column", gap: 12 },

  docCard: { border: "1px solid var(--ui-border)", borderRadius: 8, padding: 12, background: "var(--ui-surface-strong)" },
  docHeader: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" as const, marginBottom: 10, paddingBottom: 8, borderBottom: "1px solid var(--ui-border-soft)" },
  filename: { fontWeight: 600, color: "var(--ui-text)", fontSize: 13, flex: 1, minWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" as const },
  docMetaRight: { fontSize: 11, color: "var(--ui-text-muted)", marginLeft: "auto" },
  docNote: { padding: "8px 0", fontSize: 12, color: "var(--ui-text-muted)", fontStyle: "italic" },

  fieldsTable: { display: "grid", gridTemplateColumns: "max-content 1fr auto", gap: "6px 16px", fontSize: 13 },
  fieldRow: { display: "contents" },
  fieldLabel: { color: "var(--ui-text-muted)", fontWeight: 600 },
  fieldValue: { color: "var(--ui-text)", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" as const },

  pillBase: { padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: "0.04em" },
  pillGreen: { background: "#dcfce7", color: "#166534" },
  pillAmber: { background: "#fef3c7", color: "#854d0e" },
  pillRed:   { background: "#fee2e2", color: "#991b1b" },

  ocrBase: { padding: "1px 7px", borderRadius: 4, fontSize: 10, fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: "0.04em" },
  ocrGreen: { background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0" },
  ocrRed:   { background: "#fef2f2", color: "#b91c1c", border: "1px solid #fca5a5" },
  ocrBlue:  { background: "rgba(47, 168, 106, 0.12)", color: "var(--ui-accent-blue)", border: "1px solid #bfdbfe" },

  confBase: { padding: "1px 6px", borderRadius: 4, fontSize: 10, fontWeight: 700, textAlign: "center" as const, minWidth: 36 },
  confHigh: { background: "#dcfce7", color: "#166534" },
  confMid:  { background: "#fef3c7", color: "#854d0e" },
  confLow:  { background: "#fee2e2", color: "#991b1b" },
};
