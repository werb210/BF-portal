// BF_PORTAL_LINKEDIN_CONNECT_v1 (Todd 2026-12-08) - LinkedIn approved Lead Sync, Matched Audiences and Conversions.
//   LinkedInConnectPanel        Connect LinkedIn Ads once (LinkedIn's sign-in); shows the ad account and when it expires.
//   LinkedInLeadsPanel          LinkedIn lead-form leads, the CRM contact each became, Sync now, and which silo each
//                               form's leads go to.
//   LinkedInAudiencePushButtons send the ideal-client / exclusion lists straight to LinkedIn (no CSV).
// Server: /api/linkedin-ads/* (BF-Server BF_SERVER_LINKEDIN_ADS_CONNECT_v1).
import { useCallback, useEffect, useState } from "react";
import { api } from "@/api";
import { serverMessage, unwrap } from "@/components/marketing/marketingTools";
import { LinkedInFormFollowUp, type FollowUpForm } from "@/components/marketing/LinkedInMore"; // BF_PORTAL_LINKEDIN_MORE_v1

type Audience = { kind: string; name: string; segment_id: string; last_pushed_at: string | null; last_count: number | null; last_error: string | null };
export type LinkedInStatus = {
  app_configured: boolean; connected: boolean; account_id: string | null; scopes_granted: string | null;
  connected_at: string | null; refresh_expires_at: string | null; redirect_uri: string;
  lead_sync: { last_at: string | null; last_error: string | null; total: number; last_30_days: number };
  audiences: Audience[]; conversions_configured: boolean;
  organizations?: Array<{ id: string; name: string | null }>;
};
type Lead = { id: string; lead_type?: string | null; form_name: string | null; submitted_at: string; silo: string; name: string | null; email: string | null; phone: string | null; company: string | null; job_title: string | null; contact_id: string | null; contact_name: string | null; note: string | null };
type Form = FollowUpForm & { silo: string; leads: number }; // BF_PORTAL_LINKEDIN_MORE_v1

const muted = { color: "var(--ui-text-muted)" } as const;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "never");
const dateOnly = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : "");

function useLinkedInStatus() {
  const [status, setStatus] = useState<LinkedInStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    api.get("/api/linkedin-ads/status").then((r) => { setStatus(unwrap<LinkedInStatus>(r)); setFailed(false); }).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);
  return { status, failed, reload: load };
}

export function LinkedInConnectPanel() {
  const { status, failed, reload } = useLinkedInStatus();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("linkedin") === "connected") return "LinkedIn Ads is connected.";
    if (q.get("linkedin") === "error") return `LinkedIn sign-in did not finish: ${q.get("why") ?? "try again."}`;
    return null;
  });
  const connect = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = unwrap<{ url?: string }>(await api.post("/api/linkedin-ads/connect", {}));
      if (r?.url) window.location.assign(r.url);
      else setMsg("The server did not return LinkedIn's sign-in link.");
    } catch (e) {
      setMsg(serverMessage(e, "Could not start the LinkedIn sign-in."));
    } finally { setBusy(false); }
  };
  const disconnect = async () => {
    setBusy(true); setMsg(null);
    try { await api.post("/api/linkedin-ads/disconnect", {}); setMsg("Disconnected."); reload(); }
    catch (e) { setMsg(serverMessage(e, "Could not disconnect.")); }
    finally { setBusy(false); }
  };
  const expiresSoon = status?.refresh_expires_at ? new Date(status.refresh_expires_at).getTime() - Date.now() < 30 * 86_400_000 : false;
  return (
    <section className="drawer-section" data-testid="linkedin-connect">
      <div className="drawer-section__title mb-2">LinkedIn Ads connection</div>
      {failed && <p style={muted}>Could not read the LinkedIn connection.</p>}
      {status && !status.app_configured && (
        <p style={muted}>Add the LinkedIn Ads app&apos;s Client ID and Client Secret in Settings &gt; Risk and ID checks &gt; Your services first. In the LinkedIn app&apos;s Auth tab, add this redirect URL: <code>{status.redirect_uri}</code></p>
      )}
      {status?.app_configured && !status.connected && (
        <>
          <p style={muted}>Sign in with LinkedIn once so Boreal can read lead-form leads, send audiences and report funded deals. Use an account that is an admin of the ad account and the company page.</p>
          <button type="button" className="ui-button ui-button--primary mt-2" disabled={busy} onClick={() => void connect()}>{busy ? "Opening LinkedIn..." : "Connect LinkedIn Ads"}</button>
        </>
      )}
      {status?.connected && (
        <>
          <p style={{ color: "var(--ui-text)" }}>
            Connected{status.connected_at ? ` ${dateOnly(status.connected_at)}` : ""}. Ad account: <strong>{status.account_id ?? "not set"}</strong>.
            {status.refresh_expires_at && <> Sign-in lasts until {dateOnly(status.refresh_expires_at)}.</>}
          </p>
          {/* BF_PORTAL_LINKEDIN_EVENTS_v1 - company pages: their event registrations and page lead forms sync too. */}
          <p style={muted}>Company pages: {status.organizations?.length ? status.organizations.map((o) => o.name ?? o.id).join(", ") : "none found (connect again with a page admin account)"}.</p>
          {!status.account_id && <p style={{ color: "#b45309" }}>Set the ad account number in Settings &gt; Risk and ID checks &gt; Your services (LinkedIn ad account number). LinkedIn did not share it with this app.</p>}
          {expiresSoon && <p style={{ color: "#b45309" }}>The LinkedIn sign-in runs out within 30 days. Connect again to renew it.</p>}
          {!status.conversions_configured && <p style={muted}>Funded-deal reporting starts once the conversion rule ID is set in Settings &gt; Risk and ID checks &gt; Your services.</p>}
          <div className="flex gap-2 mt-2">
            <button type="button" className="ui-button ui-button--secondary" disabled={busy} onClick={() => void connect()}>Connect again</button>
            <button type="button" className="ui-button ui-button--secondary" disabled={busy} onClick={() => void disconnect()}>Disconnect</button>
          </div>
        </>
      )}
      {msg && <p style={{ ...muted, marginTop: 6 }} role="status">{msg}</p>}
    </section>
  );
}

export function LinkedInLeadsPanel() {
  const { status } = useLinkedInStatus();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [forms, setForms] = useState<Form[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => {
    api.get("/api/linkedin-ads/leads", { params: { limit: 50 } }).then((r) => setLeads(unwrap<{ leads?: Lead[] }>(r)?.leads ?? [])).catch(() => setLeads([]));
    api.get("/api/linkedin-ads/forms").then((r) => setForms(unwrap<{ forms?: Form[] }>(r)?.forms ?? [])).catch(() => setForms([]));
  }, []);
  useEffect(() => { load(); }, [load]);
  const syncNow = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = unwrap<{ result?: { added?: number; contactsCreated?: number } }>(await api.post("/api/linkedin-ads/leads/sync", {}));
      setMsg(`${r?.result?.added ?? 0} new lead(s), ${r?.result?.contactsCreated ?? 0} new contact(s).`);
      load();
    } catch (e) { setMsg(serverMessage(e, "Sync failed.")); }
    finally { setBusy(false); }
  };
  const setSilo = async (formId: string, silo: string) => {
    try { await api.patch(`/api/linkedin-ads/forms/${encodeURIComponent(formId)}`, { silo }); setForms((fs) => fs.map((f) => (f.form_id === formId ? { ...f, silo } : f))); }
    catch (e) { setMsg(serverMessage(e, "Could not change the form's silo.")); }
  };
  const ready = !!status?.connected && !!status.account_id;
  return (
    <section className="drawer-section" data-testid="linkedin-leads">
      <div className="drawer-section__title mb-2">LinkedIn lead-form leads</div>
      <p style={muted}>Leads from LinkedIn ad forms, event registrations and company-page forms arrive every 15 minutes as CRM contacts tagged &quot;linkedin_lead&quot;, each with a follow-up task due today.{status?.lead_sync ? ` Last check: ${when(status.lead_sync.last_at)}. ${status.lead_sync.last_30_days} in the last 30 days.` : ""}</p>
      {status?.lead_sync.last_error && <p style={{ color: "#b91c1c" }}>Last check failed: {status.lead_sync.last_error}</p>}
      <button type="button" className="ui-button ui-button--secondary mt-2" disabled={busy || !ready} onClick={() => void syncNow()}>{busy ? "Checking..." : "Sync now"}</button>
      {!ready && <span style={{ ...muted, marginLeft: 8 }}>Connect LinkedIn Ads first.</span>}
      {msg && <p style={{ ...muted, marginTop: 6 }} role="status">{msg}</p>}

      {forms.length > 0 && (
        <div className="mt-3">
          <div className="text-sm font-semibold mb-1" style={{ color: "var(--ui-text)" }}>Where each form&apos;s leads go, and how they are followed up</div>
          {forms.map((f) => (
            <div key={f.form_id}>
            <div className="flex items-center gap-2 text-sm py-1" style={{ color: "var(--ui-text)" }}>
              <span className="flex-1">{f.name ?? `Form ${f.form_id}`} ({f.leads})</span>
              <select aria-label={`Silo for ${f.name ?? f.form_id}`} value={f.silo} onChange={(e) => void setSilo(f.form_id, e.target.value)} className="border rounded px-2 py-1 text-sm" style={{ color: "var(--ui-text)", background: "var(--ui-surface-strong)", borderColor: "var(--ui-border)" }}>
                <option value="BF">BF</option><option value="BI">BI</option><option value="SLF">SLF</option>
              </select>
            </div>
            <LinkedInFormFollowUp form={f} />
            </div>
          ))}
        </div>
      )}

      {leads.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm" style={{ color: "var(--ui-text)" }}>
            <thead><tr style={muted}><th className="text-left py-1 pr-3">Received</th><th className="text-left py-1 pr-3">Name</th><th className="text-left py-1 pr-3">Company</th><th className="text-left py-1 pr-3">Form</th><th className="text-left py-1 pr-3">Silo</th><th className="text-left py-1">CRM</th></tr></thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id} style={{ borderTop: "1px solid var(--ui-border)" }}>
                  <td className="py-1 pr-3 whitespace-nowrap">{dateOnly(l.submitted_at)}</td>
                  <td className="py-1 pr-3">{l.name ?? l.email ?? "-"}{l.job_title ? <span style={muted}> · {l.job_title}</span> : null}</td>
                  <td className="py-1 pr-3">{l.company ?? "-"}</td>
                  <td className="py-1 pr-3">{l.form_name ?? "-"}<span style={muted}> · {l.lead_type === "EVENT" ? "Event" : l.lead_type === "COMPANY" ? "Page form" : "Ad"}</span></td>
                  <td className="py-1 pr-3">{l.silo}</td>
                  <td className="py-1">{l.contact_id ? <a href={`/crm/contacts/${l.contact_id}`} className="underline">{l.contact_name ?? "Open"}</a> : <span style={muted}>{l.note ?? "pending"}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function LinkedInAudiencePushButtons({ filters }: { filters: () => Record<string, unknown> }) {
  const { status, reload } = useLinkedInStatus();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const push = async (type: "seed" | "exclusion") => {
    setBusy(type); setMsg(null);
    try {
      const r = unwrap<{ result?: { total?: number; added?: number; removed?: number; created?: boolean; name?: string } }>(await api.post("/api/linkedin-ads/audiences/push", { type, ...filters() }));
      const x = r?.result ?? {};
      setMsg(`${x.created ? "Created" : "Updated"} "${x.name ?? "audience"}" on LinkedIn: ${x.total ?? 0} people (${x.added ?? 0} added, ${x.removed ?? 0} removed).`);
      reload();
    } catch (e) { setMsg(serverMessage(e, "Sending to LinkedIn failed.")); }
    finally { setBusy(null); }
  };
  if (!status?.connected) return null;
  return (
    <div className="mt-3" data-testid="linkedin-audience-push">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="ui-button ui-button--primary" disabled={!!busy || !status.account_id} onClick={() => void push("seed")}>{busy === "seed" ? "Sending..." : "Send ideal clients to LinkedIn"}</button>
        <button type="button" className="ui-button ui-button--secondary" disabled={!!busy || !status.account_id} onClick={() => void push("exclusion")}>{busy === "exclusion" ? "Sending..." : "Send exclusion list to LinkedIn"}</button>
      </div>
      {status.audiences.map((a) => (
        <p key={a.kind} style={{ ...muted, marginTop: 4, fontSize: "0.85rem" }}>{a.name}: {a.last_count ?? 0} people, last sent {when(a.last_pushed_at)}{a.last_error ? ` (last send failed: ${a.last_error})` : ""}.</p>
      ))}
      {msg && <p style={{ ...muted, marginTop: 6 }} role="status">{msg}</p>}
    </div>
  );
}
