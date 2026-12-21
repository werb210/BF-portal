// BF_PORTAL_UNIPILE_v1 (Todd 2026-12-20) - LinkedIn through Unipile: link my account, paste a Sales Navigator search,
// the video library for video-message steps, and the webhook set-up. Server: BI-Server /api/v1/bi/unipile/...
import { useCallback, useContext, useEffect, useState, type CSSProperties } from "react";
import { AuthContext } from "@/auth/AuthContext";
import { api, rawApiFetch } from "@/api";

const BASE = "/api/v1/bi/unipile";
const unwrap = <T,>(r: unknown): T => ((r as { data?: unknown })?.data ?? r) as T;
const box: CSSProperties = { border: "1px solid var(--ui-border)", borderRadius: 8, padding: 12, marginBottom: 12, background: "var(--ui-surface, #fff)" };
const btn: CSSProperties = { border: "1px solid var(--ui-border)", borderRadius: 6, padding: "4px 10px", fontSize: 13, background: "var(--ui-surface, #fff)", color: "var(--ui-text)", cursor: "pointer" };
const primary: CSSProperties = { ...btn, background: "#0a66c2", borderColor: "#0a66c2", color: "#fff", fontWeight: 600 };
const input: CSSProperties = { ...btn, cursor: "text", width: "100%", boxSizing: "border-box" };
const muted: CSSProperties = { fontSize: 12, color: "var(--ui-text-muted)" };
const errMsg = (e: unknown, f: string) => { const d = e as { data?: { message?: string }; message?: string }; return d?.data?.message || d?.message || f; };

type Status = { configured: boolean; webhook_secret_set: boolean; webhook_url: string; accounts: Array<{ user_id: string; user_name: string | null; account_id: string; enabled: boolean; checked: boolean; disconnected_at?: string | null }> };
type Intake = { id: string; url: string; status: string; found: number; matched: number; created: number; to_email: number; to_linkedin: number; error: string | null; created_at: string; sequence: string | null;
  email_tracked?: number; next_offset?: number; max_people?: number; email_before?: number; email_since?: number; email_waiting?: number; email_none?: number };

// BF_PORTAL_INTAKE_EMAIL_STATUS_v1 - "30 to email" told nobody where those 30 went; say it plainly.
export function emailPart(i: Intake): string {
  if (!i.to_email) return "none had an email";
  if (!i.email_tracked) return `${i.to_email} already had an email (left to the email flows)`;
  const bits = [
    i.email_before ? `${i.email_before} emailed before` : "",
    i.email_since ? `${i.email_since} emailed since` : "",
    i.email_waiting ? `${i.email_waiting} waiting for their first email` : "",
    i.email_none ? `${i.email_none} in no email flow (unsubscribed, a shared inbox, or not tagged lender/broker)` : "",
  ].filter(Boolean);
  return `${i.to_email} already had an email: ${bits.join(", ")}`;
}
export type Video = { id: string; name: string; content_type: string; size_bytes: number; owner_name: string | null; is_default: boolean };

export function useVideos(): [Video[], () => void] {
  const [v, setV] = useState<Video[]>([]);
  const load = useCallback(() => { api.get(`${BASE}/videos`).then((r) => { const x = unwrap<Video[]>(r); setV(Array.isArray(x) ? x : []); }).catch(() => setV([])); }, []);
  useEffect(() => { load(); }, [load]);
  return [v, load];
}

const toBase64 = (f: File) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(r.error); r.readAsDataURL(f); });
const MAX = 20 * 1024 * 1024;

/** Upload a video (MP4, MOV, WebM up to 20 MB). Used here and from a video step in the builder. */
export function VideoUpload({ onUploaded }: { onUploaded: (v: Video) => void }) {
  const [name, setName] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asDefault, setAsDefault] = useState(false);
  const go = async (f: File) => {
    if (!["video/mp4", "video/quicktime", "video/webm"].includes(f.type)) { setNote("Choose an MP4, MOV or WebM video."); return; }
    if (f.size > MAX) { setNote("LinkedIn videos must be 20 MB or smaller."); return; }
    setBusy(true); setNote("Uploading...");
    try {
      const v = unwrap<Video>(await api.post(`${BASE}/videos`, { name: name.trim() || f.name.replace(/\.[^.]+$/, ""), content_type: f.type, data: await toBase64(f), is_default: asDefault }));
      setNote("Uploaded."); setName(""); onUploaded(v);
    } catch (e) { setNote(errMsg(e, "The upload failed.")); } finally { setBusy(false); }
  };
  return (
    <div style={{ display: "grid", gap: 6 }} data-testid="li-video-upload">
      <input aria-label="Video name" placeholder="Name, e.g. Todd intro" style={input} value={name} onChange={(e) => setName(e.target.value)} />
      <label style={{ ...muted, display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={asDefault} onChange={(e) => setAsDefault(e.target.checked)} /> My default video</label>
      <input aria-label="Video file" type="file" accept="video/mp4,video/quicktime,video/webm" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void go(f); e.target.value = ""; }} />
      {note && <span role="status" style={muted}>{note}</span>}
    </div>
  );
}

export function VideoPreview({ id }: { id: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    rawApiFetch(`${BASE}/videos/${id}/file`, { method: "GET" }).then((r: Response) => (r.ok ? r.blob() : null)).then((b) => { if (b) { url = URL.createObjectURL(b); setSrc(url); } }).catch(() => setSrc(null));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [id]);
  return src ? <video src={src} controls style={{ width: "100%", maxHeight: 180, borderRadius: 6 }} /> : <span style={muted}>Preview loading...</span>;
}

export function LinkedInAutopilot({ sequences }: { sequences: Array<{ id: string; name: string; connected_only?: boolean }> }) {
  const auth = useContext(AuthContext);
  const u = auth?.user as { name?: string; first_name?: string; last_name?: string; role?: string } | null | undefined;
  // BF_PORTAL_UNIPILE_LINK_FOR_STAFF_v1 (Todd 2026-12-20) - an admin can link a LinkedIn account for another staff member.
  const isAdmin = String(u?.role ?? "").toLowerCase() === "admin";
  const [staff, setStaff] = useState<Array<{ id: string; name: string }>>([]);
  const [forUser, setForUser] = useState("");
  useEffect(() => { if (!isAdmin) return; api.get<{ users?: Array<{ id: string; name: string }> }>("/api/team/users").then((r) => setStaff(Array.isArray(r?.users) ? r.users : [])).catch(() => setStaff([])); }, [isAdmin]);
  const myName = u?.name || [u?.first_name, u?.last_name].filter(Boolean).join(" ") || "";
  const [st, setSt] = useState<Status | null>(null);
  const [acc, setAcc] = useState("");
  const [url, setUrl] = useState("");
  const [seq, setSeq] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [intakes, setIntakes] = useState<Intake[]>([]);
  const [videos, loadVideos] = useVideos();
  const load = useCallback(() => {
    api.get(`${BASE}/status`).then((r) => { const v = unwrap<Status>(r); setSt(v && Array.isArray((v as Status).accounts) ? v : null); }).catch(() => setSt(null));
    api.get(`${BASE}/intakes`).then((r) => { const v = unwrap<Intake[]>(r); setIntakes(Array.isArray(v) ? v : []); }).catch(() => setIntakes([]));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (!intakes.some((i) => i.status === "running")) return; const t = setTimeout(load, 5000); return () => clearTimeout(t); }, [intakes, load]);

  const link = async () => { const other = staff.find((p) => p.id === forUser); try { await api.put(`${BASE}/my-account`, other ? { account_id: acc.trim(), for_user_id: other.id, user_name: other.name } : { account_id: acc.trim(), user_name: myName || undefined }); setMsg(other ? `${other.name}'s LinkedIn account is linked.` : "Your LinkedIn account is linked."); setForUser(""); setAcc(""); load(); } catch (e) { setMsg(errMsg(e, "Could not link it.")); } };
  const [teamSeq, setTeamSeq] = useState("");
  const [teamUser, setTeamUser] = useState("");
  const addToTeam = async () => { const p = staff.find((x) => x.id === teamUser); if (!p || !teamSeq) return; try { await api.post(`/api/v1/bi/linkedin-connect/sequences/${teamSeq}/team`, { join: true, for_user_id: p.id, for_user_name: p.name }); setMsg(`${p.name} now sends for that sequence. People not yet contacted are shared between the team.`); setTeamSeq(""); setTeamUser(""); } catch (e) { setMsg(errMsg(e, "Could not add them.")); } };
  const intake = async () => {
    try { await api.post(`${BASE}/intake`, { url: url.trim(), sequence_id: seq }); setMsg("Bringing them in. People with an email go to the email flow; everyone else to the LinkedIn sequence."); setUrl(""); load(); }
    catch (e) { setMsg(errMsg(e, "Could not start that.")); }
  };
  const registerWebhook = async () => {
    try { const r = unwrap<{ secret: string }>(await api.post(`${BASE}/webhook/register`, {})); setSecret(r.secret); }
    catch (e) { setMsg(errMsg(e, "Unipile refused.")); }
  };
  const delVideo = async (id: string) => { try { await api.delete(`${BASE}/videos/${id}`); loadVideos(); } catch (e) { setMsg(errMsg(e, "Could not delete it.")); } };

  return (
    <div style={box} data-testid="li-autopilot">
      <strong style={{ fontSize: 15 }}>Automatic LinkedIn (Unipile)</strong>
      {st && !st.configured && <p role="alert" style={{ ...muted, color: "#b45309" }}>Not switched on yet: add UNIPILE_API_KEY to BI-Server's settings in Azure.</p>}
      {st && st.configured && !st.webhook_secret_set && (
        <p style={{ ...muted, color: "#b45309" }}>Opens, replies and acceptances need the webhook.{" "}
          <button type="button" style={btn} onClick={() => void registerWebhook()}>Set up the webhook</button></p>
      )}
      {secret && <p role="status" style={{ ...muted, background: "#fef3c7", padding: 8, borderRadius: 6 }}>Add this to BI-Server in Azure (production and staging) as <b>UNIPILE_WEBHOOK_SECRET</b>, then close this. It is shown once:<br /><code style={{ userSelect: "all" }}>{secret}</code></p>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12, marginTop: 8 }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 13 }}>Linked accounts</div>
          {(st?.accounts ?? []).length ? (st!.accounts.map((a) => <div key={a.user_id} style={muted}>{a.user_name ?? a.user_id}: {a.account_id}{a.disconnected_at
              ? <strong style={{ color: "var(--ui-danger, #dc2626)" }}> · Disconnected since {new Date(a.disconnected_at).toLocaleString()}. Reconnect it in Unipile &gt; Accounts; steps resume by themselves.</strong>
              : a.checked ? " ✓" : " (not checked yet)"}</div>)) : <div style={muted}>None yet.</div>}
          <p style={{ ...muted, margin: "6px 0 4px" }}>In Unipile, open Accounts, copy your LinkedIn account's id (acc_...), and paste it here.</p>
          {isAdmin && staff.length > 0 && (
            <select aria-label="Link for" data-testid="unipile-link-for" style={{ ...input, marginBottom: 6 }} value={forUser} onChange={(e) => setForUser(e.target.value)}>
              <option value="">For me</option>
              {staff.filter((p) => p.name !== myName).map((p) => <option key={p.id} value={p.id}>For {p.name}</option>)}
            </select>
          )}
          <div style={{ display: "flex", gap: 6 }}>
            <input aria-label="My Unipile account id" placeholder="acc_..." style={input} value={acc} onChange={(e) => setAcc(e.target.value)} />
            <button type="button" style={primary} disabled={!acc.trim()} onClick={() => void link()}>Link</button>
          </div>
          {isAdmin && staff.length > 0 && (
            <div data-testid="unipile-team-add" style={{ marginTop: 10 }}>
              {/* BF_PORTAL_LI_TEAM_FOR_STAFF_v1 - an admin adds someone else as a sender on a sequence */}
              <div style={{ fontWeight: 600, fontSize: 13 }}>Add a sender to a sequence</div>
              <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                <select aria-label="Sender" style={{ ...input, width: "auto", flex: 1 }} value={teamUser} onChange={(e) => setTeamUser(e.target.value)}>
                  <option value="">Who</option>
                  {staff.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <select aria-label="Sequence" style={{ ...input, width: "auto", flex: 1 }} value={teamSeq} onChange={(e) => setTeamSeq(e.target.value)}>
                  <option value="">Sequence</option>
                  {sequences.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}
                </select>
                <button type="button" style={primary} disabled={!teamUser || !teamSeq} onClick={() => void addToTeam()}>Add</button>
              </div>
            </div>
          )}
        </div>
        <div>
          <div style={{ fontWeight: 600, fontSize: 13 }}>Bring in a Sales Navigator search</div>
          <p style={{ ...muted, margin: "2px 0 4px" }}>Paste a Sales Navigator people search link. Each person is matched to the CRM or added. With an email: the PGI email flow. Without: the LinkedIn sequence you choose.</p>
          <input aria-label="Sales Navigator search link" placeholder="https://www.linkedin.com/sales/search/people?..." style={{ ...input, marginBottom: 6 }} value={url} onChange={(e) => setUrl(e.target.value)} />
          <div style={{ display: "flex", gap: 6 }}>
            <select aria-label="LinkedIn sequence for people with no email" style={input} value={seq} onChange={(e) => setSeq(e.target.value)}>
              <option value="">LinkedIn sequence for people with no email...</option>
              {sequences.filter((s) => !s.connected_only).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button type="button" style={primary} disabled={!url.trim() || !seq} onClick={() => void intake()}>Bring them in</button>
          </div>
          {intakes.slice(0, 5).map((i) => (
            <div key={i.id} style={{ ...muted, marginTop: 4 }} data-testid="li-intake-row">
              {new Date(i.created_at).toLocaleString()} · {i.status === "running" ? "Working..." : i.status === "queued" ? "Starting within 5 minutes" : i.status === "waiting" ? `Today's LinkedIn allowance used; carries on tomorrow (${i.next_offset ?? 0} of up to ${i.max_people ?? 2500} so far)` : i.status === "failed" ? `Stopped: ${i.error ?? ""}` : "Done"} · {i.found} found, {i.matched} already in the CRM, {i.created} added · {emailPart(i)} · {i.to_linkedin} to LinkedIn{i.sequence ? ` (${i.sequence})` : ""}
            </div>
          ))}
        </div>
        <div>
          <div style={{ fontWeight: 600, fontSize: 13 }}>Videos for video messages</div>
          {videos.map((v) => (
            <div key={v.id} style={{ display: "flex", gap: 6, alignItems: "center", ...muted }}>
              <span style={{ flex: 1 }}>{v.name}{v.is_default ? " (default)" : ""} · {v.owner_name ?? ""} · {(v.size_bytes / 1024 / 1024).toFixed(1)} MB</span>
              <button type="button" style={btn} onClick={() => void delVideo(v.id)}>Delete</button>
            </div>
          ))}
          <VideoUpload onUploaded={() => loadVideos()} />
        </div>
      </div>
      {msg && <p role="status" style={{ ...muted, margin: "8px 0 0" }}>{msg}</p>}
    </div>
  );
}
