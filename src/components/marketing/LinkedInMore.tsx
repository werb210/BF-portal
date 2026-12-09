// BF_PORTAL_LINKEDIN_MORE_v1 (Todd 2026-12-09) - more LinkedIn on Marketing > Ads > LinkedIn:
//   LinkedInPagesPanel     (2) followers, page totals and each recent post's numbers, per company page
//   LinkedInCommentsPanel  (3) comments on the pages' posts, replied to as the page
//   LinkedInFormFollowUp   (6) per lead form: who gets the leads in turn, an email at once, a text (only with the
//                              form's permission box), and an email flow to add them to
//   LinkedInEventsPanel    (7) LinkedIn events made from the portal: reminder emails on or off, the thank-you text
// Server: BF-Server /api/linkedin-ads/* (BF_SERVER_LINKEDIN_MORE_v1).
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { api } from "@/api";

const unwrap = <T,>(r: unknown): T => ((r as { data?: unknown })?.data ?? r) as T;
const muted: CSSProperties = { color: "var(--ui-text-muted)" };
const ctl: CSSProperties = { color: "var(--ui-text)", background: "var(--ui-surface-strong)", border: "1px solid var(--ui-border)", borderRadius: 6, padding: "4px 8px", fontSize: 13 };
const card: CSSProperties = { border: "1px solid var(--ui-border)", borderRadius: 10, padding: 14, background: "var(--ui-surface, #fff)", color: "var(--ui-text)" };
const n = (v: number | null | undefined) => (v === null || v === undefined ? "-" : v.toLocaleString());
const errText = (e: unknown, f: string) => (e instanceof Error && e.message && e.message !== "API_ERROR" ? e.message : f);

type PagePost = { urn: string; text: string; published_at: string | null; url: string; impressions: number | null; clicks: number | null; likes: number | null; comments: number | null; shares: number | null };
type Page = { id: string; name: string | null; followers: number | null; totals: { impressions: number; clicks: number; likes: number; comments: number; shares: number; engagement: number } | null; posts: PagePost[]; error?: string };

export function LinkedInPagesPanel() {
  const [pages, setPages] = useState<Page[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback((fresh = false) => {
    setErr(null);
    api.get(`/api/linkedin-ads/pages/stats${fresh ? "?fresh=1" : ""}`).then((r) => setPages(unwrap<Page[]>(r) ?? [])).catch((e) => setErr(errText(e, "Could not read the page numbers.")));
  }, []);
  useEffect(() => { load(); }, [load]);
  return (
    <section style={card} data-testid="linkedin-pages">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0, fontSize: 15 }}>LinkedIn company pages</h3>
        <button type="button" style={ctl} onClick={() => load(true)}>Refresh</button>
      </div>
      {err && <p role="alert" style={{ color: "#b91c1c" }}>{err}</p>}
      {pages && pages.length === 0 && <p style={muted}>No company pages yet. Connect LinkedIn above.</p>}
      {(pages ?? []).map((p) => (
        <div key={p.id} style={{ marginTop: 12 }}>
          <div style={{ fontWeight: 600 }}>{p.name ?? `Page ${p.id}`}</div>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13, marginTop: 4 }}>
            <span><b>{n(p.followers)}</b> followers</span>
            {p.totals && <><span><b>{n(p.totals.impressions)}</b> views</span><span><b>{n(p.totals.clicks)}</b> clicks</span><span><b>{n(p.totals.likes)}</b> likes</span><span><b>{n(p.totals.comments)}</b> comments</span><span><b>{n(p.totals.shares)}</b> shares</span><span><b>{(p.totals.engagement * 100).toFixed(1)}%</b> engagement</span></>}
          </div>
          {p.error && <p role="alert" style={{ color: "#b45309", fontSize: 13 }}>{p.error}</p>}
          {p.posts.length > 0 && (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, marginTop: 6 }}>
                <thead><tr style={{ ...muted, textAlign: "left" }}><th style={{ padding: 4 }}>Post</th><th style={{ padding: 4 }}>Views</th><th style={{ padding: 4 }}>Clicks</th><th style={{ padding: 4 }}>Likes</th><th style={{ padding: 4 }}>Comments</th><th style={{ padding: 4 }}>Shares</th></tr></thead>
                <tbody>
                  {p.posts.map((x) => (
                    <tr key={x.urn} style={{ borderTop: "1px solid var(--ui-border)" }}>
                      <td style={{ padding: 4, maxWidth: 360 }}><a href={x.url} target="_blank" rel="noreferrer">{(x.text || "(no text)").slice(0, 90)}{x.text.length > 90 ? "…" : ""}</a>{x.published_at && <div style={{ ...muted, fontSize: 11 }}>{new Date(x.published_at).toLocaleDateString()}</div>}</td>
                      <td style={{ padding: 4 }}>{n(x.impressions)}</td><td style={{ padding: 4 }}>{n(x.clicks)}</td><td style={{ padding: 4 }}>{n(x.likes)}</td><td style={{ padding: 4 }}>{n(x.comments)}</td><td style={{ padding: 4 }}>{n(x.shares)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}

type Comment = { urn: string; post_urn: string; post_text: string; post_url: string; organization_id: string; organization_name: string | null; text: string; at: string | null; from_page: boolean; author: string; replied: boolean; parent_urn: string | null };

export function LinkedInCommentsPanel() {
  const [list, setList] = useState<Comment[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [reply, setReply] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => {
    api.get("/api/linkedin-ads/pages/comments").then((r) => setList(unwrap<Comment[]>(r) ?? [])).catch((e) => setErr(errText(e, "Could not read the comments.")));
  }, []);
  useEffect(() => { load(); }, [load]);
  const send = async (c: Comment) => {
    setBusy(c.urn); setErr(null);
    try { await api.post("/api/linkedin-ads/pages/comments/reply", { organization_id: c.organization_id, post_urn: c.post_urn, comment_urn: c.urn, text: reply[c.urn] ?? "" }); setReply((r) => ({ ...r, [c.urn]: "" })); load(); }
    catch (e) { setErr(errText(e, "LinkedIn did not take the reply.")); }
    finally { setBusy(null); }
  };
  const theirs = (list ?? []).filter((c) => !c.from_page);
  return (
    <section style={card} data-testid="linkedin-comments">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h3 style={{ margin: 0, fontSize: 15 }}>Comments on your page posts {theirs.filter((c) => !c.replied).length ? `(${theirs.filter((c) => !c.replied).length} to answer)` : ""}</h3>
        <button type="button" style={ctl} onClick={load}>Refresh</button>
      </div>
      <p style={{ ...muted, fontSize: 12 }}>LinkedIn does not share commenters&apos; names with apps. Open the post to see who wrote it.</p>
      {err && <p role="alert" style={{ color: "#b91c1c" }}>{err}</p>}
      {list && theirs.length === 0 && <p style={muted}>No comments on the latest posts.</p>}
      {theirs.map((c) => (
        <div key={c.urn} style={{ borderTop: "1px solid var(--ui-border)", padding: "8px 0" }}>
          <div style={{ fontSize: 12, ...muted }}>{c.organization_name ?? "Page"} · <a href={c.post_url} target="_blank" rel="noreferrer">{c.post_text || "post"}</a>{c.at ? ` · ${new Date(c.at).toLocaleString()}` : ""}{c.replied ? " · answered" : ""}</div>
          <div style={{ whiteSpace: "pre-wrap", margin: "4px 0" }}>{c.text}</div>
          <div style={{ display: "flex", gap: 6 }}>
            <input aria-label="Reply as the page" value={reply[c.urn] ?? ""} onChange={(e) => setReply((r) => ({ ...r, [c.urn]: e.target.value }))} placeholder={`Reply as ${c.organization_name ?? "the page"}`} style={{ ...ctl, flex: 1 }} />
            <button type="button" style={ctl} disabled={busy === c.urn || !(reply[c.urn] ?? "").trim()} onClick={() => void send(c)}>{busy === c.urn ? "Sending..." : "Reply"}</button>
          </div>
        </div>
      ))}
    </section>
  );
}

export type FollowUpForm = { form_id: string; name: string | null; auto_email_on?: boolean; auto_email_subject?: string | null; auto_email_body?: string | null; sms_on?: boolean; sms_consent_on_form?: boolean; sms_body?: string | null; flow_id?: string | null; owner_user_ids?: string[] };
type Staff = { id: string; name: string };
type Flow = { id: string; name: string; status?: string };

export function LinkedInFormFollowUp({ form, onSaved }: { form: FollowUpForm; onSaved?: () => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<FollowUpForm>(form);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [flows, setFlows] = useState<Flow[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { setF(form); }, [form]);
  useEffect(() => {
    if (!open) return;
    api.get("/api/tasks/staff").then((r) => setStaff(unwrap<{ staff?: Staff[] }>(r)?.staff ?? [])).catch(() => setStaff([]));
    api.get("/api/crm/flows").then((r) => { const d = unwrap<{ flows?: Flow[] } | Flow[]>(r); setFlows((Array.isArray(d) ? d : d?.flows ?? []).filter((x) => x.status !== "archived")); }).catch(() => setFlows([]));
  }, [open]);
  const on = [f.auto_email_on && "email", f.sms_on && f.sms_consent_on_form && "text", f.flow_id && "flow", (f.owner_user_ids ?? []).length > 0 && "rotation"].filter(Boolean);
  const save = async () => {
    setMsg(null);
    try {
      await api.patch(`/api/linkedin-ads/forms/${encodeURIComponent(f.form_id)}`, {
        auto_email_on: !!f.auto_email_on, auto_email_subject: f.auto_email_subject ?? "", auto_email_body: f.auto_email_body ?? "",
        sms_on: !!f.sms_on, sms_consent_on_form: !!f.sms_consent_on_form, sms_body: f.sms_body ?? "",
        flow_id: f.flow_id || null, owner_user_ids: f.owner_user_ids ?? [],
      });
      setMsg("Saved."); onSaved?.();
    } catch (e) { setMsg(errText(e, "Could not save.")); }
  };
  return (
    <div data-testid={`followup-${f.form_id}`} style={{ fontSize: 13, margin: "2px 0 6px" }}>
      <button type="button" style={ctl} onClick={() => setOpen((o) => !o)}>Follow-up{on.length ? `: ${on.join(", ")}` : ": off"}</button>
      {open && (
        <div style={{ ...card, marginTop: 6, display: "flex", flexDirection: "column", gap: 8 }}>
          <label><input type="checkbox" checked={!!f.auto_email_on} onChange={(e) => setF({ ...f, auto_email_on: e.target.checked })} /> Email them right away</label>
          {f.auto_email_on && <>
            <input aria-label="Email subject" value={f.auto_email_subject ?? ""} onChange={(e) => setF({ ...f, auto_email_subject: e.target.value })} placeholder="Thanks for reaching out to {brand}" style={ctl} />
            <textarea aria-label="Email" rows={4} value={f.auto_email_body ?? ""} onChange={(e) => setF({ ...f, auto_email_body: e.target.value })} placeholder={"Hi {first_name},\n\nThanks for your interest through LinkedIn. Someone from our team will be in touch shortly..."} style={ctl} />
          </>}
          <label><input type="checkbox" checked={!!f.sms_on} onChange={(e) => setF({ ...f, sms_on: e.target.checked })} /> Text them right away</label>
          {f.sms_on && <>
            <label style={{ color: f.sms_consent_on_form ? "var(--ui-text)" : "#b45309" }}><input type="checkbox" checked={!!f.sms_consent_on_form} onChange={(e) => setF({ ...f, sms_consent_on_form: e.target.checked })} /> This LinkedIn form has a checkbox asking permission to text. Only people who tick it get a text.</label>
            <textarea aria-label="Text message" rows={2} value={f.sms_body ?? ""} onChange={(e) => setF({ ...f, sms_body: e.target.value })} placeholder="Hi {first_name}, thanks for reaching out to {brand} on LinkedIn... Reply STOP to opt out." style={ctl} />
          </>}
          <label>Add them to an email flow
            <select value={f.flow_id ?? ""} onChange={(e) => setF({ ...f, flow_id: e.target.value || null })} style={{ ...ctl, marginLeft: 6 }}>
              <option value="">No flow</option>
              {flows.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          <div>Give new leads in turn to:
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 4 }}>
              {staff.map((s) => (
                <label key={s.id}><input type="checkbox" checked={(f.owner_user_ids ?? []).includes(s.id)} onChange={(e) => setF({ ...f, owner_user_ids: e.target.checked ? [...(f.owner_user_ids ?? []), s.id] : (f.owner_user_ids ?? []).filter((x) => x !== s.id) })} /> {s.name}</label>
              ))}
            </div>
            <div style={{ ...muted, fontSize: 12 }}>None ticked: the usual lead rotation.</div>
          </div>
          <div style={{ ...muted, fontSize: 12 }}>{"{first_name}"}, {"{company}"} and {"{brand}"} are filled in.</div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button type="button" style={{ ...ctl, fontWeight: 600 }} onClick={() => void save()}>Save</button>
            {msg && <span role="status">{msg}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

type Ev = { event_id: string; silo: string; name: string; url: string | null; starts_at: string | null; registrations: number; reminders_on?: boolean; followup_text?: string | null; emails_sent?: Record<string, number> };

export function LinkedInEventsPanel() {
  const [events, setEvents] = useState<Ev[] | null>(null);
  const [text, setText] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => {
    api.get("/api/linkedin-ads/events").then((r) => { const evs = (r as { events?: Ev[] })?.events ?? unwrap<{ events?: Ev[] }>(r)?.events ?? []; setEvents(evs); setText(Object.fromEntries(evs.map((e) => [e.event_id, e.followup_text ?? ""]))); }).catch(() => setEvents([]));
  }, []);
  useEffect(() => { load(); }, [load]);
  const patch = async (id: string, body: Record<string, unknown>) => {
    setMsg(null);
    try { await api.patch(`/api/linkedin-ads/events/${id}`, body); setMsg("Saved."); load(); }
    catch (e) { setMsg(errText(e, "Could not save.")); }
  };
  if (!events || events.length === 0) return null;
  return (
    <section style={card} data-testid="linkedin-events">
      <h3 style={{ margin: 0, fontSize: 15 }}>LinkedIn events: reminders</h3>
      <p style={{ ...muted, fontSize: 12 }}>Everyone who registers gets an email the day before, another about an hour before, and a thank-you afterwards.</p>
      {msg && <p role="status" style={{ fontSize: 13 }}>{msg}</p>}
      {events.map((e) => (
        <div key={e.event_id} style={{ borderTop: "1px solid var(--ui-border)", padding: "8px 0", fontSize: 13 }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <a href={e.url ?? "#"} target="_blank" rel="noreferrer" style={{ fontWeight: 600 }}>{e.name}</a>
            <span style={muted}>{e.starts_at ? new Date(e.starts_at).toLocaleString() : ""} · {e.registrations} registered · {e.silo}</span>
            <label><input type="checkbox" checked={e.reminders_on !== false} onChange={(ev) => void patch(e.event_id, { reminders_on: ev.target.checked })} /> Reminder emails</label>
            {e.emails_sent && Object.keys(e.emails_sent).length > 0 && <span style={muted}>Sent: {Object.entries(e.emails_sent).map(([k, v]) => `${v} ${k === "day" ? "day-before" : k === "hour" ? "hour-before" : "thank-you"}`).join(", ")}</span>}
          </div>
          <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
            <textarea aria-label={`Thank-you email for ${e.name}`} rows={2} value={text[e.event_id] ?? ""} onChange={(ev) => setText((t) => ({ ...t, [e.event_id]: ev.target.value }))} placeholder="Thank-you email text (optional), e.g. the slides link or your booking link" style={{ ...ctl, flex: 1 }} />
            <button type="button" style={ctl} onClick={() => void patch(e.event_id, { followup_text: text[e.event_id] ?? "" })}>Save</button>
          </div>
        </div>
      ))}
    </section>
  );
}

// BF_PORTAL_LINKEDIN_PGI_LIST_v1 - "PGI banks and lenders": every lender and bank organization in the CRMs sent to a
// LinkedIn company audience (by company name and website, no one's email), ready for ads aimed at people at those
// companies by job title. Free to build; LinkedIn charges only when an ad runs.
type CompanyAudience = { segment_id: string; name: string; last_pushed_at: string | null; last_count: number | null; last_error: string | null } | null;
export function LinkedInCompanyAudiencePanel() {
  const [info, setInfo] = useState<CompanyAudience>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => { api.get("/api/linkedin-ads/audiences/companies").then((r) => setInfo(unwrap<CompanyAudience>(r) ?? null)).catch(() => setInfo(null)); }, []);
  useEffect(() => { load(); }, [load]);
  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.post("/api/linkedin-ads/audiences/companies", {});
      const x = (r as { result?: { total: number; with_domain: number; added: number; removed: number } })?.result;
      setMsg(x ? `Sent ${x.total} banks and lenders (${x.with_domain} with a website): ${x.added} added, ${x.removed} removed. LinkedIn needs at least 300 matched companies before ads can use it.` : "Sent.");
      load();
    } catch (e) { setMsg(errText(e, "LinkedIn did not take the list.")); }
    finally { setBusy(false); }
  };
  return (
    <section style={card} data-testid="linkedin-company-audience">
      <h3 style={{ margin: 0, fontSize: 15 }}>PGI banks and lenders audience</h3>
      <p style={{ ...muted, fontSize: 13 }}>Sends every lender and bank in your CRMs to LinkedIn as a company list (names and websites only, no one&apos;s email). Ads can then reach people at those companies by job title, such as commercial lending or credit. Free to send; LinkedIn charges only when an ad runs.</p>
      {info && <p style={{ fontSize: 13 }}>Last sent {info.last_pushed_at ? new Date(info.last_pushed_at).toLocaleString() : "never"}{info.last_count !== null ? `: ${info.last_count} companies` : ""}.{info.last_error ? ` Last error: ${info.last_error}` : ""}</p>}
      <button type="button" style={{ ...ctl, fontWeight: 600 }} disabled={busy} onClick={() => void send()}>{busy ? "Sending..." : info ? "Send the list again" : "Send to LinkedIn"}</button>
      {msg && <p role="status" style={{ fontSize: 13 }}>{msg}</p>}
    </section>
  );
}
