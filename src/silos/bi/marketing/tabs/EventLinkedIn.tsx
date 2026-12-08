// BF_PORTAL_BI_EVENTS_LINKEDIN_v1 (Todd 2026-12-08) - publish a BI marketing event on LinkedIn (Events Management API,
// through BF-Server /api/linkedin-ads/events). LinkedIn adds a registration form; everyone who registers is added to
// this event as a person (audience "Other" until you mark them lender, bank or broker).
import { useEffect, useState } from "react";
import { api } from "@/api";

type Org = { id: string; name: string | null };
export type LinkedInEventFields = { id: string; name: string; starts_on: string | null; ends_on: string | null; venue: string | null; city: string | null;
  region: string | null; country: string | null; website: string | null; goal: string | null; linkedin_event_id?: string | null; linkedin_event_url?: string | null };

const BTN = "px-3 py-1.5 rounded-md text-sm font-medium bg-white/10 text-white hover:bg-white/20 disabled:opacity-50";
const INPUT = "rounded-md bg-white/5 border border-white/10 px-2 py-1.5 text-sm text-white placeholder:text-white/40";
const local = (date: string | null, hour: number) => `${(date ?? new Date(Date.now() + 7 * 86_400_000).toISOString()).slice(0, 10)}T${String(hour).padStart(2, "0")}:00`;
const unwrap = (r: any) => r?.data ?? r;
const message = (e: unknown, fallback: string) => String((e as any)?.details?.message ?? (e as any)?.body?.message ?? (e as any)?.data?.message ?? fallback);

export default function EventLinkedIn({ event, onPublished }: { event: LinkedInEventFields; onPublished: (id: string, url: string) => Promise<unknown> }) {
  const [status, setStatus] = useState<{ connected: boolean; organizations: Org[] } | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [f, setF] = useState(() => ({
    organization_id: "", starts_at: local(event.starts_on, 9), ends_at: local(event.ends_on ?? event.starts_on, 17),
    format: event.city || event.venue ? "in_person" : "online", url: event.website ?? "", description: event.goal ?? "",
    line1: event.venue ?? "", city: event.city ?? "", region: event.region ?? "", country: event.country ?? "",
  }));
  const load = () => api<any>("/api/linkedin-ads/status").then((r) => {
    const s = unwrap(r);
    const orgs: Org[] = Array.isArray(s?.organizations) ? s.organizations : [];
    setStatus({ connected: !!s?.connected, organizations: orgs });
    setF((cur) => (cur.organization_id || !orgs[0] ? cur : { ...cur, organization_id: orgs[0].id }));
  }).catch(() => setStatus({ connected: false, organizations: [] }));
  useEffect(() => { void load(); }, []);

  if (event.linkedin_event_url) {
    return <p className="text-sm text-white/80" data-testid="bi-event-linkedin">On LinkedIn: <a className="underline" href={event.linkedin_event_url} target="_blank" rel="noreferrer">open the event</a>. People who register are added below.</p>;
  }
  const set = (k: keyof typeof f, v: string) => setF((cur) => ({ ...cur, [k]: v }));
  const refresh = async () => {
    try { await api<any>("/api/linkedin-ads/organizations/refresh", { method: "POST", body: JSON.stringify({}) }); await load(); }
    catch (e) { setMsg(message(e, "Could not read your company pages.")); }
  };
  const publish = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = unwrap(await api<any>("/api/linkedin-ads/events", { method: "POST", body: JSON.stringify({
        silo: "BI", bi_event_id: event.id, organization_id: f.organization_id, name: event.name, description: f.description,
        starts_at: new Date(f.starts_at).toISOString(), ends_at: new Date(f.ends_at).toISOString(), format: f.format, url: f.url,
        address: f.format === "in_person" ? { line1: f.line1, city: f.city, region: f.region, country: f.country } : null,
      }) }));
      await onPublished(String(r.event_id), String(r.url));
      setMsg(r.posted ? "Published on LinkedIn and posted on the page." : `Created on LinkedIn, but posting it on the page failed: ${r.post_error ?? "try posting it from LinkedIn"}.`);
      setOpen(false);
    } catch (e) { setMsg(message(e, "LinkedIn did not create the event.")); }
    finally { setBusy(false); }
  };

  return <section className="space-y-2" data-testid="bi-event-linkedin">
    {!open && <button type="button" className={BTN} disabled={!status?.connected} onClick={() => setOpen(true)}>Publish on LinkedIn</button>}
    {status && !status.connected && <p className="text-xs text-white/60">Connect LinkedIn Ads first (Financial &gt; Marketing &gt; Ads &gt; LinkedIn).</p>}
    {open && <div className="grid gap-2 sm:grid-cols-2 rounded-md border border-white/10 p-3">
      <label className="text-xs text-white/70">Company page
        {status?.organizations.length ? (
          <select className={`${INPUT} block w-full mt-1`} value={f.organization_id} onChange={(e) => set("organization_id", e.target.value)}>
            {status.organizations.map((o) => <option key={o.id} value={o.id}>{o.name ?? o.id}</option>)}
          </select>
        ) : <span className="block mt-1">No company pages found. <button type="button" className="underline" onClick={() => void refresh()}>Look again</button></span>}
      </label>
      <label className="text-xs text-white/70">Where
        <select className={`${INPUT} block w-full mt-1`} value={f.format} onChange={(e) => set("format", e.target.value)}>
          <option value="in_person">In person</option><option value="online">Online</option>
        </select>
      </label>
      <label className="text-xs text-white/70">Starts<input type="datetime-local" className={`${INPUT} block w-full mt-1`} value={f.starts_at} onChange={(e) => set("starts_at", e.target.value)} /></label>
      <label className="text-xs text-white/70">Ends<input type="datetime-local" className={`${INPUT} block w-full mt-1`} value={f.ends_at} onChange={(e) => set("ends_at", e.target.value)} /></label>
      {f.format === "in_person" ? <>
        <label className="text-xs text-white/70">Venue / street<input className={`${INPUT} block w-full mt-1`} value={f.line1} onChange={(e) => set("line1", e.target.value)} /></label>
        <label className="text-xs text-white/70">City<input className={`${INPUT} block w-full mt-1`} value={f.city} onChange={(e) => set("city", e.target.value)} /></label>
        <label className="text-xs text-white/70">State / province<input className={`${INPUT} block w-full mt-1`} value={f.region} onChange={(e) => set("region", e.target.value)} /></label>
        <label className="text-xs text-white/70">Country (US or CA)<input className={`${INPUT} block w-full mt-1`} value={f.country} onChange={(e) => set("country", e.target.value)} /></label>
      </> : null}
      <label className="text-xs text-white/70 sm:col-span-2">{f.format === "online" ? "Link people join from" : "Event website (optional)"}<input className={`${INPUT} block w-full mt-1`} value={f.url} onChange={(e) => set("url", e.target.value)} placeholder="https://" /></label>
      <label className="text-xs text-white/70 sm:col-span-2">Description<textarea className={`${INPUT} block w-full mt-1`} rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} /></label>
      <div className="flex gap-2 sm:col-span-2">
        <button type="button" className={BTN} disabled={busy || !f.organization_id} onClick={() => void publish()}>{busy ? "Publishing…" : "Publish"}</button>
        <button type="button" className={BTN} onClick={() => setOpen(false)}>Cancel</button>
      </div>
      <p className="text-xs text-white/60 sm:col-span-2">LinkedIn adds a registration form. Everyone who registers is added to this event.</p>
    </div>}
    {msg && <p role="status" className="text-sm text-white/80">{msg}</p>}
  </section>;
}
