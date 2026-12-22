// BF_PORTAL_LINKEDIN_SEQUENCES_v1 (Todd 2026-12-13) - LinkedFusion-style sequences for the PGI LinkedIn work, with a fast
// session screen that shows one person at a time, opens the page to act on, copies the wording and moves on.
// BF_PORTAL_LI_IF_THEN_v1 (Todd 2026-12-13) - an if/then builder: "Send invite, if accepted, wait 2 hours then send
// message 2, if not then wait 4 days and send message 3". Steps on the left, the flow with Yes/No paths in the middle,
// the selected step's settings on the right. Each sequence keeps its Sales Navigator search and a team (Todd and
// Andrew): each person in it is worked by one of them only. 40 actions and 20 invitations a day each.
// The person clicks Connect / Send on LinkedIn; the portal never acts on LinkedIn by itself.
// Server: BI-Server /api/v1/bi/linkedin-connect/... (BI_SERVER_LI_IF_THEN_v1).
import { useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type DragEvent, Fragment } from "react";
import { api } from "@/api";
import { AuthContext } from "@/auth/AuthContext";
import { LinkedInAutopilot, VideoPreview, VideoUpload, useVideos } from "./LinkedInAutopilot"; // BF_PORTAL_UNIPILE_v1

const BASE = "/api/v1/bi/linkedin-connect";
const unwrap = <T,>(r: unknown): T => ((r as { data?: unknown })?.data ?? r) as T;
const box: CSSProperties = { border: "1px solid var(--ui-border)", borderRadius: 8, padding: 12, marginBottom: 12, background: "var(--ui-surface, #fff)" };
const btn: CSSProperties = { border: "1px solid var(--ui-border)", borderRadius: 6, padding: "4px 10px", fontSize: 13, background: "var(--ui-surface, #fff)", color: "var(--ui-text)", cursor: "pointer" };
const primary: CSSProperties = { ...btn, background: "#0a66c2", borderColor: "#0a66c2", color: "#fff", fontWeight: 600 };
const input: CSSProperties = { ...btn, cursor: "text", width: "100%", boxSizing: "border-box" };
const muted: CSSProperties = { fontSize: 12, color: "var(--ui-text-muted)" };
const errMsg = (e: unknown, f: string) => { const d = e as { data?: { message?: string }; message?: string }; return d?.data?.message || d?.message || f; };
async function copyText(t: string) { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } }

export type NodeKind = "visit" | "follow" | "invite" | "message" | "video" | "inmail" | "email" | "task" | "wait" | "if_accepted" | "if_replied" | "if_has_email" | "end";
type Unit = "minutes" | "hours" | "days";
export type GNode = { kind: NodeKind; text?: string; subject?: string; video_id?: string | null; value?: number; unit?: Unit; timeout_days?: number; next?: string | null; yes?: string | null; no?: string | null };
export type Graph = { start: string; nodes: Record<string, GNode>; connected_only?: boolean };
type Member = { id: string; name: string | null };
type Sequence = { id: string; name: string; status: string; autopilot?: boolean; after_email?: boolean; graph: Graph; connected_only?: boolean; invites_per_day?: number | null; team: Member[]; search_url: string | null; enrolled: number; active: number; replied: number; finished: number; from_search: number; accepted: number; invites_sent: number; messages_sent: number; today: number; acceptance_rate: number };
type Item = { enrollment_id: string; contact_id: string; sequence: string; kind: NodeKind; name: string; company_name: string | null; job_title: string | null; email: string | null; linkedin_url: string | null; open_url: string; subject: string | null; text: string };
type Session = { open: boolean; hours: string; done_today: number; daily_limit: number; invites_today: number; invites_daily_limit: number; invites_this_week: number; weekly_invite_limit: number; sequences: number; items: Item[] };
type Pending = { enrollment_id: string; name: string; company: string | null; linkedin_url: string | null; sequence: string; waiting_for: "accept" | "reply" };

export const LABEL: Record<NodeKind, string> = {
  visit: "View profile", follow: "Follow", invite: "Connection invitation", message: "Message (connections)", video: "Video message (connections)", inmail: "InMail (Sales Navigator)",
  email: "Email (if we have it)", task: "Task for me", wait: "Wait", if_accepted: "If accepted invitation", if_replied: "If they replied", if_has_email: "If has email", end: "End",
};
const GROUPS: Array<[string, NodeKind[]]> = [
  ["Actions", ["visit", "follow", "invite", "message", "video", "inmail", "email", "task"]],
  ["Timing", ["wait"]],
  ["If / then", ["if_accepted", "if_replied", "if_has_email"]],
  ["Finish", ["end"]],
];
const HELP: Partial<Record<NodeKind, string>> = {
  visit: "Opens their profile so LinkedIn shows them you looked.", follow: "You click Follow on their profile.",
  invite: "Connect, Add a note, paste. One per sequence, 200 characters at most.", message: "Only reaches connections: put it after If accepted -> Yes.",
  video: "A short video in a LinkedIn message, with optional words. Only reaches connections: put it after If accepted -> Yes.",
  inmail: "Opens them in Sales Navigator; uses an InMail credit. Reaches people who haven't accepted.", email: "Opens your email with the wording filled in.",
  task: "A reminder for you, e.g. phone them.", wait: "How long before the next step.",
  if_accepted: "Yes as soon as you tick Accepted; No if they haven't after the days set.", if_replied: "Yes when you tick They replied; No after the days set.",
  if_has_email: "Yes if we have their email address.",
};
const isCheck = (k: NodeKind) => k === "if_accepted" || k === "if_replied" || k === "if_has_email";
const hasText = (k: NodeKind) => ["invite", "message", "video", "inmail", "email", "task"].includes(k);
const COLOR: Partial<Record<NodeKind, string>> = { wait: "#64748b", if_accepted: "#b45309", if_replied: "#b45309", if_has_email: "#b45309", end: "#334155" };
let uid = 0;
const newId = (k: NodeKind) => `${k}-${Date.now().toString(36)}-${uid++}`;
function fresh(kind: NodeKind): GNode {
  if (kind === "wait") return { kind, value: 1, unit: "days", next: null };
  if (kind === "if_accepted") return { kind, timeout_days: 4, yes: null, no: null };
  if (kind === "if_replied") return { kind, timeout_days: 5, yes: null, no: null };
  if (kind === "if_has_email") return { kind, yes: null, no: null };
  if (kind === "end") return { kind };
  return { kind, text: "", ...(kind === "email" || kind === "inmail" ? { subject: "" } : {}), next: null };
}

/** Todd's example, ready to change. */
export function defaultGraph(): Graph {
  return { start: "visit", nodes: {
    visit: { kind: "visit", next: "w1" },
    w1: { kind: "wait", value: 1, unit: "days", next: "invite" },
    invite: { kind: "invite", text: "Hi {first_name}, I'm with Boreal Risk Management. We help lenders close more guaranteed loans with personal guarantee insurance. I'd be glad to connect.", next: "acc" },
    acc: { kind: "if_accepted", timeout_days: 4, yes: "w2", no: "inmail" },
    w2: { kind: "wait", value: 2, unit: "hours", next: "m2" },
    m2: { kind: "message", text: "Thanks for connecting, {first_name}. Personal guarantee insurance helps hesitant business owners say yes to the guarantee, so {company} can close more loans. Happy to send the one-page summary if it's useful.\n\n{my_name}", next: "rep" },
    rep: { kind: "if_replied", timeout_days: 5, yes: "end1", no: "m4" },
    end1: { kind: "end" },
    m4: { kind: "message", text: "{first_name}, following up in case this is useful: happy to send the one-page summary and walk you through how lenders are using it. Would a 15-minute call next week work?\n\n{my_name}", next: "end2" },
    end2: { kind: "end" },
    inmail: { kind: "inmail", subject: "Personal guarantee insurance for {company}'s borrowers", text: "Hi {first_name}, I sent a connection request a few days ago. We work with US lenders on personal guarantee insurance, which helps owners who hesitate at the guarantee say yes. Worth a short call?\n\n{my_name}", next: "hasEmail" },
    hasEmail: { kind: "if_has_email", yes: "email", no: "task" },
    email: { kind: "email", subject: "Personal guarantee insurance for {company}", text: "Hi {first_name},\n\nI tried to reach you on LinkedIn. We work with US lenders on personal guarantee insurance, which helps business owners who hesitate at the guarantee say yes. Would a short call be useful?\n\n{my_name}", next: "end3" },
    end3: { kind: "end" },
    task: { kind: "task", text: "Find another way to reach {first_name} at {company} (phone or a colleague).", next: "end4" },
    end4: { kind: "end" },
  } };
}

/** BF_PORTAL_LI_CONNECTIONS_v1 - for people already connected: the roll-out message, then a follow-up if no reply. */
export function connectionsGraph(): Graph {
  return { start: "m1", connected_only: true, nodes: {
    m1: { kind: "message", text: "Hi {first_name}, quick note from Boreal Risk Management: Personal Guarantee Insurance from PGicover is now open to US lenders. It helps business owners who hesitate at the personal guarantee say yes. If you lend to small businesses (or know someone who does), I'd be glad to share the one-page summary.\n\n{my_name}", next: "r1" },
    r1: { kind: "if_replied", timeout_days: 5, yes: "e1", no: "m2" },
    e1: { kind: "end" },
    m2: { kind: "message", text: "{first_name}, following up in case this is useful for you or someone you know. Happy to send the one-page summary and walk you through how lenders are using it.\n\n{my_name}", next: "e2" },
    e2: { kind: "end" },
  } };
}

/** LinkedIn's rules on every path, per step (the server checks the same). */
export function problemsOf(g: Graph): Record<string, string> {
  const out: Record<string, string> = {};
  const invites = Object.entries(g.nodes).filter(([, n]) => n.kind === "invite");
  if (invites.length > 1) for (const [id] of invites.slice(1)) out[id] = "Only one invitation per sequence";
  for (const [id, n] of Object.entries(g.nodes)) {
    if (n.kind === "invite" && (n.text ?? "").length > 200) out[id] = "LinkedIn allows 200 characters";
    else if (hasText(n.kind) && n.kind !== "video" && !(n.text ?? "").trim()) out[id] = n.kind === "task" ? "Say what the task is" : "Needs its wording";
  }
  const walk = (id: string | null | undefined, invited: boolean, connected: boolean, seen: Set<string>) => {
    if (!id || seen.has(id)) return; const n = g.nodes[id]; if (!n) return; const s2 = new Set(seen).add(id);
    if ((n.kind === "message" || n.kind === "video") && !connected) out[id] = "Messages only reach connections: put it under If accepted -> Yes";
    if (n.kind === "video" && !n.video_id) out[id] = "Choose the video to send";
    if (n.kind === "invite" && connected) out[id] ??= "They're already connected on this path";
    if (n.kind === "if_accepted" && !invited) out[id] ??= "Needs the invitation before it";
    if (n.kind === "invite") return walk(n.next, true, false, s2);
    if (n.kind === "if_accepted") { walk(n.yes, true, true, s2); walk(n.no, invited, connected, s2); return; }
    if (isCheck(n.kind)) { walk(n.yes, invited, connected, s2); walk(n.no, invited, connected, s2); return; }
    walk(n.next, invited, connected, s2);
  };
  walk(g.start, !!g.connected_only, !!g.connected_only, new Set()); // BF_PORTAL_LI_CONNECTIONS_v1 - my connections start connected
  if (g.connected_only) for (const [id, n] of Object.entries(g.nodes)) if (n.kind === "invite") out[id] = "People you're connected with get no invitation";
  return out;
}
const summary = (n: GNode) => n.kind === "wait" ? `Wait ${n.value} ${n.value === 1 ? String(n.unit).replace(/s$/, "") : n.unit}`
  : n.kind === "if_accepted" || n.kind === "if_replied" ? `${LABEL[n.kind]} (within ${n.timeout_days} day${n.timeout_days === 1 ? "" : "s"})` : LABEL[n.kind];

type Slot = { parent: string | null; port: "next" | "yes" | "no" };
/** Puts a new step into a slot: it takes over what the slot pointed at. */
export function insertAt(g: Graph, slot: Slot, kind: NodeKind): { graph: Graph; id: string } {
  const id = newId(kind); const n = fresh(kind);
  const target = slot.parent === null ? g.start : (g.nodes[slot.parent]?.[slot.port] ?? null);
  if (kind !== "end") { if (isCheck(kind)) n.yes = target; else n.next = target; }
  const nodes = { ...g.nodes, [id]: n };
  if (slot.parent === null) return { graph: { ...g, start: id, nodes }, id };
  nodes[slot.parent] = { ...nodes[slot.parent]!, [slot.port]: id };
  return { graph: { ...g, nodes }, id };
}
/** Removes a step: what came after it moves up (for an if/then, the Yes path; the No path goes with it). */
export function removeNode(g: Graph, id: string): Graph {
  const n = g.nodes[id]; if (!n) return g;
  const keep = isCheck(n.kind) ? n.yes ?? null : n.next ?? null;
  const drop = new Set<string>([id]);
  if (isCheck(n.kind)) { const q: Array<string | null | undefined> = [n.no]; while (q.length) { const x = q.pop(); if (!x || drop.has(x) || reachable(g, keep, x)) continue; drop.add(x); const m = g.nodes[x]; if (m) q.push(m.next, m.yes, m.no); } }
  const nodes: Record<string, GNode> = {};
  for (const [k, m] of Object.entries(g.nodes)) {
    if (drop.has(k)) continue;
    const fix = (v?: string | null) => (v === id ? keep : v && drop.has(v) ? null : v);
    nodes[k] = { ...m, ...("next" in m ? { next: fix(m.next) } : {}), ...("yes" in m ? { yes: fix(m.yes), no: fix(m.no) } : {}) };
  }
  return { ...g, start: g.start === id ? keep ?? "" : g.start, nodes };
}
function reachable(g: Graph, from: string | null, to: string): boolean {
  const q: Array<string | null | undefined> = [from], seen = new Set<string>();
  while (q.length) { const x = q.pop(); if (!x || seen.has(x)) continue; if (x === to) return true; seen.add(x); const m = g.nodes[x]; if (m) q.push(m.next, m.yes, m.no); }
  return false;
}

function Drop({ slot, onDrop, onPick, label }: { slot: Slot; onDrop: (s: Slot, k: NodeKind) => void; onPick: (s: Slot) => void; label?: string }) {
  const [over, setOver] = useState(false);
  return (
    <div data-testid="li-drop" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e: DragEvent) => { e.preventDefault(); setOver(false); const k = e.dataTransfer.getData("text/li-kind") as NodeKind; if (k) onDrop(slot, k); }}
      onClick={() => onPick(slot)} title="Drop a step here, or click to add the step selected on the left"
      style={{ margin: "2px auto", width: 26, height: 22, borderRadius: 11, border: `1px dashed ${over ? "#0a66c2" : "var(--ui-border)"}`, background: over ? "#e8f1fb" : "transparent",
        display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, color: "var(--ui-text-muted)", cursor: "pointer" }}>{label ?? "+"}</div>
  );
}

function FlowFrom({ g, id, sel, setSel, problems, onDrop, onPick, depth }: { g: Graph; id: string | null | undefined; sel: string | null; setSel: (s: string) => void; problems: Record<string, string>; onDrop: (s: Slot, k: NodeKind) => void; onPick: (s: Slot) => void; depth: number }) {
  if (!id || depth > 40) return <div style={{ ...muted, textAlign: "center", padding: 4 }}>(ends)</div>;
  const n = g.nodes[id]; if (!n) return null;
  const bad = problems[id];
  const card = (
    <button type="button" data-testid="li-flow-step" onClick={() => setSel(id)}
      style={{ ...btn, display: "block", width: 230, margin: "0 auto", textAlign: "left", padding: "6px 10px", borderLeft: `4px solid ${COLOR[n.kind] ?? "#0a66c2"}`,
        borderColor: bad ? "#dc2626" : sel === id ? "#0a66c2" : "var(--ui-border)", boxShadow: sel === id ? "0 0 0 2px #0a66c233" : "none" }}>
      <div style={{ fontWeight: 600, fontSize: 13 }}>{summary(n)}</div>
      {n.subject ? <div style={{ ...muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{n.subject}</div> : null}
      {n.text ? <div style={{ ...muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{n.text}</div> : null}
      {bad && <div style={{ fontSize: 12, color: "#dc2626" }}>{bad}</div>}
    </button>
  );
  if (n.kind === "end") return card;
  if (isCheck(n.kind)) {
    return (
      <div>
        {card}
        <div style={{ display: "flex", gap: 16, justifyContent: "center", marginTop: 4, width: "max-content", minWidth: "100%" }}>
          {(["yes", "no"] as const).map((port) => (
            <div key={port} style={{ flex: "1 0 auto", minWidth: 250, borderTop: `2px solid ${port === "yes" ? "#15803d" : "#b91c1c"}`, paddingTop: 4 }}>
              <div style={{ textAlign: "center", fontSize: 12, fontWeight: 700, color: port === "yes" ? "#15803d" : "#b91c1c" }}>{port === "yes" ? "Yes" : "No"}</div>
              <Drop slot={{ parent: id, port }} onDrop={onDrop} onPick={onPick} />
              <FlowFrom g={g} id={n[port]} sel={sel} setSel={setSel} problems={problems} onDrop={onDrop} onPick={onPick} depth={depth + 1} />
            </div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div>
      {card}
      <Drop slot={{ parent: id, port: "next" }} onDrop={onDrop} onPick={onPick} />
      <FlowFrom g={g} id={n.next} sel={sel} setSel={setSel} problems={problems} onDrop={onDrop} onPick={onPick} depth={depth + 1} />
    </div>
  );
}

/** BF_PORTAL_UNIPILE_v1 - pick (or upload) the video a video step sends, with a preview. */
function VideoPick({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const [videos, load] = useVideos();
  const [adding, setAdding] = useState(false);
  useEffect(() => { if (!value) { const d = videos.find((v) => v.is_default); if (d) onChange(d.id); } }, [videos]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div style={{ display: "grid", gap: 6 }} data-testid="li-video-pick">
      <select aria-label="Video to send" style={input} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Choose a video...</option>
        {videos.map((v) => <option key={v.id} value={v.id}>{v.name}{v.owner_name ? ` (${v.owner_name})` : ""}</option>)}
      </select>
      {value && <VideoPreview id={value} />}
      {adding ? <VideoUpload onUploaded={(v) => { load(); onChange(v.id); setAdding(false); }} /> : <button type="button" style={btn} onClick={() => setAdding(true)}>Upload a new video</button>}
    </div>
  );
}

function Editor({ seq: existing, onDone }: { seq: Sequence | null; onDone: (saved: boolean) => void }) {
  const [name, setName] = useState(existing?.name ?? "PGI lenders and banks");
  const [search, setSearch] = useState(existing?.search_url ?? "");
  const [g, setG] = useState<Graph>(() => existing?.graph?.nodes ? existing.graph : defaultGraph());
  const [sel, setSel] = useState<string | null>(null);
  const [armed, setArmed] = useState<NodeKind | null>(null);
  const [err, setErr] = useState<{ message: string; node?: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const problems = problemsOf(g);
  if (err?.node && !problems[err.node]) problems[err.node] = err.message;
  const add = (slot: Slot, kind: NodeKind) => {
    if (kind === "invite" && Object.values(g.nodes).some((n) => n.kind === "invite")) { setErr({ message: "A sequence has one invitation." }); return; }
    const r = insertAt(g, slot, kind); setG(r.graph); setSel(r.id); setErr(null);
  };
  const pick = (slot: Slot) => { if (armed) { add(slot, armed); setArmed(null); } };
  const node = sel ? g.nodes[sel] : null;
  const set = (patch: Partial<GNode>) => sel && setG((x) => ({ ...x, nodes: { ...x.nodes, [sel]: { ...x.nodes[sel]!, ...patch } } }));
  const save = async () => {
    if (Object.keys(problems).length) { setErr({ message: "Fix the steps outlined in red first." }); return; }
    setBusy(true); setErr(null);
    const body = { name, graph: g, search_url: search.trim() || null };
    try { if (existing) await api.patch(`${BASE}/sequences/${existing.id}`, body); else await api.post(`${BASE}/sequences`, body); onDone(true); }
    catch (e) { const d = (e as { data?: { message?: string; node?: string } })?.data; setErr({ message: d?.message || errMsg(e, "Could not save."), node: d?.node ?? null }); }
    finally { setBusy(false); }
  };
  const hasInvite = Object.values(g.nodes).some((n) => n.kind === "invite");
  // BF_PORTAL_LI_BUILDER_FULLSCREEN_v1 (Todd 2026-12-13: "pop out to full screen with a close button ... On the iPad
  // it's un-useable") - the builder covers the whole screen (no nav bar or header), each column scrolls on its own,
  // the flow opens centred, Escape or Close shuts it.
  const flowRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onDone(false); };
    window.addEventListener("keydown", esc);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", esc); };
  }, [onDone]);
  useEffect(() => {
    const el = flowRef.current;
    if (el) el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
  }, []);
  return (
    <div role="dialog" aria-modal="true" aria-label="Sequence builder" data-testid="li-builder"
      style={{ position: "fixed", inset: 0, zIndex: 5000, background: "var(--ui-surface, #fff)", color: "var(--ui-text)", display: "flex", flexDirection: "column", padding: "12px 16px", boxSizing: "border-box",
        paddingTop: "max(12px, env(safe-area-inset-top))", paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
        <input aria-label="Sequence name" style={{ ...input, maxWidth: 320, fontWeight: 600 }} value={name} onChange={(e) => setName(e.target.value)} />
        <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <button type="button" style={primary} disabled={busy} onClick={() => void save()}>Save sequence</button>
          <button type="button" style={{ ...btn, fontSize: 15, padding: "6px 12px" }} aria-label="Close" onClick={() => onDone(false)}>✕ Close</button>
        </span>
      </div>
      <div style={{ ...box, background: "#f8fafc" }} data-testid="li-who">
        <strong style={{ fontSize: 13 }}>Who to engage</strong>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, marginTop: 6 }}>
          <input type="checkbox" aria-label="People I'm already connected with" checked={!!g.connected_only}
            onChange={(e) => { setSel(null); setG(e.target.checked ? connectionsGraph() : defaultGraph()); }} />
          People I'm already connected with (starts with a message, no invitation; each person only reaches their own connections)
        </label>
        {!g.connected_only && <>
        <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
          <input aria-label="Sales Navigator search URL" placeholder="Paste your Sales Navigator search link (linkedin.com/sales/search/...)" style={{ ...input, flex: "1 1 360px" }} value={search} onChange={(e) => setSearch(e.target.value)} />
          <button type="button" style={btn} disabled={!search.trim()} onClick={() => window.open(search.trim(), "_blank", "noopener")}>Open search</button>
        </div>
        <p style={{ ...muted, margin: "6px 0 0" }}>Open the search, then click <strong>Save to Boreal CRM</strong> in your bookmarks bar on each results page: the 25 people on it go straight into this sequence. You can also add lenders and banks from the CRM from the list of sequences.</p>
        </>}
        {g.connected_only && <p style={{ ...muted, margin: "6px 0 0" }}>Fill it from <strong>Import my LinkedIn connections</strong> on the LinkedIn sequences page; each of you only gets your own connections.</p>}
      </div>
      {err && <p role="alert" style={{ color: "#dc2626", fontSize: 13, margin: "0 0 8px" }}>{err.message}</p>}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(140px, 190px) minmax(0, 1fr) minmax(200px, 280px)", gap: 12, alignItems: "stretch", flex: "1 1 auto", minHeight: 0 }}>
        <aside aria-label="Steps you can add" style={{ overflowY: "auto", minHeight: 0, WebkitOverflowScrolling: "touch" }}>
          {GROUPS.map(([title, kinds]) => (
            <div key={title} style={{ marginBottom: 8 }}>
              <div style={{ ...muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>{title}</div>
              {kinds.map((k) => (
                <button key={k} type="button" draggable={!(k === "invite" && hasInvite)} disabled={k === "invite" && hasInvite}
                  onDragStart={(e) => e.dataTransfer.setData("text/li-kind", k)} onClick={() => setArmed(armed === k ? null : k)}
                  style={{ ...btn, display: "block", width: "100%", textAlign: "left", marginTop: 4, borderLeft: `4px solid ${COLOR[k] ?? "#0a66c2"}`, background: armed === k ? "#e8f1fb" : btn.background }}>
                  + {LABEL[k]}
                </button>
              ))}
            </div>
          ))}
          <p style={muted}>{armed ? `Now click a + in the flow to put "${LABEL[armed]}" there.` : "Drag a step onto a + in the flow, or click it and then a +."}</p>
        </aside>
        <div ref={flowRef} style={{ overflow: "auto", padding: 4, border: "1px solid var(--ui-border)", borderRadius: 8, minHeight: 0, WebkitOverflowScrolling: "touch" }} aria-label="The flow">
          <div style={{ textAlign: "center", ...muted }}>Start</div>
          <Drop slot={{ parent: null, port: "next" }} onDrop={add} onPick={pick} />
          <div style={{ width: "max-content", minWidth: "100%" }}>
            <FlowFrom g={g} id={g.start} sel={sel} setSel={setSel} problems={problems} onDrop={add} onPick={pick} depth={0} />
          </div>
        </div>
        <aside aria-label="Step settings" style={{ ...box, marginBottom: 0, overflowY: "auto", minHeight: 0 }}>
          {!node ? <p style={muted}>Click a step to change it.</p> : (
            <div style={{ display: "grid", gap: 8 }}>
              <strong>{LABEL[node.kind]}</strong>
              {HELP[node.kind] && <span style={muted}>{HELP[node.kind]}</span>}
              {node.kind === "wait" && (
                <div style={{ display: "flex", gap: 6 }}>
                  <input aria-label="Wait for" type="number" min={1} style={{ ...input, width: 80 }} value={node.value ?? 1} onChange={(e) => set({ value: Math.max(1, Number(e.target.value) || 1) })} />
                  <select aria-label="Wait unit" style={input} value={node.unit ?? "days"} onChange={(e) => set({ unit: e.target.value as Unit })}>
                    <option value="minutes">minutes</option><option value="hours">hours</option><option value="days">days</option>
                  </select>
                </div>
              )}
              {(node.kind === "if_accepted" || node.kind === "if_replied") && (
                <label style={{ fontSize: 13 }}>{node.kind === "if_accepted" ? "Go to No if not accepted within" : "Go to No if no reply within"}{" "}
                  <input aria-label="Days to wait" type="number" min={0} max={60} style={{ ...input, width: 70, display: "inline-block" }} value={node.timeout_days ?? 4} onChange={(e) => set({ timeout_days: Math.max(0, Math.min(60, Number(e.target.value) || 0)) })} /> days
                </label>
              )}
              {node.kind === "video" && <VideoPick value={node.video_id ?? null} onChange={(v) => set({ video_id: v })} />}
              {(node.kind === "email" || node.kind === "inmail") && <input aria-label="Subject" placeholder="Subject" style={input} value={node.subject ?? ""} onChange={(e) => set({ subject: e.target.value })} />}
              {hasText(node.kind) && (
                <>
                  <textarea aria-label={node.kind === "invite" ? "Invitation note" : node.kind === "task" ? "Task" : "Wording"} rows={node.kind === "invite" ? 4 : 7} style={{ ...input, fontFamily: "inherit" }}
                    value={node.text ?? ""} onChange={(e) => set({ text: e.target.value })} />
                  <span style={muted}>{node.kind === "invite" ? `${(node.text ?? "").length} / 200 · ` : ""}{"{first_name} {company} {my_name} {booking_link} (PGI team page) {my_booking_link} (your own page) fill in by themselves."}</span>
                </>
              )}
              <button type="button" style={btn} onClick={() => { setG((x) => removeNode(x, sel!)); setSel(null); }}>Remove step</button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

const DONE: Record<string, string> = { visit: "Viewed", follow: "Followed", invite: "Invitation sent", message: "Message sent", video: "Video sent", inmail: "InMail sent", email: "Email sent", task: "Done" };
const HOWTO: Record<string, string> = {
  visit: "Opened. Have a look at their profile, then press Enter.", follow: "Opened. Click Follow (under More if you don't see it), then press Enter.",
  invite: "Copied. On LinkedIn: Connect, Add a note, paste, Send.", message: "Copied. On LinkedIn: Message, paste, Send.",
  inmail: "Copied. In Sales Navigator: Message, paste the subject and text, Send.", email: "Your email opened with the wording. Check it and Send.", task: "Opened their profile. Do the task, then press Enter.",
};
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
    const ok = cur.text && cur.kind !== "email" ? await copyText(cur.kind === "inmail" && cur.subject ? `${cur.subject}\n\n${cur.text}` : cur.text) : true;
    window.open(cur.open_url, "_blank", "noopener");
    setNote(ok ? HOWTO[cur.kind] ?? "Opened." : "Opened. Copy the wording below.");
  };
  const mark = useCallback(async (outcome: "sent" | "skipped" | "not_found" | "replied") => {
    if (!cur || busy) return;
    setBusy(true);
    try {
      await api.post(`${BASE}/session/${cur.enrollment_id}`, url.trim() ? { outcome, linkedin_url: url.trim() } : { outcome });
      setUrl(""); setNote(null);
      if (i + 1 < (s?.items.length ?? 0)) { setI(i + 1); setS((x) => (x ? { ...x, done_today: x.done_today + (outcome === "sent" ? 1 : 0), invites_today: x.invites_today + (outcome === "sent" && cur.kind === "invite" ? 1 : 0) } : x)); } else await load();
    } catch (e) { setNote(errMsg(e, "Not saved. Try again.")); } finally { setBusy(false); }
  }, [cur, busy, url, i, s, load]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Enter" && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); void mark("sent"); } };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [mark]);
  const openLabel = !cur ? "" : cur.kind === "email" ? "Open email" : cur.kind === "inmail" ? "Open in Sales Navigator and copy" : cur.linkedin_url ? (cur.text && cur.kind !== "task" ? "Open profile and copy" : "Open profile") : (cur.text && cur.kind !== "task" ? "Find on LinkedIn and copy" : "Find on LinkedIn");
  return (
    <div style={{ ...box, borderColor: "#0a66c2" }} data-testid="li-session">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <strong>LinkedIn session</strong>
        {s && <span style={muted}>{s.done_today} of {s.daily_limit} today · {s.invites_today} of {s.invites_daily_limit} invitations today · {s.invites_this_week} of {s.weekly_invite_limit} this week</span>}
        <button type="button" style={btn} onClick={onClose}>Close</button>
      </div>
      {!s ? <p style={muted}>Loading...</p> : !s.open ? <p style={{ fontSize: 13 }}>Sessions run {s.hours}. Come back then.</p>
        : !s.sequences ? <p style={{ fontSize: 13 }}>Start a sequence and join its team first.</p>
        : !cur ? <p style={{ fontSize: 13 }}>{s.done_today >= s.daily_limit ? "That's today's limit. Well done." : "Nobody is due right now. Tick accepted invitations and replies below to move people on."}</p> : (
        <div style={{ marginTop: 8 }}>
          <div style={muted}>{cur.sequence} · {LABEL[cur.kind]} · {i + 1} of {s.items.length} loaded</div>
          <div style={{ fontWeight: 700, fontSize: 18, marginTop: 4 }}>{cur.name}</div>
          <div style={muted}>{[cur.job_title, cur.company_name].filter(Boolean).join(" · ")}</div>
          {cur.subject ? <input aria-label="Subject" readOnly style={{ ...input, marginTop: 8 }} value={cur.subject} /> : null}
          {cur.text ? <textarea aria-label="Wording" readOnly rows={cur.kind === "invite" ? 3 : 5} style={{ ...input, marginTop: 8, fontFamily: "inherit" }} value={cur.text} /> : null}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8, alignItems: "center" }}>
            <button type="button" style={primary} onClick={() => void open()}>{openLabel}</button>
            {!cur.linkedin_url && cur.kind !== "email" && cur.kind !== "inmail" && <input aria-label="Profile link" placeholder="Profile link (linkedin.com/in/...)" style={{ ...input, width: 260 }} value={url} onChange={(e) => setUrl(e.target.value)} />}
          </div>
          {note && <p role="status" style={{ ...muted, margin: "6px 0" }}>{note}</p>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
            <button type="button" style={{ ...primary, background: "#15803d", borderColor: "#15803d" }} disabled={busy} onClick={() => void mark("sent")}>{DONE[cur.kind] ?? "Done"} (Enter)</button>
            <button type="button" style={btn} disabled={busy} onClick={() => void mark("replied")}>They replied</button>
            <button type="button" style={btn} disabled={busy} onClick={() => void mark("not_found")}>Not found</button>
            <button type="button" style={btn} disabled={busy} onClick={() => void mark("skipped")}>Skip</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Waiting({ reload }: { reload: number }) {
  const [rows, setRows] = useState<Pending[] | null>(null);
  const load = useCallback(() => { api.get(`${BASE}/pending-accepts`).then((r) => setRows(unwrap<Pending[]>(r) ?? [])).catch(() => setRows([])); }, []);
  useEffect(() => { load(); }, [load, reload]);
  if (!rows?.length) return null;
  const acc = rows.filter((r) => r.waiting_for !== "reply"), rep = rows.filter((r) => r.waiting_for === "reply");
  const list = (title: string, help: string, items: Pending[], label: string, path: (r: Pending) => string, testid: string) => items.length ? (
    <div style={box} data-testid={testid}>
      <strong>{title} ({items.length})</strong>
      <p style={{ ...muted, margin: "4px 0 8px" }}>{help}</p>
      {items.slice(0, 50).map((r) => (
        <div key={r.enrollment_id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "4px 0", borderTop: "1px solid var(--ui-border)", flexWrap: "wrap" }}>
          <span style={{ flex: "1 1 200px", fontSize: 13 }}><strong>{r.name}</strong> <span style={muted}>{r.company ?? ""} · {r.sequence}</span></span>
          {r.linkedin_url && <a href={r.linkedin_url} target="_blank" rel="noopener noreferrer" style={btn}>Profile</a>}
          <button type="button" style={primary} onClick={() => { void api.post(path(r), {}).then(load); }}>{label}</button>
        </div>
      ))}
    </div>
  ) : null;
  return (
    <>
      {list("Waiting to accept", "Check My Network > Manage invitations > Sent on LinkedIn and tick the ones that accepted. Their Yes path starts straight away.", acc, "Accepted", (r) => `${BASE}/pending-accepts/${r.enrollment_id}`, "li-pending")}
      {list("Waiting for a reply", "Tick the ones who answered on LinkedIn. Their \"If they replied\" takes Yes.", rep, "They replied", (r) => `${BASE}/enrollments/${r.enrollment_id}/replied`, "li-replies")}
    </>
  );
}

/** BF_PORTAL_LI_CONNECTIONS_v1 - LinkedIn's Connections.csv (Settings > Data privacy > Get a copy of your data >
 *  Connections): a few note lines, then First Name, Last Name, URL, Email Address, Company, Position, Connected On. */
export function parseConnectionsCsv(text: string): Array<Record<string, string>> {
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true; else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const h = rows.findIndex((r) => r.some((c) => c.trim().toLowerCase() === "first name"));
  if (h < 0) return [];
  const head = rows[h]!.map((c) => c.trim().toLowerCase());
  const col = (name: string) => head.indexOf(name);
  const f = { first: col("first name"), last: col("last name"), url: col("url"), email: col("email address"), company: col("company"), position: col("position"), on: col("connected on") };
  const at = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  return rows.slice(h + 1).filter((r) => r.some((c) => c.trim())).map((r) => ({
    first_name: at(r, f.first), last_name: at(r, f.last), url: at(r, f.url), email: at(r, f.email), company: at(r, f.company), position: at(r, f.position), connected_on: at(r, f.on),
  }));
}
function ImportConnections({ sequences, onDone }: { sequences: Sequence[]; onDone: () => void }) {
  const [seq, setSeq] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => { api.get(`${BASE}/connections/count`).then((r) => setCount(unwrap<{ count: number }>(r)?.count ?? 0)).catch(() => setCount(null)); }, [busy]);
  const run = async (file: File) => {
    const rows = parseConnectionsCsv(await file.text());
    if (!rows.length) { setMsg("That isn't LinkedIn's Connections.csv (no First Name column)."); return; }
    setBusy(true);
    const tot = { added: 0, updated: 0, skipped: 0, enrolled: 0 };
    try {
      for (let i = 0; i < rows.length; i += 500) {
        setMsg(`Importing ${Math.min(i + 500, rows.length)} of ${rows.length}...`);
        const r = unwrap<{ added: number; updated: number; skipped: number; enrolled: number }>(await api.post(`${BASE}/connections/import`, { rows: rows.slice(i, i + 500), ...(seq ? { sequence_id: seq } : {}) }));
        tot.added += r.added ?? 0; tot.updated += r.updated ?? 0; tot.skipped += r.skipped ?? 0; tot.enrolled += r.enrolled ?? 0;
      }
      setMsg(`Done: ${tot.added} new contacts, ${tot.updated} already in the CRM${tot.skipped ? `, ${tot.skipped} skipped (no link or email)` : ""}${seq ? `. ${tot.enrolled} added to the sequence` : ""}.`);
      onDone();
    } catch (e) { setMsg(errMsg(e, "The import stopped. Run it again: people already imported are matched, not added twice.")); }
    finally { setBusy(false); }
  };
  return (
    <div style={box} data-testid="li-import-connections">
      <strong>Import my LinkedIn connections</strong>{count !== null && <span style={muted}> · {count} imported so far</span>}
      <p style={{ ...muted, margin: "4px 0 8px" }}>On LinkedIn: Me &gt; Settings &gt; Data privacy &gt; Get a copy of your data &gt; Connections. LinkedIn emails you a file within about 10 minutes; choose Connections.csv here. They're added to the Insurance CRM as your connections (tagged linkedin_connection) and only ever come up in your own sessions.</p>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <select aria-label="Add them to" style={{ ...input, width: "auto" }} value={seq} onChange={(e) => setSeq(e.target.value)}>
          <option value="">Just add them to the CRM</option>
          {sequences.map((s) => <option key={s.id} value={s.id}>Also add to {s.name}</option>)}
        </select>
        <input aria-label="Connections file" type="file" accept=".csv,text/csv" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void run(f); e.target.value = ""; }} />
      </div>
      {msg && <p role="status" style={{ ...muted, margin: "6px 0 0" }}>{msg}</p>}
    </div>
  );
}

/** BF_PORTAL_LI_TODAY_v1 - what the autopilot did for you today, so it is plain that LinkedIn is working. */
const KIND_WORD: Record<string, string> = { visit: "profile visits", follow: "follows", invite: "invitations", message: "messages", video: "video messages", inmail: "InMails" };
export function todayText(t: { done_today: number; daily_limit: number; invites_today: number; invites_daily_limit: number; kinds: Record<string, number>; lined_up_for_invite: number }): string {
  const parts = Object.entries(t.kinds ?? {}).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${KIND_WORD[k] ?? k}`);
  return `Today: ${t.done_today} of ${t.daily_limit} steps done${parts.length ? ` (${parts.join(", ")})` : ""} · ${t.invites_today} of ${t.invites_daily_limit} invitations`
    + (t.lined_up_for_invite ? ` · ${t.lined_up_for_invite} people visited and waiting for their invitation` : "");
}
function TodayLine() {
  const [t, setT] = useState<Parameters<typeof todayText>[0] | null>(null);
  useEffect(() => {
    let live = true;
    const go = async () => { try { const r = unwrap<Parameters<typeof todayText>[0]>(await api.get(`${BASE}/today`)); if (live && r && typeof r.done_today === "number") setT(r); } catch { /* older server: no line */ } };
    void go();
    const id = setInterval(go, 120_000);
    return () => { live = false; clearInterval(id); };
  }, []);
  if (!t) return null;
  return <span data-testid="li-today" style={{ ...muted, flexBasis: "100%" }}>{todayText(t)}</span>;
}

/** BF_PORTAL_LI_MY_LIMITS_v1 - each person's own invitations and steps a day (Andrew's new account: 10), and their
 *  name for {my_name} and the Team column. */
function MyLimits({ onSaved }: { onSaved: () => void }) {
  const auth = useContext(AuthContext);
  const u = auth?.user as { name?: string; first_name?: string; last_name?: string } | null | undefined;
  const myName = u?.name || [u?.first_name, u?.last_name].filter(Boolean).join(" ") || "";
  const [lim, setLim] = useState<{ invites_per_day: number; actions_per_day: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    const go = async () => {
      try {
        const r = unwrap<{ name: string | null; invites_per_day: number; actions_per_day: number }>(myName ? await api.put(`${BASE}/me`, { name: myName }) : await api.get(`${BASE}/me`));
        setLim({ invites_per_day: r?.invites_per_day ?? 20, actions_per_day: r?.actions_per_day ?? 40 });
        if (myName && r?.name === myName) onSaved();
      } catch { setLim({ invites_per_day: 20, actions_per_day: 40 }); }
    };
    void go();
  }, [myName]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!lim) return null;
  const save = async (patch: Partial<{ invites_per_day: number; actions_per_day: number }>) => {
    setLim({ ...lim, ...patch });
    try { await api.put(`${BASE}/me`, patch); setNote("Saved"); setTimeout(() => setNote(null), 1500); } catch (e) { setNote(errMsg(e, "Not saved")); }
  };
  return (
    <span style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, flexWrap: "wrap" }} data-testid="li-my-limits">
      <span style={muted}>My limits:</span>
      <input aria-label="My invitations a day" type="number" min={0} max={50} style={{ ...input, width: 56, padding: "2px 6px" }} value={lim.invites_per_day}
        onChange={(e) => void save({ invites_per_day: Math.max(0, Math.min(50, Number(e.target.value) || 0)) }) /* BI_PORTAL_LI_HIGHER_LIMITS_v1 */} />
      <span style={muted}>invitations,</span>
      <input aria-label="My steps a day" type="number" min={1} max={100} style={{ ...input, width: 56, padding: "2px 6px" }} value={lim.actions_per_day}
        onChange={(e) => void save({ actions_per_day: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })} />
      <span style={muted}>steps a day</span>
      {note && <span role="status" style={muted}>{note}</span>}
      <TodayLine />
    </span>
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
  const setCap = async (s: Sequence, v: string) => {
    const val = v.trim() === "" ? null : Math.max(0, Math.min(50, Number(v) || 0));
    if ((s.invites_per_day ?? null) === val) return;
    try { await api.patch(`${BASE}/sequences/${s.id}`, { invites_per_day: val }); setMsg(`${s.name}: ${val === null ? "no limit of its own" : `${val} invitations a day each`}.`); load(); } catch (e) { setMsg(errMsg(e, "Could not change that.")); }
  };
  const addPeople = async (s: Sequence, audience: "lenders" | "no_email" | "connections") => {
    try { const r = unwrap<{ added: number }>(await api.post(`${BASE}/sequences/${s.id}/enroll`, { audience, limit: audience === "connections" ? 5000 : 500 })); setMsg(`Added ${r.added} ${audience === "connections" ? "of your connections" : audience === "no_email" ? "lenders and banks with no email" : "lenders and banks"} to ${s.name}.`); load(); }
    catch (e) { setMsg(errMsg(e, "Could not add people.")); }
  };
  const setFlag = async (s: Sequence, patch: { autopilot?: boolean; after_email?: boolean }) => {
    try { await api.put(`/api/v1/bi/unipile/sequences/${s.id}`, patch); setMsg(patch.autopilot !== undefined ? `${s.name}: ${patch.autopilot ? "LinkedIn steps now run by themselves through Unipile (email and task steps stay with you)." : "back to doing the steps yourself."}` : `${s.name}: ${patch.after_email ? "people whose email flow ends without a click, reply or booking move here." : "no longer takes people from the email flow."}`); load(); }
    catch (e) { setMsg(errMsg(e, "Could not change that.")); }
  };
  const team = async (s: Sequence, join: boolean) => { try { await api.post(`${BASE}/sequences/${s.id}/team`, { join }); load(); } catch (e) { setMsg(errMsg(e, "Could not change the team.")); } };
  return (
    <section data-testid="linkedin-sequences">
      <div style={{ ...box, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <strong style={{ fontSize: 15 }}>LinkedIn sequences</strong>
        <span style={muted}>Monday to Friday, 9 am to 4 pm</span>
        <MyLimits onSaved={() => load()} />
        <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <button type="button" style={primary} onClick={() => { setRunning(true); setEdit(null); }}>Start session</button>
          <button type="button" style={btn} onClick={() => setEdit("new")}>New sequence</button>
        </span>
      </div>
      {msg && <p role="status" style={{ ...muted, margin: "0 0 8px" }}>{msg}</p>}
      {running && <Runner onClose={() => { setRunning(false); load(); }} />}
      {edit && <Editor seq={edit === "new" ? null : edit} onDone={(saved) => { setEdit(null); if (saved) load(); }} />}
      {list && list.length > 0 && (
        <div style={{ ...box }}>
          <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
            <thead><tr style={{ textAlign: "left", ...muted }}>
              <th>Sequence</th><th>Status</th><th>Team</th><th>People</th><th>Invitations sent</th><th>Accepted</th><th>Messages sent</th><th>Replied</th><th title="Steps done in this sequence today, all senders: profile visits, invitations and messages">Steps today</th>
            </tr></thead>
            {/* BF_PORTAL_UI_REVIEW_v1 (Todd 2026-12-20) - the buttons sit on their own line under each sequence, so the table fits an iPad without scrolling sideways. */}
            <tbody>{list.map((s) => (<Fragment key={s.id}>
              <tr style={{ borderTop: "1px solid var(--ui-border)" }}>
                <td style={{ padding: "6px 4px", fontWeight: 600 }}>{s.name}
                  <div style={muted}>{Object.keys(s.graph?.nodes ?? {}).length} steps{s.search_url ? <> · <a href={s.search_url} target="_blank" rel="noopener noreferrer">Sales Navigator search</a></> : null}</div>
                </td>
                <td>{s.status === "active" ? "Running" : "Paused"}
                  {/* BF_PORTAL_UNIPILE_v1 */}
                  <label style={{ ...muted, display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" aria-label={`${s.name} runs by itself`} checked={!!s.autopilot} onChange={(e) => void setFlag(s, { autopilot: e.target.checked })} /> Runs by itself</label>
                  {!s.connected_only && <label title="When someone finishes the email flow without engaging, they move to this LinkedIn sequence. Only one sequence can take them." style={{ ...muted, display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" aria-label={`${s.name} after email`} checked={!!s.after_email} onChange={(e) => void setFlag(s, { after_email: e.target.checked })} /> Gets people whose emails finished</label>}
                </td>
                <td>{(s.team ?? []).map((t) => t.name ?? "Staff").join(", ") || "-"}</td>
                <td>{s.enrolled}{s.from_search ? <div style={muted}>{s.from_search} from search</div> : null}</td>
                <td>{s.invites_sent}</td>
                <td>{s.accepted} ({s.acceptance_rate}%)</td>
                <td>{s.messages_sent}</td>
                <td>{s.replied}</td>
                <td>{s.today}</td>
              </tr>
              <tr>
                <td colSpan={9} style={{ padding: "2px 4px 10px" }}><div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                  <button type="button" style={btn} onClick={() => void setStatus(s, s.status === "active" ? "paused" : "active")}>{s.status === "active" ? "Pause" : "Start"}</button>{" "}
                  <button type="button" style={btn} onClick={() => setEdit(s)}>Edit</button>{" "}
                  <button type="button" style={btn} onClick={() => void team(s, true)}>Join team</button>{" "}
                  <button type="button" style={btn} onClick={() => void team(s, false)}>Leave team</button>{" "}
                  {s.connected_only ? (
                    <button type="button" style={btn} onClick={() => void addPeople(s, "connections")}>Add my connections</button>
                  ) : (<>
                    <button type="button" style={btn} onClick={() => void addPeople(s, "lenders")} title="Adds up to 500 lenders and banks from the CRM who have no email address. People with an email get the email flow instead.">Add lenders and banks (no email)</button>{" "}

                    <label style={{ ...muted, display: "inline-flex", gap: 4, alignItems: "center" }}>Invitations a day
                      <input aria-label={`Invitations a day for ${s.name}`} type="number" min={0} max={50} placeholder="any" defaultValue={s.invites_per_day ?? ""} style={{ ...input, width: 56, padding: "2px 6px" }}
                        onBlur={(e) => void setCap(s, e.target.value)} />
                    </label>
                  </>)}
                </div></td>
              </tr>
            </Fragment>))}</tbody>
          </table>
        </div>
      )}
      {list && list.length === 0 && !edit && <p style={{ ...muted, margin: "0 0 12px" }}>No sequences yet. Click New sequence: the flow and wording are filled in for you to change.</p>}
      <LinkedInAutopilot sequences={list ?? []} />
      <ImportConnections sequences={(list ?? []).filter((s) => s.connected_only)} onDone={load} />
      <Waiting reload={tick} />
    </section>
  );
}
