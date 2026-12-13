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

type Step = { kind: "visit" | "follow" | "invite" | "message"; after_days: number; text: string };
type Sequence = { id: string; name: string; status: string; daily_limit: number; steps: Step[]; enrolled: number; active: number; replied: number; finished: number; accepted: number; invites_sent: number; messages_sent: number; today: number; acceptance_rate: number };
type Item = { enrollment_id: string; contact_id: string; sequence: string; step: number; steps: number; kind: "visit" | "follow" | "invite" | "message"; name: string; company_name: string | null; job_title: string | null; linkedin_url: string | null; open_url: string; text: string };
type Session = { open: boolean; hours: string; done_today: number; daily_limit: number; invites_this_week: number; weekly_invite_limit: number; sequences: number; items: Item[] };
type Pending = { enrollment_id: string; name: string; company: string | null; linkedin_url: string | null; invited_at: string | null; sequence: string };

// BF_PORTAL_LI_SEQUENCE_BUILDER_v1 (Todd 2026-12-13) - a drag-and-drop builder like the Boreal Financial sequence canvas:
// palette on the left, the flow in the middle (drag to reorder), the step settings on the right.
type NodeKind = "visit" | "follow" | "invite" | "wait" | "message";
type Node = { id: string; kind: NodeKind; days?: number; text?: string };
const LABEL: Record<NodeKind, string> = { visit: "View profile", follow: "Follow", invite: "Connection invitation", wait: "Wait", message: "Message" };
const HELP: Record<NodeKind, string> = {
  visit: "Opens their profile so LinkedIn shows them you looked. Before the invitation.",
  follow: "You click Follow on their profile. Before the invitation.",
  invite: "Connect, Add a note, paste. One per sequence. 200 characters at most.",
  wait: "Days to wait before the next step. After the invitation, messages wait until they accept.",
  message: "Sent once they have accepted. Message, paste, Send.",
};
let seq = 0;
const node = (kind: NodeKind, extra: Partial<Node> = {}): Node => ({ id: `${kind}-${Date.now()}-${seq++}`, kind, ...(kind === "wait" ? { days: 1 } : {}), ...extra });
export const DEFAULT_NODES = (): Node[] => [
  node("visit"),
  node("wait", { days: 1 }),
  node("invite", { text: "Hi {first_name}, I work with lenders on Personal Guarantee Insurance for their business borrowers. Happy to connect. {my_name}, Boreal Risk Management" }),
  node("wait", { days: 1 }),
  node("message", { text: "Thanks for connecting, {first_name}. Personal Guarantee Insurance lets a business owner cap what they could lose if a guarantee is called, which can help a guaranteed loan close. Would a short call be useful for {company}?" }),
  node("wait", { days: 5 }),
  node("message", { text: "Hi {first_name}, following up in case this is useful for {company}'s borrowers. Happy to send PGicover's one-page summary." }),
];
/** The flow -> the server's steps: a Wait adds its days to the next step. */
export function toSteps(nodes: Node[]): Step[] {
  const out: Step[] = []; let days = 0;
  for (const n of nodes) {
    if (n.kind === "wait") { days += Math.max(0, Number(n.days) || 0); continue; }
    out.push({ kind: n.kind as Step["kind"], after_days: days, text: n.text ?? "" }); days = 0;
  }
  return out;
}
export function fromSteps(steps: Step[]): Node[] {
  const out: Node[] = [];
  steps.forEach((s, i) => { if (s.after_days > 0) out.push(node("wait", { days: s.after_days })); out.push(node((s.kind as NodeKind) ?? (i === 0 ? "invite" : "message"), { text: s.text })); });
  return out;
}
export function problemsOf(nodes: Array<{ id: string; kind: NodeKind; days?: number; text?: string }>): Array<string | null> {
  const inv = nodes.findIndex((n) => n.kind === "invite");
  return nodes.map((n, i) => {
    if (n.kind === "invite" && nodes.filter((x) => x.kind === "invite").length > 1) return "Only one invitation per sequence";
    if (n.kind === "invite" && (n.text ?? "").length > 200) return "Over 200 characters";
    if (n.kind === "message" && (inv < 0 || i < inv)) return "Messages go after the invitation";
    if (n.kind === "message" && !(n.text ?? "").trim()) return "Write the message";
    if ((n.kind === "visit" || n.kind === "follow") && inv >= 0 && i > inv) return "Goes before the invitation";
    if (n.kind === "wait" && !(Number(n.days) > 0)) return "Set the days";
    return null;
  });
}

function Editor({ seq: existing, onDone }: { seq: Sequence | null; onDone: (saved: boolean) => void }) {
  const [name, setName] = useState(existing?.name ?? "PGI lenders and banks");
  const [daily, setDaily] = useState(existing?.daily_limit ?? 35);
  const [nodes, setNodes] = useState<Node[]>(() => (existing?.steps?.length ? fromSteps(existing.steps) : DEFAULT_NODES()));
  const [sel, setSel] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const problems = problemsOf(nodes);
  const hasInvite = nodes.some((n) => n.kind === "invite");
  const selected = nodes.find((n) => n.id === sel) ?? null;
  const patch = (id: string, p: Partial<Node>) => setNodes((all) => all.map((n) => (n.id === id ? { ...n, ...p } : n)));
  const add = (kind: NodeKind) => { const n = node(kind, kind === "message" ? { text: "" } : kind === "invite" ? { text: "" } : {}); setNodes((all) => [...all, n]); setSel(n.id); };
  const dropOn = (target: string | null) => {
    if (!drag) return;
    setNodes((all) => {
      const moving = all.find((n) => n.id === drag); if (!moving) return all;
      const rest = all.filter((n) => n.id !== drag);
      const at = target ? rest.findIndex((n) => n.id === target) : rest.length;
      const next = [...rest]; next.splice(at < 0 ? next.length : at, 0, moving); return next;
    });
    setDrag(null);
  };
  async function save() {
    setSaving(true); setErr(null);
    try {
      const body = { name, daily_limit: daily, steps: toSteps(nodes) };
      if (existing) await api.patch(`${BASE}/sequences/${existing.id}`, body); else await api.post(`${BASE}/sequences`, body);
      onDone(true);
    } catch (e) { setErr(errMsg(e, "Could not save the sequence.")); } finally { setSaving(false); }
  }
  const palette: NodeKind[] = ["visit", "follow", "invite", "wait", "message"];
  return (
    <div style={{ ...box, background: "var(--ui-surface-2, #f8fafc)" }} data-testid="li-seq-editor">
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end", marginBottom: 12 }}>
        <label style={{ ...muted, flex: "1 1 260px" }}>Name<input aria-label="Sequence name" style={input} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label style={muted}>People a day (up to 40)<input aria-label="People a day" type="number" min={1} max={40} style={{ ...input, width: 90, display: "block" }} value={daily} onChange={(e) => setDaily(Math.max(1, Math.min(40, Number(e.target.value) || 35)))} /></label>
      </div>
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "minmax(150px, 180px) minmax(260px, 1fr) minmax(260px, 340px)" }}>
        <aside>
          <strong style={{ fontSize: 13 }}>Add a step</strong>
          <div style={{ display: "grid", gap: 6, marginTop: 6 }}>
            {palette.map((k) => (
              <button key={k} type="button" draggable onDragStart={() => { const n = node(k, k === "message" || k === "invite" ? { text: "" } : {}); setNodes((all) => [...all, n]); setDrag(n.id); setSel(n.id); }}
                disabled={k === "invite" && hasInvite} style={{ ...btn, textAlign: "left" }} onClick={() => add(k)}>+ {LABEL[k]}</button>
            ))}
          </div>
          <p style={{ ...muted, marginTop: 8 }}>Click or drag a step into the flow. Drag steps in the flow to reorder.</p>
        </aside>
        <section onDragOver={(e) => e.preventDefault()} onDrop={() => dropOn(null)} style={{ minHeight: 200 }}>
          <strong style={{ fontSize: 13 }}>Sequence flow</strong>
          {!nodes.length && <p style={muted}>Add a step to begin.</p>}
          <div style={{ display: "grid", gap: 6, marginTop: 6 }}>
            {nodes.map((n, i) => (
              <button key={n.id} type="button" draggable data-testid="li-flow-step"
                onDragStart={() => setDrag(n.id)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.stopPropagation(); dropOn(n.id); }}
                onClick={() => setSel(n.id)}
                style={{ ...btn, textAlign: "left", padding: "8px 10px", borderColor: sel === n.id ? "#0a66c2" : problems[i] ? "#b91c1c" : "var(--ui-border)", background: n.kind === "wait" ? "transparent" : "var(--ui-surface, #fff)" }}>
                <span style={{ fontWeight: 600 }}>⋮⋮ {LABEL[n.kind]}</span>
                {n.kind === "wait" && <span style={muted}> {n.days} day{n.days === 1 ? "" : "s"}</span>}
                {(n.kind === "invite" || n.kind === "message") && n.text ? <div style={{ ...muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{n.text}</div> : null}
                {problems[i] && <div style={{ fontSize: 12, color: "#b91c1c" }}>{problems[i]}</div>}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <button type="button" style={primary} disabled={saving || !hasInvite || problems.some(Boolean)} onClick={() => void save()}>{saving ? "Saving..." : "Save sequence"}</button>
            <button type="button" style={btn} onClick={() => onDone(false)}>Cancel</button>
          </div>
          {!hasInvite && <p style={{ ...muted, color: "#b91c1c" }}>Add a Connection invitation step.</p>}
          {err && <p role="alert" style={{ color: "#b91c1c", fontSize: 12 }}>{err}</p>}
        </section>
        <aside>
          <strong style={{ fontSize: 13 }}>Step settings</strong>
          {!selected ? <p style={muted}>Select a step.</p> : (
            <div style={{ display: "grid", gap: 8, marginTop: 6 }}>
              <div style={{ fontWeight: 600 }}>{LABEL[selected.kind]}</div>
              <p style={{ ...muted, margin: 0 }}>{HELP[selected.kind]}</p>
              {selected.kind === "wait" && <label style={muted}>Days<input aria-label="Days" type="number" min={1} max={60} style={input} value={selected.days ?? 1} onChange={(e) => patch(selected.id, { days: Math.max(1, Math.min(60, Number(e.target.value) || 1)) })} /></label>}
              {(selected.kind === "invite" || selected.kind === "message") && (
                <>
                  <textarea aria-label={selected.kind === "invite" ? "Invitation note" : "Message"} rows={selected.kind === "invite" ? 4 : 7} style={{ ...input, fontFamily: "inherit" }} value={selected.text ?? ""} onChange={(e) => patch(selected.id, { text: e.target.value })} />
                  {selected.kind === "invite" && <div style={{ ...muted, color: (selected.text ?? "").length > 200 ? "#b91c1c" : undefined }}>{(selected.text ?? "").length} / 200 characters</div>}
                  <div style={muted}>Fills in: {"{first_name}"} {"{company}"} {"{my_name}"}</div>
                </>
              )}
              <button type="button" style={btn} onClick={() => { setNodes((all) => all.filter((n) => n.id !== selected.id)); setSel(null); }}>Remove step</button>
            </div>
          )}
        </aside>
      </div>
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
  const open = async () => {
    if (!cur) return;
    const ok = cur.text ? await copyText(cur.text) : true;
    window.open(cur.open_url, "_blank", "noopener");
    setNote(cur.kind === "visit" ? "Opened. Have a look at their profile, then press Enter." : cur.kind === "follow" ? "Opened. Click Follow (under More if you don't see it), then press Enter."
      : ok ? (cur.kind === "invite" ? "Copied. On LinkedIn: Connect, Add a note, paste, Send." : "Copied. On LinkedIn: Message, paste, Send.") : "Opened. Copy the wording below.");
  };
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
          <div style={muted}>{cur.sequence} · step {cur.step + 1} of {cur.steps} · {{ visit: "View profile", follow: "Follow", invite: "Connection invitation", message: "Message" }[cur.kind]} · {i + 1} of {s.items.length} loaded</div>
          <div style={{ fontWeight: 700, fontSize: 18, marginTop: 4 }}>{cur.name}</div>
          <div style={muted}>{[cur.job_title, cur.company_name].filter(Boolean).join(" · ")}</div>
          {cur.text ? <textarea aria-label="Wording" readOnly rows={cur.kind === "invite" ? 3 : 5} style={{ ...input, marginTop: 8, fontFamily: "inherit" }} value={cur.text} /> : null}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8, alignItems: "center" }}>
            <button type="button" style={primary} onClick={() => void open()}>{cur.linkedin_url ? (cur.text ? "Open profile and copy" : "Open profile") : (cur.text ? "Find on LinkedIn and copy" : "Find on LinkedIn")}</button>
            {!cur.linkedin_url && <input aria-label="Profile link" placeholder="Profile link (linkedin.com/in/...)" style={{ ...input, width: 260 }} value={url} onChange={(e) => setUrl(e.target.value)} />}
          </div>
          {note && <p role="status" style={{ ...muted, margin: "6px 0" }}>{note}</p>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            <button type="button" style={{ ...primary, background: "#15803d", borderColor: "#15803d" }} disabled={busy} onClick={() => void mark("sent")}>{{ visit: "Viewed", follow: "Followed", invite: "Invitation sent", message: "Message sent" }[cur.kind]} (Enter)</button>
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
