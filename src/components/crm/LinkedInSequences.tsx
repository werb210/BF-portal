// BF_PORTAL_LINKEDIN_SEQUENCES_v1 (Todd 2026-12-13) - LinkedFusion-style sequences for the PGI LinkedIn work: an
// invitation then message steps, 30-40 a day, Monday to Friday 9 am to 4 pm, statistics, and a fast session screen that
// shows one person at a time, opens their profile, copies the wording and moves on when the step is marked.
// The person clicks Connect / Send on LinkedIn; the portal never acts on LinkedIn by itself.
// Server: BI-Server /api/v1/bi/linkedin-connect/sequences, /session, /pending-accepts (BI_SERVER_LINKEDIN_SEQUENCES_v1).
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { api } from "@/api";

const BASE = "/api/v1/bi/linkedin-connect";
const unwrap = <T,>(r: unknown): T => ((r as { data?: unknown })?.data ?? r) as T;
const box: CSSProperties = { border: "1px solid var(--ui-border)", borderRadius: 8, padding: 12, marginBottom: 12, background: "var(--ui-surface, #fff)" };
const btn: CSSProperties = { border: "1px solid var(--ui-border)", borderRadius: 6, padding: "4px 10px", fontSize: 13, background: "var(--ui-surface, #fff)", color: "var(--ui-text)", cursor: "pointer" };
const primary: CSSProperties = { ...btn, background: "#0a66c2", borderColor: "#0a66c2", color: "#fff", fontWeight: 600 };
const input: CSSProperties = { ...btn, cursor: "text", width: "100%", boxSizing: "border-box" };
const muted: CSSProperties = { fontSize: 12, color: "var(--ui-text-muted)" };
const errMsg = (e: unknown, f: string) => { const d = e as { data?: { message?: string }; message?: string }; return d?.data?.message || d?.message || f; };
async function copyText(t: string) { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } }

type Step = { kind: "invite" | "message"; after_days: number; text: string };
type Sequence = { id: string; name: string; status: string; daily_limit: number; steps: Step[]; enrolled: number; active: number; replied: number; finished: number; accepted: number; invites_sent: number; messages_sent: number; today: number; acceptance_rate: number };
type Item = { enrollment_id: string; contact_id: string; sequence: string; step: number; steps: number; kind: "invite" | "message"; name: string; company_name: string | null; job_title: string | null; linkedin_url: string | null; open_url: string; text: string };
type Session = { open: boolean; hours: string; done_today: number; daily_limit: number; invites_this_week: number; weekly_invite_limit: number; sequences: number; items: Item[] };
type Pending = { enrollment_id: string; name: string; company: string | null; linkedin_url: string | null; invited_at: string | null; sequence: string };

export const DEFAULT_STEPS: Step[] = [
  { kind: "invite", after_days: 0, text: "Hi {first_name}, I work with lenders on Personal Guarantee Insurance for their business borrowers. Happy to connect. {my_name}, Boreal Risk Management" },
  { kind: "message", after_days: 1, text: "Thanks for connecting, {first_name}. Personal Guarantee Insurance lets a business owner cap what they could lose if a guarantee is called, which can help a guaranteed loan close. Would a short call be useful for {company}?" },
  { kind: "message", after_days: 5, text: "Hi {first_name}, following up in case this is useful for {company}'s borrowers. Happy to send PGicover's one-page summary." },
];

function Editor({ seq, onDone }: { seq: Sequence | null; onDone: (saved: boolean) => void }) {
  const [name, setName] = useState(seq?.name ?? "PGI lenders and banks");
  const [daily, setDaily] = useState(seq?.daily_limit ?? 35);
  const [steps, setSteps] = useState<Step[]>(seq?.steps?.length ? seq.steps : DEFAULT_STEPS);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (i: number, p: Partial<Step>) => setSteps((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)));
  async function save() {
    setSaving(true); setErr(null);
    try {
      const body = { name, daily_limit: daily, steps };
      if (seq) await api.patch(`${BASE}/sequences/${seq.id}`, body); else await api.post(`${BASE}/sequences`, body);
      onDone(true);
    } catch (e) { setErr(errMsg(e, "Could not save the sequence.")); } finally { setSaving(false); }
  }
  return (
    <div style={{ ...box, background: "var(--ui-surface-2, #f8fafc)" }} data-testid="li-seq-editor">
      <label style={muted}>Name<input aria-label="Sequence name" style={input} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label style={{ ...muted, display: "block", marginTop: 8 }}>People a day (up to 40)
        <input aria-label="People a day" type="number" min={1} max={40} style={{ ...input, width: 90, marginLeft: 8 }} value={daily} onChange={(e) => setDaily(Math.max(1, Math.min(40, Number(e.target.value) || 35)))} />
      </label>
      <p style={{ ...muted, margin: "8px 0" }}>Use {"{first_name}"}, {"{company}"} and {"{my_name}"}. Messages go only after the invitation is accepted, the number of days after the step before.</p>
      {steps.map((s, i) => (
        <div key={i} style={{ borderTop: "1px solid var(--ui-border)", padding: "8px 0" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, fontWeight: 600 }}>
            {i === 0 ? "1. Connection invitation (note)" : `${i + 1}. Message`}
            {i > 0 && <label style={{ ...muted, fontWeight: 400 }}><input aria-label={`Days after step ${i}`} type="number" min={0} max={60} style={{ ...input, width: 60, margin: "0 4px" }} value={s.after_days} onChange={(e) => set(i, { after_days: Math.max(0, Number(e.target.value) || 0) })} />days after</label>}
            {i > 0 && <button type="button" style={{ ...btn, marginLeft: "auto" }} onClick={() => setSteps((x) => x.filter((_, j) => j !== i))}>Remove</button>}
          </div>
          <textarea aria-label={i === 0 ? "Invitation note" : `Message ${i}`} rows={i === 0 ? 3 : 4} style={{ ...input, marginTop: 4, fontFamily: "inherit" }} value={s.text} onChange={(e) => set(i, { text: e.target.value })} />
          {i === 0 && <div style={{ ...muted, color: s.text.length > 200 ? "#b91c1c" : undefined }}>{s.text.length} / 200 characters</div>}
        </div>
      ))}
      <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
        {steps.length < 10 && <button type="button" style={btn} onClick={() => setSteps((s) => [...s, { kind: "message", after_days: 3, text: "" }])}>Add a message step</button>}
        <button type="button" style={primary} disabled={saving} onClick={() => void save()}>{saving ? "Saving..." : "Save sequence"}</button>
        <button type="button" style={btn} onClick={() => onDone(false)}>Cancel</button>
      </div>
      {err && <p role="alert" style={{ color: "#b91c1c", fontSize: 12 }}>{err}</p>}
    </div>
  );
}

function Runner({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<Session | null>(null);
  const [i, setI] = useState(0);
  const [url, setUrl] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { setS(unwrap<Session>(await api.get(`${BASE}/session?take=10`))); setI(0); } catch (e) { setNote(errMsg(e, "Could not load the session.")); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const cur = s?.items[i] ?? null;
  const open = async () => { if (!cur) return; const ok = await copyText(cur.text); window.open(cur.open_url, "_blank", "noopener"); setNote(ok ? (cur.kind === "invite" ? "Copied. On LinkedIn: Connect, Add a note, paste, Send." : "Copied. On LinkedIn: Message, paste, Send.") : "Opened. Copy the wording below."); };
  const mark = useCallback(async (outcome: "sent" | "skipped" | "not_found" | "replied") => {
    if (!cur || busy) return;
    setBusy(true);
    try {
      await api.post(`${BASE}/session/${cur.enrollment_id}`, url.trim() ? { outcome, linkedin_url: url.trim() } : { outcome });
      setUrl(""); setNote(null);
      if (i + 1 < (s?.items.length ?? 0)) { setI(i + 1); setS((x) => (x ? { ...x, done_today: x.done_today + (outcome === "sent" ? 1 : 0) } : x)); } else await load();
    } catch (e) { setNote(errMsg(e, "Not saved. Try again.")); } finally { setBusy(false); }
  }, [cur, busy, url, i, s, load]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Enter" && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); void mark("sent"); } };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [mark]);
  return (
    <div style={{ ...box, borderColor: "#0a66c2" }} data-testid="li-session">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <strong>LinkedIn session</strong>
        {s && <span style={muted}>{s.done_today} of {s.daily_limit} today · {s.invites_this_week} of {s.weekly_invite_limit} invitations this week</span>}
        <button type="button" style={btn} onClick={onClose}>Close</button>
      </div>
      {!s ? <p style={muted}>Loading...</p> : !s.open ? <p style={{ fontSize: 13 }}>Sessions run {s.hours}. Come back then.</p>
        : !s.sequences ? <p style={{ fontSize: 13 }}>Start a sequence first.</p>
        : !cur ? <p style={{ fontSize: 13 }}>{s.done_today >= s.daily_limit ? "That's today's limit. Well done." : "Nobody is due right now. Mark accepted invitations below to unlock their messages."}</p> : (
        <div style={{ marginTop: 8 }}>
          <div style={muted}>{cur.sequence} · step {cur.step + 1} of {cur.steps} · {cur.kind === "invite" ? "Connection invitation" : "Message"} · {i + 1} of {s.items.length} loaded</div>
          <div style={{ fontWeight: 700, fontSize: 18, marginTop: 4 }}>{cur.name}</div>
          <div style={muted}>{[cur.job_title, cur.company_name].filter(Boolean).join(" · ")}</div>
          <textarea aria-label="Wording" readOnly rows={cur.kind === "invite" ? 3 : 5} style={{ ...input, marginTop: 8, fontFamily: "inherit" }} value={cur.text} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8, alignItems: "center" }}>
            <button type="button" style={primary} onClick={() => void open()}>{cur.linkedin_url ? "Open profile and copy" : "Find on LinkedIn and copy"}</button>
            {!cur.linkedin_url && <input aria-label="Profile link" placeholder="Profile link (linkedin.com/in/...)" style={{ ...input, width: 260 }} value={url} onChange={(e) => setUrl(e.target.value)} />}
          </div>
          {note && <p role="status" style={{ ...muted, margin: "6px 0" }}>{note}</p>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            <button type="button" style={{ ...primary, background: "#15803d", borderColor: "#15803d" }} disabled={busy} onClick={() => void mark("sent")}>{cur.kind === "invite" ? "Invitation sent" : "Message sent"} (Enter)</button>
            <button type="button" style={btn} disabled={busy} onClick={() => void mark("replied")}>They replied</button>
            <button type="button" style={btn} disabled={busy} onClick={() => void mark("not_found")}>Not found</button>
            <button type="button" style={btn} disabled={busy} onClick={() => void mark("skipped")}>Skip</button>
          </div>
        </div>
      )}
    </div>
  );
}

function PendingAccepts({ reload }: { reload: number }) {
  const [rows, setRows] = useState<Pending[] | null>(null);
  const load = useCallback(() => { api.get(`${BASE}/pending-accepts`).then((r) => setRows(unwrap<Pending[]>(r) ?? [])).catch(() => setRows([])); }, []);
  useEffect(() => { load(); }, [load, reload]);
  if (!rows?.length) return null;
  return (
    <div style={box} data-testid="li-pending">
      <strong>Waiting to accept ({rows.length})</strong>
      <p style={{ ...muted, margin: "4px 0 8px" }}>Check My Network &gt; Manage invitations &gt; Sent on LinkedIn, or their profile, and tick the ones that accepted. Their first message then comes up in the session.</p>
      {rows.slice(0, 50).map((r) => (
        <div key={r.enrollment_id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "4px 0", borderTop: "1px solid var(--ui-border)", flexWrap: "wrap" }}>
          <span style={{ flex: "1 1 200px", fontSize: 13 }}><strong>{r.name}</strong> <span style={muted}>{r.company ?? ""}</span></span>
          {r.linkedin_url && <a href={r.linkedin_url} target="_blank" rel="noopener noreferrer" style={btn}>Profile</a>}
          <button type="button" style={primary} onClick={() => { void api.post(`${BASE}/pending-accepts/${r.enrollment_id}`, {}).then(load); }}>Accepted</button>
        </div>
      ))}
    </div>
  );
}

export function LinkedInSequences() {
  const [list, setList] = useState<Sequence[] | null>(null);
  const [edit, setEdit] = useState<Sequence | "new" | null>(null);
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const load = useCallback(() => { api.get(`${BASE}/sequences`).then((r) => setList(unwrap<Sequence[]>(r) ?? [])).catch(() => setList([])); setTick((t) => t + 1); }, []);
  useEffect(() => { load(); }, [load]);
  const setStatus = async (s: Sequence, status: string) => { try { await api.patch(`${BASE}/sequences/${s.id}`, { status }); load(); } catch (e) { setMsg(errMsg(e, "Could not change that.")); } };
  const addPeople = async (s: Sequence, audience: "lenders" | "no_email") => {
    try { const r = unwrap<{ added: number }>(await api.post(`${BASE}/sequences/${s.id}/enroll`, { audience, limit: 500 })); setMsg(`Added ${r.added} ${audience === "no_email" ? "lenders and banks with no email" : "lenders and banks"} to ${s.name}.`); load(); }
    catch (e) { setMsg(errMsg(e, "Could not add people.")); }
  };
  return (
    <section data-testid="linkedin-sequences">
      <div style={{ ...box, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <strong style={{ fontSize: 15 }}>LinkedIn sequences</strong>
        <span style={muted}>Invitation, then messages once accepted · up to 40 people a day · Monday to Friday, 9 am to 4 pm</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <button type="button" style={primary} onClick={() => { setRunning(true); setEdit(null); }}>Start session</button>
          <button type="button" style={btn} onClick={() => setEdit("new")}>New sequence</button>
        </span>
      </div>
      {msg && <p role="status" style={{ ...muted, margin: "0 0 8px" }}>{msg}</p>}
      {running && <Runner onClose={() => { setRunning(false); load(); }} />}
      {edit && <Editor seq={edit === "new" ? null : edit} onDone={(saved) => { setEdit(null); if (saved) load(); }} />}
      {list && list.length > 0 && (
        <div style={{ ...box, overflowX: "auto" }}>
          <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
            <thead><tr style={{ textAlign: "left", ...muted }}>
              <th>Sequence</th><th>Status</th><th>A day</th><th>People</th><th>Invitations sent</th><th>Accepted</th><th>Messages sent</th><th>Replied</th><th>Today</th><th />
            </tr></thead>
            <tbody>{list.map((s) => (
              <tr key={s.id} style={{ borderTop: "1px solid var(--ui-border)" }}>
                <td style={{ padding: "6px 4px", fontWeight: 600 }}>{s.name}<div style={muted}>{s.steps.length} steps</div></td>
                <td>{s.status === "active" ? "Running" : "Paused"}</td>
                <td>{s.daily_limit}</td>
                <td>{s.enrolled}</td>
                <td>{s.invites_sent}</td>
                <td>{s.accepted} ({s.acceptance_rate}%)</td>
                <td>{s.messages_sent}</td>
                <td>{s.replied}</td>
                <td>{s.today}</td>
                <td style={{ whiteSpace: "nowrap" }}>
                  <button type="button" style={btn} onClick={() => void setStatus(s, s.status === "active" ? "paused" : "active")}>{s.status === "active" ? "Pause" : "Start"}</button>{" "}
                  <button type="button" style={btn} onClick={() => setEdit(s)}>Edit</button>{" "}
                  <button type="button" style={btn} onClick={() => void addPeople(s, "lenders")}>Add lenders and banks</button>{" "}
                  <button type="button" style={btn} onClick={() => void addPeople(s, "no_email")}>Add no-email only</button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {list && list.length === 0 && !edit && <p style={{ ...muted, margin: "0 0 12px" }}>No sequences yet. Click New sequence: the wording is filled in for you to change.</p>}
      <PendingAccepts reload={tick} />
    </section>
  );
}
