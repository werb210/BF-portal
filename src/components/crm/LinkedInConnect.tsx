// BF_PORTAL_LINKEDIN_CONNECT_QUEUE_v1 (Todd 2026-12-09) - invite CRM contacts to connect on LinkedIn.
// LinkedIn has no way for an app to send connection invites (and tools that click Connect for you get accounts
// restricted), so these open the person on LinkedIn and the staff member clicks Connect; the portal records it.
//   LinkedInConnectButton  on a contact: open their profile (or a LinkedIn search), then mark Invited / Connected / Skip
//   LinkedInInviteList     on Tasks: today's list (about 15 a day, never past LinkedIn's ~100 a week)
// Server: BF-Server /api/linkedin-connect/* (BF_SERVER_LINKEDIN_CONNECT_QUEUE_v1).
import { useCallback, useContext, useEffect, useRef, useState, type CSSProperties } from "react";
import { bookmarkletHref } from "@/pages/linkedin/bookmarklet"; // BF_PORTAL_LINKEDIN_CAPTURE_v1
import SiloContext from "@/context/SiloContext"; // BF_PORTAL_LINKEDIN_PGI_LIST_v1 - defensive silo read
import { api } from "@/api";

export type LinkedInStatusValue = "invited" | "connected" | "skipped" | null;
type QueueItem = { id: string; name: string; company_name: string | null; job_title: string | null; linkedin_url: string | null; open_url: string; reason: string; note?: string };
type Queue = { items: QueueItem[]; invitedToday: number; invitedThisWeek: number; weeklyLimit: number; daily: number; remaining: number; noEmail?: boolean };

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


/** LINKEDIN_SEARCH_SHORT_COMPANY_v1 - LinkedIn matches every search word, so a full legal name
 *  ("Kentucky Farmers Bank Corporation") finds nobody when the profile says "Kentucky Farmers Bank".
 *  The search uses the first two words of the company with legal endings dropped. */
export function searchCompanyWords(company: string | null): string | null {
  if (!company) return null;
  const words = company.replace(/[(),.]/g, " ").split(/\s+/).filter(Boolean);
  const drop = /^(inc|incorporated|corp|corporation|co|company|llc|llp|lp|ltd|limited|plc|na|n\.a|bancorp|bancshares|holdings?|group|the|of|and|&)$/i;
  while (words.length && drop.test(words[words.length - 1]!)) words.pop();
  while (words.length && /^the$/i.test(words[0]!)) words.shift();
  const out = words.slice(0, 2).join(" ");
  return out || null;
}

export function linkedInOpenUrl(c: { linkedin_url?: string | null; name?: string | null; company_name?: string | null; email?: string | null }): string {
  if (c.linkedin_url && /linkedin\.com\/in\//i.test(c.linkedin_url)) return c.linkedin_url;
  const q = [String(c.name ?? "").trim(), searchCompanyWords(searchableCompany(c.company_name, c.email))].filter(Boolean).join(" ");
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(q)}`;
}

// BF_PORTAL_LINKEDIN_MORE_v1 (1) - copying the note happens in the click itself (browsers only allow it then).
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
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
  const [note, setNote] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  useEffect(() => { setStatus(props.status ?? null); }, [props.status]);
  useEffect(() => {
    let live = true;
    Promise.resolve(api.get(`/api/linkedin-connect/contacts/${props.contactId}/note`)).then((r) => { const d = unwrap<{ note?: string }>(r); if (live && d?.note) setNote(d.note); }).catch(() => undefined);
    return () => { live = false; };
  }, [props.contactId]);
  const set = async (next: LinkedInStatusValue) => {
    setErr(null);
    try {
      await saveStatus(props.contactId, next); setStatus(next); setOpened(false); props.onChanged?.();
      setInfo(next === "connected" ? "A task to send your first message is on your Tasks, with the message written." : null);
    }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not save."); }
  };
  return (
    <span data-testid="linkedin-connect" style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      <a href={linkedInOpenUrl({ linkedin_url: props.linkedinUrl, name: props.name, company_name: props.companyName, email: props.email })}
        target="_blank" rel="noopener noreferrer" onClick={() => { setOpened(true); if (note) void copyText(note).then((ok) => setInfo(ok ? "Note copied. On LinkedIn click Connect, then Add a note, and paste." : null)); }}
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
      {info && <span role="status" style={{ color: "var(--ui-text-muted)", fontSize: 12 }}>{info}</span>}
    </span>
  );
}

// BF_PORTAL_LINKEDIN_PGI_LIST_v1 (Todd 2026-12-09) - in the Insurance silo the list is Boreal Risk Management's PGI
// contacts (BI-Server, lenders and banks first); "No email only" shows the people email cannot reach. In BI, marking
// someone Connected shows the first message to copy (BI contacts are not on BF's task list).
// BF_PORTAL_LINKEDIN_CAPTURE_v1 - the "Save to Boreal CRM" bookmark to drag to the bookmarks bar. React does not
// render javascript: links, so the href is set after mount.
export function SaveToCrmBookmark(): JSX.Element {
  const ref = useRef<HTMLAnchorElement | null>(null);
  useEffect(() => { ref.current?.setAttribute("href", bookmarkletHref(window.location.origin)); }, []);
  return (
    <div data-testid="save-to-crm-bookmark" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12, margin: "4px 0 8px" }}>
      <a ref={ref} draggable onClick={(e) => e.preventDefault()} style={{ padding: "4px 10px", borderRadius: 6, background: "#0a66c2", color: "#fff", fontWeight: 600, textDecoration: "none", cursor: "grab" }}>Save to Boreal CRM</a>
      <span style={{ color: "var(--ui-text-muted)" }}>Drag this button up to your bookmarks bar once. Then, on a LinkedIn profile you have open, click it to add or update that person and their company here.</span>
    </div>
  );
}

export function LinkedInInviteList({ silo, alwaysShow = false }: { silo?: "BI"; alwaysShow?: boolean } = {}) {
  const siloCtx = useContext(SiloContext);
  const isBi = silo === "BI" || String((siloCtx as any)?.silo ?? "").toUpperCase() === "BI";
  const base = isBi ? "/api/v1/bi/linkedin-connect" : "/api/linkedin-connect";
  const [noEmail, setNoEmail] = useState(false);
  const [firstMessage, setFirstMessage] = useState<{ name: string; message: string; open_url: string } | null>(null);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(true);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [rowNote, setRowNote] = useState<{ id: string; text: string } | null>(null);
  const [wording, setWording] = useState<{ note: string; message: string; open: boolean; saving: boolean; msg: string | null } | null>(null);
  const load = useCallback(() => {
    api.get(`${base}/queue${noEmail ? "?no_email=1" : ""}`).then((r) => { const q = unwrap<Queue>(r); if (q && Array.isArray(q.items)) { setQueue(q); setFailed(false); } else setFailed(true); }).catch(() => setFailed(true));
  }, [base, noEmail]);
  useEffect(() => { load(); }, [load]);
  if (failed || !queue) return alwaysShow ? <p style={{ color: "var(--ui-text-muted)" }}>{failed ? "The LinkedIn invite list could not be loaded." : "Loading..."}</p> : null;
  if (!queue.items.length && queue.remaining === 0 && !noEmail && !alwaysShow) return null;

  const openWording = async () => {
    try { const w = unwrap<{ note: string; message: string }>(await api.get(`${base}/wording`)); setWording({ note: w.note, message: w.message, open: true, saving: false, msg: null }); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not load the wording."); }
  };
  const saveWording = async () => {
    if (!wording) return;
    setWording({ ...wording, saving: true, msg: null });
    try { await api.put(`${base}/wording`, { note: wording.note, message: wording.message }); setWording({ ...wording, saving: false, msg: "Saved." }); load(); }
    catch (e) { setWording({ ...wording, saving: false, msg: e instanceof Error ? e.message : "Could not save." }); }
  };
  // BI_PORTAL_LINKEDIN_MARK_FEEDBACK_v1 (Todd 2026-12-13) - "Invite sent" did nothing: the pasted link was LinkedIn's search
  // page, the server refused it, and the error showed at the bottom of the list. Now a link that is not a profile
  // (linkedin.com/in/...) is left out, the status still saves, and the row says so.
  const mark = async (it: QueueItem, status: LinkedInStatusValue) => {
    setErr(null); setRowNote(null);
    try {
      const typed = urls[it.id]?.trim() || "";
      const isProfile = /linkedin\.com\/in\/[^/?#\s]+/i.test(typed);
      const url = isProfile ? typed : undefined;
      if (typed && !isProfile) setRowNote({ id: it.id, text: "Saved. That link was LinkedIn's search page, not their profile, so it was not kept. Open their profile and copy that link (linkedin.com/in/...) next time." });
      const r = await api.post(`${base}/contacts/${it.id}/status`, url ? { status, linkedin_url: url } : { status });
      const d = unwrap<{ message?: string | null; open_url?: string }>(r);
      if (status === "connected" && d?.message) setFirstMessage({ name: it.name, message: d.message, open_url: d.open_url ?? it.open_url });
      load();
    }
    catch (e) { setRowNote({ id: it.id, text: e instanceof Error && e.message ? `Not saved: ${e.message}` : "Not saved. Try again." }); }
  };
  const doneToday = queue.items.length === 0;

  return (
    <section data-testid="linkedin-invite-list" style={{ border: "1px solid var(--ui-border)", borderRadius: 8, padding: 12, marginBottom: 12, background: "var(--ui-surface, #fff)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <button type="button" onClick={() => setOpen((o) => !o)} style={{ background: "none", border: 0, padding: 0, cursor: "pointer", color: "var(--ui-text)", fontWeight: 600, fontSize: 15 }}>
          {open ? "▾" : "▸"} LinkedIn invites today
        </button>
        <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>
          {queue.invitedToday} sent today · {queue.invitedThisWeek} of {queue.weeklyLimit} this week (LinkedIn's limit) · {queue.remaining} {noEmail ? "contacts with no email" : "contacts"} not yet invited
        </span>
        <label style={{ fontSize: 12, display: "flex", gap: 4, alignItems: "center" }}>
          <input type="checkbox" checked={noEmail} onChange={(e) => setNoEmail(e.target.checked)} /> No email only
        </label>
      </div>
      {open && (
        <div style={{ marginTop: 8 }}>
          {isBi && <SaveToCrmBookmark />}
          {doneToday ? (
            <p style={{ fontSize: 13, color: "var(--ui-text-muted)", margin: 0 }}>
              {queue.invitedThisWeek >= queue.weeklyLimit ? "You've reached LinkedIn's weekly limit. The list starts again as last week's invites age out." : queue.remaining === 0 ? "No one left on this list." : "Done for today. More tomorrow."}
            </p>
          ) : (
            <>
              <p style={{ fontSize: 12, color: "var(--ui-text-muted)", margin: "0 0 8px" }}>
                Open each person (your note is copied for you), click Connect on LinkedIn, choose Add a note and paste, then mark it here. Paste their profile link if LinkedIn search found them, so it's saved on the contact. Marking someone "Already connected" adds a task with your first message written.
              </p>
              {queue.items.map((it) => (
                <div key={it.id} data-testid="linkedin-invite-row" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "6px 0", borderTop: "1px solid var(--ui-border)" }}>
                  <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{it.name}</div>
                    <div style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>{[it.job_title, it.company_name].filter(Boolean).join(" · ") || " "} <span style={{ marginLeft: 6, fontSize: 11, border: "1px solid var(--ui-border)", borderRadius: 10, padding: "0 6px" }}>{it.reason}</span></div>
                  </div>
                  <a href={it.open_url} target="_blank" rel="noopener noreferrer" style={{ ...primary, textDecoration: "none" }} onClick={() => { if (it.note) void copyText(it.note).then((ok) => setCopied(ok ? it.id : null)); }}>{it.linkedin_url ? "Open profile" : "Find on LinkedIn"}</a>
                  {/* LINKEDIN_COPY_NOTE_v1 - copying a name on LinkedIn replaces the note, so it can be copied again here. */}
                  {it.note && <button type="button" style={btn} title={it.note} onClick={() => { void copyText(it.note!).then((ok) => setCopied(ok ? it.id : null)); }}>Copy note</button>}
                  {copied === it.id && <span role="status" style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>Note copied: Connect, Add a note, paste.</span>}
                  {rowNote?.id === it.id && <span role="alert" style={{ fontSize: 12, color: "#b45309", flexBasis: "100%" }}>{rowNote.text}</span>}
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
          {firstMessage && (
            <div data-testid="linkedin-first-message" style={{ border: "1px solid var(--ui-border)", borderRadius: 8, padding: 8, marginTop: 8, fontSize: 13 }}>
              <div style={{ fontWeight: 600 }}>First message for {firstMessage.name}</div>
              <div style={{ whiteSpace: "pre-wrap", margin: "4px 0" }}>{firstMessage.message}</div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" style={primary} onClick={() => { void copyText(firstMessage.message); window.open(firstMessage.open_url, "_blank", "noopener"); }}>Copy message and open LinkedIn</button>
                <button type="button" style={btn} onClick={() => setFirstMessage(null)}>Done</button>
              </div>
            </div>
          )}
          {err && <div role="alert" style={{ color: "#b91c1c", fontSize: 12, marginTop: 6 }}>{err}</div>}
          {/* BF_PORTAL_LINKEDIN_MORE_v1 (1) - the note and first-message wording */}
          {!wording?.open ? <button type="button" style={{ ...btn, marginTop: 8 }} onClick={() => void openWording()}>Edit note and message</button> : (
            <div data-testid="linkedin-wording" style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ fontSize: 12 }}>Connection note ({wording.note.length}/200) - {"{first_name}"}, {"{company}"} and {"{my_name}"} are filled in
                <textarea rows={3} maxLength={200} value={wording.note} onChange={(e) => setWording({ ...wording, note: e.target.value })} style={{ width: "100%" }} />
              </label>
              <label style={{ fontSize: 12 }}>First message after they accept
                <textarea rows={5} value={wording.message} onChange={(e) => setWording({ ...wording, message: e.target.value })} style={{ width: "100%" }} />
              </label>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <button type="button" style={primary} disabled={wording.saving} onClick={() => void saveWording()}>{wording.saving ? "Saving..." : "Save"}</button>
                <button type="button" style={btn} onClick={() => setWording(null)}>Close</button>
                {wording.msg && <span role="status" style={{ fontSize: 12 }}>{wording.msg}</span>}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
