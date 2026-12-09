// BF_PORTAL_LINKEDIN_CONNECT_QUEUE_v1 (Todd 2026-12-09) - invite CRM contacts to connect on LinkedIn.
// LinkedIn has no way for an app to send connection invites (and tools that click Connect for you get accounts
// restricted), so these open the person on LinkedIn and the staff member clicks Connect; the portal records it.
//   LinkedInConnectButton  on a contact: open their profile (or a LinkedIn search), then mark Invited / Connected / Skip
//   LinkedInInviteList     on Tasks: today's list (about 15 a day, never past LinkedIn's ~100 a week)
// Server: BF-Server /api/linkedin-connect/* (BF_SERVER_LINKEDIN_CONNECT_QUEUE_v1).
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { api } from "@/api";

export type LinkedInStatusValue = "invited" | "connected" | "skipped" | null;
type QueueItem = { id: string; name: string; company_name: string | null; job_title: string | null; linkedin_url: string | null; open_url: string; reason: string };
type Queue = { items: QueueItem[]; invitedToday: number; invitedThisWeek: number; weeklyLimit: number; daily: number; remaining: number };

const unwrap = <T,>(r: unknown): T => ((r as { data?: unknown })?.data ?? r) as T;
const btn: CSSProperties = { border: "1px solid var(--ui-border)", borderRadius: 6, padding: "4px 10px", fontSize: 13, background: "var(--ui-surface, #fff)", color: "var(--ui-text)", cursor: "pointer" };
const primary: CSSProperties = { ...btn, background: "#0a66c2", borderColor: "#0a66c2", color: "#fff", fontWeight: 600 };
const STATUS_TEXT: Record<string, string> = { invited: "Invite sent", connected: "Connected", skipped: "Skipped" };

/** The profile link, or a LinkedIn people search for the name and company. */
// BF_PORTAL_LINKEDIN_SEARCH_NAME_v1 - a company name made from the email domain ("Drladvisory") finds nobody on
// LinkedIn, so it is left out of the search; real company names stay.
export function searchableCompany(company?: string | null, email?: string | null): string | null {
  const co = String(company ?? "").trim();
  if (!co) return null;
  const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const domain = String(email ?? "").split("@")[1]?.split(".")[0] ?? "";
  if (domain && squash(co) === squash(domain) && !/\s/.test(co)) return null;
  if (/^[a-z0-9-]+\.[a-z.]{2,}$/i.test(co)) return null;
  return co;
}

export function linkedInOpenUrl(c: { linkedin_url?: string | null; name?: string | null; company_name?: string | null; email?: string | null }): string {
  if (c.linkedin_url && /linkedin\.com\/in\//i.test(c.linkedin_url)) return c.linkedin_url;
  const q = [String(c.name ?? "").trim(), searchableCompany(c.company_name, c.email)].filter(Boolean).join(" ");
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(q)}`;
}

async function saveStatus(id: string, status: LinkedInStatusValue, linkedin_url?: string) {
  return api.post(`/api/linkedin-connect/contacts/${id}/status`, linkedin_url ? { status, linkedin_url } : { status });
}

export function LinkedInConnectButton(props: {
  contactId: string; name?: string | null; companyName?: string | null; linkedinUrl?: string | null; email?: string | null;
  status?: LinkedInStatusValue; buttonStyle?: CSSProperties; onChanged?: () => void;
}) {
  const [status, setStatus] = useState<LinkedInStatusValue>(props.status ?? null);
  const [opened, setOpened] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setStatus(props.status ?? null); }, [props.status]);
  const set = async (next: LinkedInStatusValue) => {
    setErr(null);
    try { await saveStatus(props.contactId, next); setStatus(next); setOpened(false); props.onChanged?.(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not save."); }
  };
  return (
    <span data-testid="linkedin-connect" style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      <a href={linkedInOpenUrl({ linkedin_url: props.linkedinUrl, name: props.name, company_name: props.companyName, email: props.email })}
        target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)}
        style={{ ...(props.buttonStyle ?? btn), textDecoration: "none", display: "inline-block" }}
        title={props.linkedinUrl ? "Opens their LinkedIn profile - click Connect there" : "Searches LinkedIn for them - pick the right person and click Connect"}>
        {status ? `LinkedIn: ${STATUS_TEXT[status]}` : "Connect on LinkedIn"}
      </a>
      {(opened || status === "invited") && (
        <>
          {status !== "invited" && <button type="button" style={btn} onClick={() => set("invited")}>I sent the invite</button>}
          {status !== "connected" && <button type="button" style={btn} onClick={() => set("connected")}>Connected</button>}
          {!status && <button type="button" style={btn} onClick={() => set("skipped")}>Skip</button>}
        </>
      )}
      {status && status !== "invited" && <button type="button" style={{ ...btn, fontSize: 12 }} onClick={() => set(null)}>Undo</button>}
      {err && <span role="alert" style={{ color: "#b91c1c", fontSize: 12 }}>{err}</span>}
    </span>
  );
}

export function LinkedInInviteList() {
  const [queue, setQueue] = useState<Queue | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(true);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    api.get("/api/linkedin-connect/queue").then((r) => { const q = unwrap<Queue>(r); if (q && Array.isArray(q.items)) { setQueue(q); setFailed(false); } else setFailed(true); }).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);
  if (failed || !queue) return null;
  if (!queue.items.length && queue.remaining === 0) return null;

  const mark = async (it: QueueItem, status: LinkedInStatusValue) => {
    setErr(null);
    try { await saveStatus(it.id, status, urls[it.id]?.trim() || undefined); load(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not save."); }
  };
  const doneToday = queue.items.length === 0;

  return (
    <section data-testid="linkedin-invite-list" style={{ border: "1px solid var(--ui-border)", borderRadius: 8, padding: 12, marginBottom: 12, background: "var(--ui-surface, #fff)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <button type="button" onClick={() => setOpen((o) => !o)} style={{ background: "none", border: 0, padding: 0, cursor: "pointer", color: "var(--ui-text)", fontWeight: 600, fontSize: 15 }}>
          {open ? "▾" : "▸"} LinkedIn invites today
        </button>
        <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>
          {queue.invitedToday} sent today · {queue.invitedThisWeek} of {queue.weeklyLimit} this week (LinkedIn's limit) · {queue.remaining} contacts not yet invited
        </span>
      </div>
      {open && (
        <div style={{ marginTop: 8 }}>
          {doneToday ? (
            <p style={{ fontSize: 13, color: "var(--ui-text-muted)", margin: 0 }}>
              {queue.invitedThisWeek >= queue.weeklyLimit ? "You've reached LinkedIn's weekly limit. The list starts again as last week's invites age out." : "Done for today. More tomorrow."}
            </p>
          ) : (
            <>
              <p style={{ fontSize: 12, color: "var(--ui-text-muted)", margin: "0 0 8px" }}>
                Open each person, click Connect on LinkedIn, then mark it here. Paste their profile link if LinkedIn search found them, so it's saved on the contact.
              </p>
              {queue.items.map((it) => (
                <div key={it.id} data-testid="linkedin-invite-row" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "6px 0", borderTop: "1px solid var(--ui-border)" }}>
                  <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{it.name}</div>
                    <div style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>{[it.job_title, it.company_name].filter(Boolean).join(" · ") || " "} <span style={{ marginLeft: 6, fontSize: 11, border: "1px solid var(--ui-border)", borderRadius: 10, padding: "0 6px" }}>{it.reason}</span></div>
                  </div>
                  <a href={it.open_url} target="_blank" rel="noopener noreferrer" style={{ ...primary, textDecoration: "none" }}>{it.linkedin_url ? "Open profile" : "Find on LinkedIn"}</a>
                  {!it.linkedin_url && (
                    <input aria-label={`LinkedIn profile link for ${it.name}`} placeholder="Profile link (optional)" value={urls[it.id] ?? ""}
                      onChange={(e) => setUrls((u) => ({ ...u, [it.id]: e.target.value }))}
                      style={{ ...btn, cursor: "text", width: 200 }} />
                  )}
                  <button type="button" style={btn} onClick={() => mark(it, "invited")}>Invite sent</button>
                  <button type="button" style={btn} onClick={() => mark(it, "connected")}>Already connected</button>
                  <button type="button" style={btn} onClick={() => mark(it, "skipped")}>Skip</button>
                </div>
              ))}
            </>
          )}
          {err && <div role="alert" style={{ color: "#b91c1c", fontSize: 12, marginTop: 6 }}>{err}</div>}
        </div>
      )}
    </section>
  );
}
