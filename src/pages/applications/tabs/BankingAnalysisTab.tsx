// BF_PORTAL_BLOCK_1_31C_TAB_TEST_ALIGNMENT
// BF_PORTAL_BLOCK_1_31B_BANKING_TAB_RICH_UI
import { useCallback, useEffect, useState } from "react";
// BF_PORTAL_BLOCK_v191a_OCR_DIAGNOSTIC_PANEL_FIX_v1
import { api } from "@/api";
import { fetchBankingAnalysis, type BankingAnalysis } from "@/api/banking";
// BF_PORTAL_TREND_MONTH_v32
import { fmtMonth } from "@/pages/applications/_shared/fmtMonth";
import BankingTrendChart, {
  type BankingTrendMonth,
} from "@/pages/applications/_shared/BankingTrendChart";

type RichAnalysis = BankingAnalysis & {
  applicationId?: string;
  bankCount?: number;
  documentsAnalyzed?: number;
  status?: string;
  monthGroups?: BankingTrendMonth[];
  dateRange?: { start: string | null; end: string | null } | null;
  accounts?: Array<{
    name?: string;
    type?: string;
    balance?: number;
    recentCount?: number;
    note?: string;
  }>;
  inflows?: {
    totalDeposits?: number | null;
    averageMonthlyDeposits?: number | null;
  } | null;
  outflows?: { totalWithdrawals?: number | null } | null;
  cashFlow?: {
    currentMonthNet?: number | null;
    monthsProfitableNumerator?: number | null;
    monthsProfitableDenominator?: number | null;
  } | null;
  balances?: {
    averageDailyBalance?: number | null;
    negativeBalanceDays?: number | null;
  } | null;
  riskFlags?: {
    averageMonthlyNsfs?: number | null;
    daysWithInsufficientFunds?: number | null;
    unusualTransactions?: Array<{
      date?: string;
      amount?: number;
      description?: string;
      type?: string;
    }>;
  } | null;
  topVendors?: Array<{ vendor: string; total: number }>;
  // BF_PORTAL_BANKING_DISPLAY_v31
  currency?: string | null;
  integrityFlags?: string[];
  accountBalances?: Array<{
    accountLabel?: string | null;
    averageDailyBalance?: number | null;
    negativeBalanceDays?: number | null;
    days?: number | null;
  }>;
  documents?: Array<{
    document_id?: string;
    filename?: string | null;
    transaction_count?: number;
    usable_count?: number;
    pages?: number;
    error?: string;
  }>;
  lastError?: string | null;
  // BF_PORTAL_v906_BANKING_INSIGHTS - from BF-Server v906.
  running?: boolean;
  monthsSource?: "monthly_summaries" | "transactions" | "none";
  insights?: {
    nsfCount?: number;
    daysNegative?: number;
    transactionCount?: number;
    topPayees?: Array<{ name: string; total: number; count: number }>;
    topPayors?: Array<{ name: string; total: number; count: number }>;
    lenderPayments?: Array<{ name: string; total: number; count: number; months: number; averagePayment: number }>;
  } | null;
  statements?: StatementRead[];
};

// BF_PORTAL_v906_BANKING_INSIGHTS - "What the OCR read" for one statement.
type StatementRead = {
  document_id: string;
  filename?: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  openingBalance: number | null;
  closingBalance: number | null;
  deposits: number;
  withdrawals: number;
  transactionCount: number;
  nsfCount: number;
};
type ParsedTx = { document_id: string | null; date: string; description: string | null; amount: number; balance: number | null; is_nsf: boolean };
type TrendMonth = BankingTrendMonth & { averageBalance?: number | null; daysNegative?: number };

// Poll every few seconds while the analysis is queued or running, so staff never have to reload the tab.
export const BANKING_POLL_MS = 8000;
export function bankingIsRunning(d: { status?: string; running?: boolean } | null | undefined): boolean {
  if (!d) return false;
  if (d.running) return true;
  return ["pending", "queued", "in_progress", "analysis_in_progress"].includes(String(d.status ?? ""));
}

interface Props {
  applicationId?: string;
}

// BF_PORTAL_BLOCK_v_BANKING_DARK_PANELS_v1 — text + panel were hardcoded light
// (#0f172a on #fff), so every card in this tab rendered white-on-dark, breaking the
// theme. Point them at the theme-aware tokens (bright text + dark surface in dark
// mode, dark text + white in light mode).
const C = {
  text: "var(--ui-text)",
  muted: "var(--ui-text-muted)",
  border: "var(--ui-border)",
  panel: "var(--ui-surface-strong)",
};

const styles = {
  page: {
    padding: 24,
    color: C.text,
    display: "grid",
    gridTemplateColumns: "1fr 280px",
    gap: 20,
  } as React.CSSProperties,
  main: {
    minWidth: 0,
    display: "flex",
    flexDirection: "column" as const,
    gap: 16,
  } as React.CSSProperties,
  sidebar: {
    display: "flex",
    flexDirection: "column" as const,
    gap: 12,
  } as React.CSSProperties,
  header: { display: "flex", flexDirection: "column" as const, gap: 4 } as React.CSSProperties,
  title: { fontSize: 22, fontWeight: 700, margin: 0 } as React.CSSProperties,
  subtitle: { fontSize: 14, color: C.muted } as React.CSSProperties,
  panel: {
    background: C.panel,
    border: "1px solid " + C.border,
    borderRadius: 10,
    padding: 16,
  } as React.CSSProperties,
  panelTitle: {
    fontSize: 14,
    fontWeight: 700,
    marginBottom: 10,
    color: C.text,
  } as React.CSSProperties,
  twoUp: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 16,
  } as React.CSSProperties,
  metric: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "6px 0",
    fontSize: 13,
  } as React.CSSProperties,
  metricLabel: { color: C.muted } as React.CSSProperties,
  metricValue: { fontWeight: 600 } as React.CSSProperties,
  table: {
    width: "100%",
    borderCollapse: "collapse" as const,
    fontSize: 13,
  } as React.CSSProperties,
  th: {
    textAlign: "left" as const,
    padding: "8px 6px",
    color: C.muted,
    fontWeight: 600,
    borderBottom: "1px solid " + C.border,
  } as React.CSSProperties,
  td: {
    padding: "8px 6px",
    borderBottom: "1px solid var(--ui-surface-muted)",
  } as React.CSSProperties,
};

function bannerStyle(kind: "ok" | "wait" | "missing"): React.CSSProperties {
  const bg = kind === "ok" ? "#ecfdf5" : kind === "wait" ? "rgba(47, 168, 106, 0.12)" : "#fff7ed";
  const fg = kind === "ok" ? "#065f46" : kind === "wait" ? "var(--ui-accent-blue)" : "#9a3412";
  return {
    padding: 12,
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 500,
    background: bg,
    color: fg,
  };
}

function fmtMoney(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return "—";
  const n = Math.round(Number(v)) || 0; // UI_REVIEW_2026_11_19 - no "$-0"
  if (n < 0) return "($" + Math.abs(n).toLocaleString() + ")";
  return "$" + n.toLocaleString();
}

// BF_PORTAL_TREND_MONTH_v32 - moved to _shared/fmtMonth so the trend chart uses
// the same implementation; re-exported here for existing importers.
export { fmtMonth };

// BF_PORTAL_BLOCK_v609_FOUR_FIXES_v1 — accept auto-skip flag; render a clear
// "Skipped — no bank statements" message instead of the misleading
// "Analysis complete" / all-zeros state.
function StatusBanner({ status, autoSkip }: { status?: string; autoSkip?: boolean }) {
  if (autoSkip) {
    return <div style={bannerStyle("missing")}>Banking analysis skipped — no bank statements detected in uploaded documents. Upload statements (PDF/CSV/OFX) and the analysis will retry automatically.</div>;
  }
  if (status === "no_bank_statements") {
    return <div style={bannerStyle("missing")}>No bank statements on file — request from applicant.</div>;
  }
  if (status === "analysis_in_progress") {
    return <div style={bannerStyle("wait")}>Bank statements detected — analysis is running in the background.</div>;
  }
  if (status === "analysis_complete") {
    return <div style={bannerStyle("ok")}>Analysis complete.</div>;
  }
  return null;
}

export default function BankingAnalysisTab({ applicationId }: Props) {
  const [data, setData] = useState<RichAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // BF_PORTAL_BANKING_RERUN_v33
  const [rerunning, setRerunning] = useState(false);
  // BF_PORTAL_v906_BANKING_INSIGHTS - the tab refreshes itself while the analysis is queued or running.
  const [queuedAt, setQueuedAt] = useState<number | null>(null);
  const [rerunError, setRerunError] = useState<string | null>(null);

  const refetch = useCallback(async (initial = false) => {
    if (!applicationId) return;
    if (initial) setLoading(true);
    try {
      const res = await fetchBankingAnalysis(applicationId);
      setData(res as RichAnalysis);
      setError(null);
    } catch (err) {
      if (initial) setError(err instanceof Error ? err.message : "Unable to load banking analysis");
    } finally {
      if (initial) setLoading(false);
    }
  }, [applicationId]);

  useEffect(() => {
    if (!applicationId) {
      setLoading(false);
      return;
    }
    void refetch(true);
  }, [applicationId, refetch]);

  const running = bankingIsRunning(data) || queuedAt !== null;
  useEffect(() => {
    if (!running || !applicationId) return;
    const t = setInterval(() => { void refetch(false); }, BANKING_POLL_MS);
    return () => clearInterval(t);
  }, [running, applicationId, refetch]);
  // A queued re-run counts as running until the server reports a status change (or two minutes pass).
  useEffect(() => {
    if (queuedAt === null) return;
    if (data && !bankingIsRunning(data) && Date.now() - queuedAt > BANKING_POLL_MS * 2) { setQueuedAt(null); setRerunning(false); }
    if (Date.now() - queuedAt > 120_000 && !bankingIsRunning(data)) { setQueuedAt(null); setRerunning(false); }
  }, [data, queuedAt]);

  // BF_PORTAL_BANKING_RERUN_v33 - queues a fresh pipeline run. The server sets
  // the row back to pending; the banking worker picks it up on its next tick.
  const onRerun = () => {
    setRerunning(true);
    setRerunError(null);
    api.post("/api/applications/" + applicationId + "/banking-analysis/retry", {})
      .then(() => { setQueuedAt(Date.now()); void refetch(false); })
      .catch((e) => {
        setRerunning(false);
        setRerunError("Could not queue the analysis: " + (e instanceof Error ? e.message : String(e)));
      });
  };

  if (!applicationId) return <div style={{ padding: 24 }}>No application selected.</div>;
  if (loading) return <div style={{ padding: 24 }}>Loading banking analysis…</div>;
  if (error) return <div style={{ padding: 24, color: "#b91c1c" }}>Couldn't load banking analysis: <span>{error}</span></div>;
  if (!data) return <DiagnosticPanel applicationId={applicationId} />;
  if ((data as any).status === "failed") {
    const d: any = data;
    const onRetry = () => onRerun(); // BF_PORTAL_v906_BANKING_INSIGHTS - re-run and refresh in place, no page reload
    return (
      <div style={{ border: "1px solid #fecaca", background: "#fef2f2", color: "#7f1d1d", padding: 16, borderRadius: 8, margin: 16 }}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>Banking analysis failed.</div>
        <div style={{ fontSize: 13, marginBottom: 8, fontFamily: "monospace", whiteSpace: "pre-wrap" }}>{d.lastError || "No error message recorded."}</div>
        <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 12 }}>Attempts: {d.attemptCount || 0} of {d.maxAttempts || 3}</div>
        <button onClick={onRetry} disabled={rerunning} style={{ background: "#7f1d1d", color: "white", border: "none", padding: "8px 16px", borderRadius: 6, cursor: "pointer", fontSize: 13, fontWeight: 600 }}>{running ? "Analysis running…" : "Re-run analysis"}</button>
        {rerunError ? <div role="alert" style={{ marginTop: 8, fontSize: 13 }}>{rerunError}</div> : null}
      </div>
    );
  }

  const months = ((data.monthGroups ?? []) as unknown) as TrendMonth[];
  const ins = data.insights ?? null;
  const statements = data.statements ?? [];
  const unusual = data.riskFlags?.unusualTransactions ?? [];
  const vendors = data.topVendors ?? [];
  const period =
    data.dateRange?.start && data.dateRange?.end
      ? fmtMonth(data.dateRange.start) + " – " + fmtMonth(data.dateRange.end)
      : null;
  const docCount = data.documentsAnalyzed ?? null;
  // BF_PORTAL_BANKING_DISPLAY_v31
  const needsReview = (data as any).status === "needs_review";
  const flags = data.integrityFlags ?? [];
  const accountBalances = data.accountBalances ?? [];
  const docs = data.documents ?? [];
  const skipped = docs.filter((d) => typeof d.error === "string" && d.error.length > 0);

  const monthsProfitableLabel =
    data.cashFlow?.monthsProfitableNumerator != null &&
    data.cashFlow?.monthsProfitableDenominator != null
      ? data.cashFlow.monthsProfitableNumerator + " / " + data.cashFlow.monthsProfitableDenominator
      : "—";

  return (
    <div style={styles.page}>
      <div style={styles.main}>
        <div style={styles.header}>
          <h2 style={styles.title}>Banking Analysis</h2>
          <span style={styles.subtitle}>
            {period ? "Based on bank statements: " + period : months.length ? months.length + "-month analysis" : "No statements analyzed yet" /* BF_PORTAL_NO_ZERO_MONTH_v1 */}
            {docCount !== null
              ? " · " + docCount + " document" + (docCount === 1 ? "" : "s") + " analyzed"
              : ""}
          </span>
          <div style={{ display: "none" }}>{data.bankCount ?? ""}</div>
          <div style={{ display: "none" }}>{docCount ?? ""}</div>
        </div>

        {/* BF_PORTAL_BANKING_RERUN_v33 */}
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
          <button
            type="button"
            onClick={onRerun}
            disabled={rerunning || running}
            title="Recompute every figure on this page from the uploaded statements"
            data-testid="banking-rerun"
            style={{
              padding: "8px 14px",
              borderRadius: 8,
              border: "1px solid var(--ui-border)",
              background: "var(--ui-surface-strong)",
              color: "var(--ui-text)",
              fontSize: 13,
              fontWeight: 600,
              cursor: rerunning ? "default" : "pointer",
              opacity: rerunning ? 0.6 : 1,
            }}
          >
            {running ? "Analysis running…" : "Re-run analysis"}
          </button>
        </div>
        {running && (
          <div role="status" data-testid="banking-running" style={bannerStyle("wait")}>
            The analysis is running. This page updates by itself when it finishes; you do not need to reload it.
          </div>
        )}
        {rerunError && <div role="alert" style={bannerStyle("missing")}>{rerunError}</div>}

        <StatusBanner status={data.status} autoSkip={Boolean((data as any)?.banking_auto_skip ?? (data as any)?.bankingAutoSkip)} />

        {needsReview && (
          <div style={{ border: "1px solid #fde68a", background: "#fffbeb", color: "#78350f", padding: 16, borderRadius: 8, marginBottom: 16 }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>These figures need a human eye before you quote them.</div>
            {flags.length > 0 ? (
              <ul style={{ margin: "0 0 8px", paddingLeft: 18, fontSize: 13 }}>
                {flags.map((f, i) => (
                  <li key={i} style={{ marginBottom: 4 }}>{f}</li>
                ))}
              </ul>
            ) : null}
            <div style={{ fontSize: 12, whiteSpace: "pre-wrap", opacity: 0.85 }}>{(data as any).lastError || ""}</div>
          </div>
        )}

        {accountBalances.length > 0 && (
          <div style={styles.panel}>
            <div style={styles.panelTitle}>
              Balance by account{data.currency ? " (" + data.currency + ")" : ""}
            </div>
            {accountBalances.map((a, i) => (
              <div key={i} style={styles.metric}>
                <span>
                  <strong>{a.accountLabel ?? "Unidentified account"}</strong>
                  <div style={{ fontSize: 11, color: C.muted }}>
                    Average daily balance over {a.days ?? 0} day{a.days === 1 ? "" : "s"}
                    {a.negativeBalanceDays ? " · " + a.negativeBalanceDays + " day(s) negative" : ""}
                  </div>
                </span>
                <span style={styles.metricValue}>{fmtMoney(a.averageDailyBalance ?? null)}</span>
              </div>
            ))}
          </div>
        )}

        {docs.length > 0 && (
          <div style={styles.panel}>
            <div style={styles.panelTitle}>Statements analyzed</div>
            {docs.map((d, i) => (
              <div key={d.document_id ?? i} style={styles.metric}>
                <span>
                  <strong>{d.filename ?? "Untitled document"}</strong>
                  <div style={{ fontSize: 11, color: C.muted }}>
                    {(d.pages ?? 0) + " page" + (d.pages === 1 ? "" : "s")}
                    {" · " + (d.usable_count ?? 0) + " transaction" + (d.usable_count === 1 ? "" : "s") + " used"}
                  </div>
                  {d.error ? (
                    <div style={{ fontSize: 12, color: "#b45309", marginTop: 2 }}>{d.error}</div>
                  ) : null}
                </span>
                <span style={styles.metricValue}>{d.error ? "Not counted" : "Counted"}</span>
              </div>
            ))}
            {/* BF_PORTAL_v906_BANKING_INSIGHTS */}
            {docs.map((d, i) => {
              const st = statements.find((x) => x.document_id === d.document_id);
              return d.document_id ? <OcrReadDetails key={`ocr-${d.document_id ?? i}`} applicationId={applicationId} documentId={d.document_id} filename={d.filename ?? null} statement={st ?? null} /> : null;
            })}
            {skipped.length > 0 ? (
              <div style={{ fontSize: 11, color: C.muted, marginTop: 6 }}>
                {skipped.length} document(s) were left out of the totals for the reasons above.
              </div>
            ) : null}
          </div>
        )}

        <div style={styles.twoUp}>
          <div style={styles.panel}>
            <div style={styles.panelTitle}>All Accounts Combined</div>
            <div style={styles.metric}>
              <span style={styles.metricLabel}>Total Average Monthly Deposits</span>
              <span style={styles.metricValue}>
                {fmtMoney(data.inflows?.averageMonthlyDeposits ?? null)}
              </span>
            </div>
            <div style={styles.metric}>
              <span style={styles.metricLabel}>Average Daily Balance</span>
              <span style={styles.metricValue}>
                {fmtMoney(data.balances?.averageDailyBalance ?? null)}
              </span>
            </div>
            <div style={styles.metric}>
              <span style={styles.metricLabel}>Negative Balance Days</span>
              <span style={styles.metricValue}>
                {data.balances?.negativeBalanceDays ?? "—"}
              </span>
            </div>
          </div>

          <div style={styles.panel}>
            <div style={styles.panelTitle}>Detailed Summary</div>
            <div style={styles.metric}>
              <span style={styles.metricLabel}>Total Deposits</span>
              <span style={styles.metricValue}>
                {fmtMoney(data.inflows?.totalDeposits ?? null)}
              </span>
            </div>
            <div style={styles.metric}>
              <span style={styles.metricLabel}>Total Withdrawals</span>
              <span style={styles.metricValue}>
                {fmtMoney(data.outflows?.totalWithdrawals ?? null)}
              </span>
            </div>
          </div>
        </div>

        <div style={styles.panel}>
          <div style={styles.panelTitle}>{months.length ? `${months.length}-Month Trend` : "Monthly Trend"}</div>
          {months.length === 0 ? (
            <div style={{ color: C.muted, fontSize: 13 }}>{running ? "The analysis is running; the trend appears when it finishes." : "No monthly data yet."}</div>
          ) : <BankingTrendChart months={months} />}
        </div>

        <div style={styles.panel} data-testid="banking-monthly">
          <div style={styles.panelTitle}>Monthly Cash Flow Summary</div>
          {months.length === 0 ? (
            <div style={{ color: C.muted, fontSize: 13 }}>
              {running ? "The analysis is running; the monthly figures appear when it finishes."
                : (ins?.transactionCount ?? 0) > 0 ? "Monthly figures could not be worked out from the statements. Re-run the analysis."
                : "No monthly data yet."}
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>Month</th>
                  <th style={{ ...styles.th, textAlign: "right" }}>Deposits</th>
                  <th style={{ ...styles.th, textAlign: "right" }}>Withdrawals</th>
                  <th style={{ ...styles.th, textAlign: "right" }}>Net Cash Flow</th>
                  <th style={{ ...styles.th, textAlign: "right" }}>Average balance</th>
                  <th style={{ ...styles.th, textAlign: "right" }}>Ending balance</th>
                  <th style={{ ...styles.th, textAlign: "right" }}>NSFs</th>
                  <th style={{ ...styles.th, textAlign: "right" }}>Days negative</th>
                </tr>
              </thead>
              <tbody>
                {months.map((m) => (
                  <tr key={m.month}>
                    <td style={styles.td}>{fmtMonth(m.month)}</td>
                    <td style={{ ...styles.td, textAlign: "right" }}>
                      {fmtMoney(m.deposits)}
                    </td>
                    <td style={{ ...styles.td, textAlign: "right" }}>
                      {fmtMoney(-Math.abs(m.withdrawals))}
                    </td>
                    <td style={{ ...styles.td, textAlign: "right", fontWeight: 600 }}>
                      {fmtMoney(m.net)}
                    </td>
                    <td style={{ ...styles.td, textAlign: "right" }}>{fmtMoney(m.averageBalance ?? null)}</td>
                    <td style={{ ...styles.td, textAlign: "right" }}>{fmtMoney(m.endingBalance ?? null)}</td>
                    <td style={{ ...styles.td, textAlign: "right" }}>{m.nsfCount ?? 0}</td>
                    <td style={{ ...styles.td, textAlign: "right" }}>{m.daysNegative ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>

        {/* BF_PORTAL_v906_BANKING_INSIGHTS - lender and MCA payments, payees and payors. */}
        <div style={styles.panel} data-testid="banking-lender-payments">
          <div style={styles.panelTitle}>Lender and MCA payments detected</div>
          {(ins?.lenderPayments ?? []).length === 0 ? (
            <div style={{ color: C.muted, fontSize: 13 }}>{(ins?.transactionCount ?? 0) > 0 ? "No regular lender, loan, lease or cash-advance payments were recognised." : "Appears once the statements are analyzed."}</div>
          ) : (
            <table style={styles.table}>
              <thead><tr><th style={styles.th}>Paid to</th><th style={{ ...styles.th, textAlign: "right" }}>Payments</th><th style={{ ...styles.th, textAlign: "right" }}>Months</th><th style={{ ...styles.th, textAlign: "right" }}>Average payment</th><th style={{ ...styles.th, textAlign: "right" }}>Total</th></tr></thead>
              <tbody>{(ins?.lenderPayments ?? []).map((l) => (
                <tr key={l.name}><td style={styles.td}>{l.name}</td><td style={{ ...styles.td, textAlign: "right" }}>{l.count}</td><td style={{ ...styles.td, textAlign: "right" }}>{l.months}</td><td style={{ ...styles.td, textAlign: "right" }}>{fmtMoney(l.averagePayment)}</td><td style={{ ...styles.td, textAlign: "right" }}>{fmtMoney(l.total)}</td></tr>
              ))}</tbody>
            </table>
          )}
          <div style={{ fontSize: 11, color: C.muted, marginTop: 6 }}>Recognised from the transaction descriptions. A hint to check against the statements, not a finding.</div>
        </div>

        <div style={styles.twoUp}>
          <PartyPanel title="Top payees (money out)" rows={ins?.topPayees ?? []} testId="banking-payees" />
          <PartyPanel title="Top payors (money in)" rows={ins?.topPayors ?? []} testId="banking-payors" />
        </div>

        <div style={styles.panel}>
          <div style={styles.panelTitle}>Large, Unusual, and NSF Transactions</div>
          {unusual.length === 0 ? (
            <div style={{ color: C.muted, fontSize: 13 }}>None flagged.</div>
          ) : (
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>Transaction</th>
                  <th style={styles.th}>Date</th>
                  <th style={{ ...styles.th, textAlign: "right" }}>Amount</th>
                  <th style={styles.th}>Type</th>
                </tr>
              </thead>
              <tbody>
                {unusual.map((u, i) => (
                  <tr key={i}>
                    <td style={styles.td}>{u.description || (u.type ? String(u.type).replace(/_/g, " ") : "Transaction")}</td>
                    <td style={{ ...styles.td, whiteSpace: "nowrap" }}>{u.date ?? "—"}</td>
                    <td style={{ ...styles.td, textAlign: "right" }}>{fmtMoney(u.amount)}</td>
                    <td style={styles.td}>{u.type ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div style={styles.sidebar}>
        <div style={styles.panel}>
          <div style={styles.panelTitle}>Key Financial Metrics</div>
          <div style={styles.metric}>
            <span style={styles.metricLabel}>Average Daily Balance</span>
            <span style={styles.metricValue}>
              {fmtMoney(data.balances?.averageDailyBalance ?? null)}
            </span>
          </div>
          <div style={styles.metric}>
            <span style={styles.metricLabel}>Average Monthly NSFs</span>
            <span style={styles.metricValue}>{data.riskFlags?.averageMonthlyNsfs ?? "—"}</span>
          </div>
          <div style={styles.metric}>
            <span style={styles.metricLabel}>Days w/ Insufficient Funds</span>
            <span style={styles.metricValue}>
              {data.riskFlags?.daysWithInsufficientFunds ?? "—"}
            </span>
          </div>
          <div style={styles.metric}>
            <span style={styles.metricLabel}>NSF / returned items</span>
            <span style={styles.metricValue} data-testid="banking-nsf-count">{ins ? ins.nsfCount ?? 0 : "—"}</span>
          </div>
          <div style={styles.metric}>
            <span style={styles.metricLabel}>Days below zero</span>
            <span style={styles.metricValue} data-testid="banking-days-negative">{ins ? ins.daysNegative ?? 0 : "—"}</span>
          </div>
          <div style={styles.metric}>
            <span style={styles.metricLabel}>Months Profitable</span>
            <span style={styles.metricValue}>{monthsProfitableLabel}</span>
          </div>
          <div style={styles.metric}>
            <span style={styles.metricLabel}>Current Month Net Cash Flow</span>
            <span style={styles.metricValue}>
              {fmtMoney(data.cashFlow?.currentMonthNet ?? null)}
            </span>
          </div>
        </div>

        <div style={styles.panel}>
          <div style={styles.panelTitle}>Top Vendors / Payments</div>
          {vendors.length === 0 ? (
            <div style={{ color: C.muted, fontSize: 13 }}>No vendor data yet.</div>
          ) : (
            vendors.map((v, i) => (
              <div key={i} style={styles.metric}>
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    maxWidth: 160,
                  }}
                >
                  {v.vendor}
                </span>
                <span style={styles.metricValue}>{fmtMoney(v.total)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// BF_PORTAL_v906_BANKING_INSIGHTS
function PartyPanel({ title, rows, testId }: { title: string; rows: Array<{ name: string; total: number; count: number }>; testId: string }) {
  return (
    <div style={styles.panel} data-testid={testId}>
      <div style={styles.panelTitle}>{title}</div>
      {rows.length === 0 ? <div style={{ color: C.muted, fontSize: 13 }}>Appears once the statements are analyzed.</div> : rows.map((r) => (
        <div key={r.name} style={styles.metric}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 220 }} title={r.name}>{r.name} <span style={{ color: C.muted, fontSize: 11 }}>({r.count})</span></span>
          <span style={styles.metricValue}>{fmtMoney(r.total)}</span>
        </div>
      ))}
    </div>
  );
}

// BF_PORTAL_v906_BANKING_INSIGHTS - "What the OCR read" from one statement: its period, opening and closing balance,
// totals, the number of transactions, and (on demand) every parsed transaction.
export function OcrReadDetails({ applicationId, documentId, filename, statement }: { applicationId: string; documentId: string; filename: string | null; statement: StatementRead | null }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ParsedTx[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open || rows) return;
    let cancelled = false;
    api.get<{ transactions?: ParsedTx[] }>(`/api/applications/${applicationId}/banking-analysis/transactions`, { params: { document_id: documentId } })
      .then((r) => { if (!cancelled) setRows(Array.isArray(r?.transactions) ? r.transactions : []); })
      .catch((e) => { if (!cancelled) setErr(e instanceof Error ? e.message : "Could not load the transactions."); });
    return () => { cancelled = true; };
  }, [open, rows, applicationId, documentId]);
  return (
    <details data-testid={`ocr-read-${documentId}`} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)} style={{ borderTop: "1px solid var(--ui-border)", padding: "8px 0", fontSize: 13 }}>
      <summary style={{ cursor: "pointer", fontWeight: 600, color: C.text }}>What the OCR read: {filename ?? "statement"}</summary>
      {statement ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8, margin: "8px 0" }}>
          <Fact label="Statement period" value={statement.periodStart && statement.periodEnd ? `${statement.periodStart} to ${statement.periodEnd}` : "—"} />
          <Fact label="Opening balance" value={fmtMoney(statement.openingBalance)} />
          <Fact label="Closing balance" value={fmtMoney(statement.closingBalance)} />
          <Fact label="Total deposits" value={fmtMoney(statement.deposits)} />
          <Fact label="Total withdrawals" value={fmtMoney(statement.withdrawals)} />
          <Fact label="Transactions" value={String(statement.transactionCount)} />
          <Fact label="NSF items" value={String(statement.nsfCount)} />
        </div>
      ) : <div style={{ color: C.muted, margin: "6px 0" }}>No transactions were read from this statement.</div>}
      {open && (err ? <div role="alert" style={{ color: "#b91c1c" }}>{err}</div> : !rows ? <div style={{ color: C.muted }}>Loading transactions…</div> : rows.length === 0 ? null : (
        <div style={{ maxHeight: 320, overflow: "auto", border: "1px solid var(--ui-border)", borderRadius: 6 }}>
          <table style={styles.table}>
            <thead><tr><th style={styles.th}>Date</th><th style={styles.th}>Description</th><th style={{ ...styles.th, textAlign: "right" }}>Amount</th><th style={{ ...styles.th, textAlign: "right" }}>Balance</th></tr></thead>
            <tbody>{rows.map((t, i) => (
              <tr key={i}>
                <td style={styles.td}>{t.date}</td>
                <td style={styles.td}>{t.description ?? "—"}{t.is_nsf ? <strong style={{ color: "#991b1b" }}> (NSF)</strong> : null}</td>
                <td style={{ ...styles.td, textAlign: "right" }}>{fmtMoney(t.amount)}</td>
                <td style={{ ...styles.td, textAlign: "right" }}>{fmtMoney(t.balance)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
    </details>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return <div><div style={{ fontSize: 11, color: C.muted }}>{label}</div><div style={{ fontWeight: 600, color: C.text }}>{value}</div></div>;
}

// BF_PORTAL_BLOCK_v191a_OCR_DIAGNOSTIC_PANEL_FIX_v1
// Renders inside the Banking tab when there's no analysis data yet. Fetches
// the server-side diagnostic and shows the human-readable diagnosis line.
function DiagnosticPanel({ applicationId }: { applicationId?: string | null }) {
  const [diag, setDiag] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!applicationId) return;
    let cancelled = false;
    api
      .get<any>(`/api/portal/applications/${applicationId}/ocr-diagnostic`)
      .then((res) => { if (!cancelled) setDiag(res); })
      .catch((e) => { if (!cancelled) setErr((e && e.message) || "diagnostic fetch failed"); });
    return () => { cancelled = true; };
  }, [applicationId]);

  return (
    <div style={{ padding: 24 }}>
      <div style={{ fontSize: 16, fontWeight: 600, color: "var(--ui-text)", marginBottom: 8 }}>
        Banking analysis: no data yet
      </div>
      <div style={{ fontSize: 13, color: "var(--ui-text-muted)", marginBottom: 16 }}>
        Banking analysis runs after bank statements are uploaded and processed by OCR.
        If this is taking too long, here is what is happening behind the scenes:
      </div>
      {err ? (
        <div style={{ padding: 12, background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 6, color: "#b91c1c", fontSize: 13 }}>
          Could not fetch diagnostic: {err}
        </div>
      ) : !diag ? (
        <div style={{ fontSize: 13, color: "var(--ui-text-muted)" }}>Loading diagnostic…</div>
      ) : (
        <div style={{ background: "var(--ui-surface-muted)", border: "1px solid var(--ui-border)", borderRadius: 8, padding: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: "var(--ui-text)", marginBottom: 8 }}>
            Diagnosis
          </div>
          <div style={{ fontSize: 13, color: "var(--ui-text)", marginBottom: 16, padding: 10, background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 4 }}>
            {(diag && diag.diagnosis) || "(no diagnosis returned)"}
          </div>
          <details>
            <summary style={{ cursor: "pointer", fontSize: 13, color: "var(--ui-text-muted)" }}>
              Raw diagnostic data
            </summary>
            <pre style={{ marginTop: 8, padding: 12, background: "var(--ui-surface-muted)", color: "var(--ui-text)", borderRadius: 4, fontSize: 11, overflowX: "auto" }}>
              {JSON.stringify(diag, null, 2)}
            </pre>
          </details>
        </div>
      )}
    </div>
  );
}
