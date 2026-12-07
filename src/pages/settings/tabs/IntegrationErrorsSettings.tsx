// BF_PORTAL_INTEGRATION_ERRORS_v1 - one screen for failures from SendGrid, Twilio, Microsoft email and SignNow.
import { useCallback, useEffect, useState } from "react";
import api from "@/api";
import Button from "@/components/ui/Button";
import ErrorBanner from "@/components/ui/ErrorBanner";
import { getErrorMessage } from "@/utils/errors";

type Service = "sendgrid" | "twilio" | "microsoft" | "signnow";
type IntegrationError = { id: string; service: Service; kind: string; message: string; target: string | null; occurred_at: string; resolved_at: string | null };
type Counts = Record<Service, { open: number; last_at: string | null }>;

export const SERVICE_LABEL: Record<Service, string> = { sendgrid: "SendGrid email", twilio: "Twilio texts", microsoft: "Microsoft email", signnow: "SignNow" };
const SERVICES: Service[] = ["sendgrid", "twilio", "microsoft", "signnow"];
const KIND_LABEL: Record<string, string> = {
  send_failed: "Email not sent", flow_send_failed: "Flow email not sent", sms_failed: "Text failed", sms_undelivered: "Text not delivered", api_error: "SignNow request failed",
};
const when = (iso: string) => new Date(iso).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// BF_PORTAL_INTEGRATION_ERRORS_BI_v1 - in the BI silo the same screen reads BI-Server (/api/v1/bi/integration-errors).
const IntegrationErrorsSettings = ({ base = "/api/integration-errors" }: { base?: string }) => {
  const [service, setService] = useState<Service | "all">("all");
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const [rows, setRows] = useState<IntegrationError[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true); setError(null);
    try {
      const r = await api.get<{ errors: IntegrationError[]; services: Counts }>(base, { params: { status, service: service === "all" ? undefined : service } });
      setRows(r.errors ?? []); setCounts(r.services ?? null);
    } catch (e) { setError(getErrorMessage(e, "Could not load integration errors.")); }
    finally { setBusy(false); }
  }, [base, service, status]);
  useEffect(() => { void load(); }, [load]);

  const resolve = async (id: string) => {
    try { await api.post(`${base}/${id}/resolve`); setRows((r) => r.filter((x) => x.id !== id)); void load(); }
    catch (e) { setError(getErrorMessage(e, "Could not mark it fixed.")); }
  };
  const resolveAll = async () => {
    try { await api.post(`${base}/resolve-all`, service === "all" ? {} : { service }); void load(); }
    catch (e) { setError(getErrorMessage(e, "Could not mark them fixed.")); }
  };

  return (
    <div className="integration-errors">
      <p style={{ marginTop: 0, color: "var(--ui-text-muted)" }}>Emails, texts and signing requests that failed. Mark one fixed once it is dealt with.</p>
      {error && <ErrorBanner message={error} />}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "8px 0 16px" }}>
        <button type="button" className={`ui-chip${service === "all" ? " is-active" : ""}`} onClick={() => setService("all")}>All</button>
        {SERVICES.map((s) => (
          <button key={s} type="button" className={`ui-chip${service === s ? " is-active" : ""}`} onClick={() => setService(s)} aria-label={`${SERVICE_LABEL[s]} (${counts?.[s]?.open ?? 0} open)`}>
            {SERVICE_LABEL[s]} <strong style={{ color: (counts?.[s]?.open ?? 0) > 0 ? "#C0392B" : undefined }}>{counts?.[s]?.open ?? 0}</strong>
          </button>
        ))}
        <span style={{ flex: 1 }} />
        <select value={status} onChange={(e) => setStatus(e.target.value as "open" | "resolved")} aria-label="Show">
          <option value="open">Open</option>
          <option value="resolved">Fixed</option>
        </select>
        <Button variant="secondary" onClick={() => void load()} disabled={busy}>Refresh</Button>
        {status === "open" && rows.length > 0 && <Button variant="secondary" onClick={() => void resolveAll()}>Mark all fixed</Button>}
      </div>
      {rows.length === 0 && !busy ? (
        <p>{status === "open" ? "No open failures." : "Nothing marked fixed yet."}</p>
      ) : (
        <table className="ui-table" style={{ width: "100%" }}>
          <thead><tr><th>When</th><th>Service</th><th>What happened</th><th>To</th><th>Detail</th>{status === "open" && <th />}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td style={{ whiteSpace: "nowrap" }}>{when(r.occurred_at)}</td>
                <td>{SERVICE_LABEL[r.service] ?? r.service}</td>
                <td>{KIND_LABEL[r.kind] ?? r.kind}</td>
                <td>{r.target ?? ""}</td>
                <td style={{ maxWidth: 420, overflowWrap: "anywhere" }}>{r.message}</td>
                {status === "open" && <td><Button variant="secondary" onClick={() => void resolve(r.id)}>Mark fixed</Button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

export default IntegrationErrorsSettings;
