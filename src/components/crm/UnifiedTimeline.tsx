// BF_PORTAL_UNIFIED_TIMELINE_v1 - single chronological activity feed for a
// contact. Merges notes/tasks/meetings (crmApi.timeline) with rich emails
// (expandable body + read status) and calls (audio playback + transcript),
// newest-first. Replaces the old stacked ActivityTimeline + bottom
// ContactEmailFeed/ContactCallFeed sections.
import { cancelScheduledEmail } from "./ScheduledEmails"; // BF_PORTAL_SCHEDULED_EMAIL_CANCEL_v1
import O365ComposeModal from "@/components/communications/O365ComposeModal"; // BF_PORTAL_TIMELINE_EMAIL_REPLY_v1
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { crmApi, type Scope, type TimelineItem } from "@/api/crm";
import { api } from "@/api";
// BF_PORTAL_v789_AUTHED_MEDIA - recordings load with the Authorization header when played (blob: URL),
// instead of an <audio> src carrying ?token=<staff JWT>.
import { AuthedAudio } from "@/components/media/AuthedMedia";
import TranscriptSearch from "@/components/crm/TranscriptSearch"; // CALL_TRANSCRIPT_SEARCH_v1
import ContractTimelineLink from "@/features/activeContracts/ContractTimelineLink"; // BF_PORTAL_v864_ACTIVE_CONTRACTS
import { TimelineField } from "@/components/crm/ActivityTimeline"; // BF_PORTAL_TIMELINE_JOIN_BUTTON_v1 - Teams links as a Join button, not a raw URL

type EmailRow = {
  id: string;
  subject?: string | null;
  body_html?: string | null;
  from_address?: string | null;
  to_addresses?: string[] | null;
  opened_at?: string | null;
  created_at?: string | null;
  // BF_PORTAL_EMAIL_OPEN_DETAIL_v1
  open_count?: number | null;
  opens?: Array<{ opened_at: string }> | null;
  // BF_PORTAL_SCHEDULED_EMAIL_CANCEL_v1 - a scheduled email still waiting to go out.
  scheduled_email_id?: string | null;
  scheduled_for?: string | null;
  schedule_status?: string | null;
};

type CallRow = {
  conference_id: string;
  direction?: string | null;
  started_at?: string | null;
  created_at?: string | null;
  recording_url?: string | null;
  recording_duration_sec?: number | null;
  transcript_text?: string | null;
  transcript_summary?: string | null;
};

// BF_PORTAL_TIMELINE_KINDS_v1 - voicemail and sms were emitted by the server but had
// no place in this union, so they were dropped on the floor.
// BF_PORTAL_TIMELINE_EVERY_CHANNEL_v359 - marketing email + engagement, logged calls,
// portal/client messages, talk-to-a-human and ad attribution were sent by the server
// and discarded here.
type Kind = "note" | "task" | "call" | "email" | "meeting" | "voicemail" | "sms"
  | "message" | "call_logged" | "email_activity" | "system" | "automation" | "contract"; // BF_PORTAL_v864_ACTIVE_CONTRACTS
// BF_PORTAL_v786_CRM_FIXES - 'automation' (workflow step) items.
// BF_PORTAL_v787_BUILDER_FIXES - no 'recording' items: the call card already plays each recording
// through the media proxy, and the timeline copy (a raw Twilio URL) duplicated it and could not play.
// The server sends automation steps as kind 'system' titled "Automation: ..."; they render as automation.
type ItemKind = "note" | "task" | "meeting" | "voicemail" | "sms" | "message" | "call_logged" | "email_activity" | "system" | "automation" | "contract";
export const ITEM_KINDS: ReadonlySet<string> = new Set<ItemKind>(["note", "task", "meeting", "voicemail", "sms", "message", "call_logged", "email_activity", "system", "automation", "contract"]);
const KIND_LABEL: Partial<Record<Kind, string>> = { call_logged: "call (logged)", email_activity: "email", message: "message", system: "system", automation: "automation", contract: "contract" };

/** An automation step: kind 'automation', or the server's kind 'system' titled "Automation: ...". */
export function isAutomationItem(t: Pick<TimelineItem, "kind" | "title">): boolean {
  return t.kind === "automation" || (t.kind === "system" && /^Automation:/i.test((t.title ?? "").trim()));
}
// Filter tabs group related kinds.
const groupOf = (k: Kind): Kind =>
  k === "email_activity" ? "email"
    : k === "call_logged" || k === "voicemail" ? "call"
    : k === "sms" ? "message"
    : k;
type FilterTab = "all" | Kind;

type Entry =
  | { kind: ItemKind; id: string; ts: number; item: TimelineItem }
  | { kind: "email"; id: string; ts: number; email: EmailRow }
  | { kind: "call"; id: string; ts: number; call: CallRow };

const tsOf = (s?: string | null): number => {
  if (!s) return 0;
  const n = Date.parse(s);
  return Number.isNaN(n) ? 0 : n;
};

export function UnifiedTimeline({ contactId, scope, refreshKey }: {
  contactId: string; scope: Scope; refreshKey?: number;
}): JSX.Element {
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [emails, setEmails] = useState<EmailRow[]>([]);
  const [calls, setCalls] = useState<CallRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  // BF_PORTAL_v789_HOOK_DEPS - depend on the scope's fields, not the object (callers pass a new one each render).
  const { kind: scopeKind, id: scopeId } = scope;
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErr(null);
    (async () => {
      const [tl, em, ca] = await Promise.all([
        crmApi.timeline({ kind: scopeKind, id: scopeId }).then((r) => (Array.isArray(r) ? r : [])).catch(() => [] as TimelineItem[]),
        api.get<{ items?: EmailRow[] }>(`/api/crm/contacts/${encodeURIComponent(contactId)}/emails`).then((r) => r?.items ?? []).catch(() => [] as EmailRow[]),
        api.get<{ items?: CallRow[] }>(`/api/crm/contacts/${encodeURIComponent(contactId)}/calls`).then((r) => r?.items ?? []).catch(() => [] as CallRow[]),
      ]);
      if (cancelled) return;
      setTimeline(tl);
      setEmails(em);
      setCalls(ca);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [contactId, scopeKind, scopeId, refreshKey, reload]);

  const entries = useMemo<Entry[]>(() => {
    const out: Entry[] = [];
    for (const t of timeline) {
      // 'call'/'email' stay excluded here because they are fetched from their own
      // endpoints below; including them would double-render every call and email.
      if (ITEM_KINDS.has(t.kind)) {
        out.push({ kind: isAutomationItem(t) ? "automation" : t.kind as ItemKind, id: t.id, ts: tsOf(t.ts), item: t });
      }
    }
    for (const e of emails) out.push({ kind: "email", id: e.id, ts: tsOf(e.created_at), email: e });
    for (const c of calls) out.push({ kind: "call", id: c.conference_id, ts: tsOf(c.started_at ?? c.created_at), call: c });
    out.sort((a, b) => b.ts - a.ts);
    return out;
  }, [timeline, emails, calls]);

  const filtered = filter === "all" ? entries : entries.filter((e) => groupOf(e.kind) === filter);

  // BF_PORTAL_ACTIVITY_PREVIEWS_v1 (Todd 2026-12-01) - one-line AI summaries for emails, notes, meetings, logged calls,
  // recordings and voicemails, so the history can be skimmed. Asked for once per load; kept server-side.
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const previewItems = useMemo(() => entries.flatMap((e) => {
    if (e.kind === "email") return [{ kind: "email", id: e.email.id }];
    if (e.kind === "call") return [];
    if (PREVIEW_KINDS.has(e.item.kind)) return [{ kind: e.item.kind, id: e.item.id }];
    return [];
  }).filter((x) => x.id && !String(x.id).startsWith("opened-")).slice(0, 60), [entries]);
  const previewKey = previewItems.map((x) => `${x.kind}:${x.id}`).join(",");
  useEffect(() => {
    if (!previewItems.length) return;
    let cancelled = false;
    api.post<{ data?: Record<string, string> }>("/api/crm/activity-previews", { items: previewItems })
      .then((r) => { if (!cancelled) setPreviews(r?.data ?? {}); })
      .catch(() => { /* previews are a convenience; the timeline works without them */ });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey]);
  const previewFor = (entry: Entry): string | null => {
    const key = entry.kind === "email" ? `email:${entry.email.id}` : entry.kind === "call" ? "" : `${entry.item.kind}:${entry.item.id}`;
    const p = key ? previews[key] : undefined;
    if (!p) return null;
    // A short note is its own preview; do not print it twice.
    if (entry.kind !== "email" && entry.kind !== "call" && String(entry.item.body ?? "").replace(/\s+/g, " ").trim() === p) return null;
    return p;
  };

  return (
    <div style={container}>
      <div style={tabsRow}>
        <Tab id="all" label="All activities" current={filter} onClick={setFilter} />
        <Tab id="note" label="Notes" current={filter} onClick={setFilter} />
        <Tab id="email" label="Emails" current={filter} onClick={setFilter} />
        <Tab id="call" label="Calls" current={filter} onClick={setFilter} />
        <Tab id="task" label="Tasks" current={filter} onClick={setFilter} />
        <Tab id="meeting" label="Meetings" current={filter} onClick={setFilter} />
        <Tab id="message" label="Messages" current={filter} onClick={setFilter} />
        <Tab id="contract" label="Contracts" current={filter} onClick={setFilter} />{/* BF_PORTAL_v864_ACTIVE_CONTRACTS */}
      </div>

      {loading && <div style={empty}>Loading...</div>}
      {err && <div style={{ ...empty, color: "var(--ui-text-danger)" }}>{err}</div>}
      {!loading && !err && filtered.length === 0 && <div style={empty}>No activity yet.</div>}

      {filtered.map((entry) => {
        const key = `${entry.kind}-${entry.id}`;
        const isOpen = openId === key;
        return (
          <article key={key} style={card}>
            <header style={cardHeader}>
              <span style={kindBadge(entry.kind)}>{KIND_LABEL[entry.kind] ?? entry.kind}</span>
              <time style={tsStyle}>{entry.ts ? new Date(entry.ts).toLocaleString() : ""}</time>
            </header>
            {previewFor(entry) && <div data-testid="timeline-preview" style={previewStyle}>{previewFor(entry)}</div>}

            {entry.kind === "automation" && (
              <div data-testid="timeline-automation" style={{ color: "var(--ui-text)", display: "flex", alignItems: "center", gap: 6 }}>
                <AutomationIcon />
                <span>{automationLine(entry.item)}</span>
              </div>
            )}

            {entry.kind !== "email" && entry.kind !== "call" && entry.kind !== "automation" && (
              <>
                {entry.item.title && <div style={{ fontWeight: 500, color: "var(--ui-text)" }}>{entry.item.title}</div>}
                {entry.item.body && <TimelineField text={entry.item.body} />}
                {entry.item.extra && (entry.kind === "contract" ? <ContractTimelineLink contractId={entry.item.extra} /> : <TimelineField text={entry.item.extra} muted />)}
              </>
            )}

            {entry.kind === "email" && (
              <EmailCard scope={scope} email={entry.email} isOpen={isOpen} onToggle={() => setOpenId(isOpen ? null : key)} onChanged={() => setReload((n) => n + 1)} />
            )}

            {entry.kind === "call" && (
              <CallCard call={entry.call} isOpen={isOpen} onToggle={() => setOpenId(isOpen ? null : key)} />
            )}
          </article>
        );
      })}
    </div>
  );
}

/** BF_PORTAL_TIMELINE_EMAIL_REPLY_v1 - who a reply goes to: the sender, or for an email we sent, its first outside recipient. */
export function replyAddress(email: Pick<EmailRow, "from_address" | "to_addresses">): string {
  const ours = (a?: string | null) => !a || /@boreal\.(financial|insure)$/i.test(a.trim());
  const from = (email.from_address ?? "").trim();
  if (from && !ours(from)) return from;
  return (email.to_addresses ?? []).map((a) => a.trim()).find((a) => a && !ours(a)) ?? (email.to_addresses?.[0] ?? from);
}

export function replySubject(subject?: string | null): string {
  const s = (subject ?? "").trim();
  return /^re:/i.test(s) ? s : `Re: ${s}`.trim();
}

function EmailCard({ scope, email, isOpen, onToggle, onChanged }: { scope: Scope; email: EmailRow; isOpen: boolean; onToggle: () => void; onChanged?: () => void }) {
  const [replying, setReplying] = useState(false);
  const waiting = email.schedule_status === "pending" || email.schedule_status === "sending";
  const failed = email.schedule_status === "failed";
  const at = email.scheduled_for ? new Date(email.scheduled_for).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  const cancel = async () => {
    if (!email.scheduled_email_id || !window.confirm(`Cancel "${email.subject || "(no subject)"}"? It will not be sent.`)) return;
    try { await cancelScheduledEmail(email.scheduled_email_id); onChanged?.(); } catch { window.alert("Could not cancel it. It may already be going out."); }
  };
  if (waiting || failed) {
    return (
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline", flexWrap: "wrap" }} data-testid="email-scheduled">
        <span style={{ fontWeight: 600, color: "var(--ui-text)", fontSize: 14 }}>{email.subject || "(no subject)"}</span>
        <span style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, color: failed ? "var(--ui-text-danger, #b91c1c)" : "var(--ui-text-muted)" }}>
          {failed ? "Not sent (scheduled send failed)" : `Scheduled for ${at}`}
          {email.schedule_status === "pending" && email.scheduled_email_id && (
            <button type="button" onClick={() => void cancel()} style={{ border: "1px solid var(--ui-border)", borderRadius: 6, padding: "2px 8px", background: "transparent", color: "var(--ui-text)", cursor: "pointer", fontSize: 12 }}>Cancel</button>
          )}
        </span>
      </div>
    );
  }
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        style={{ width: "100%", textAlign: "left", background: "transparent", border: "none", cursor: "pointer", padding: 0, display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}
      >
        <span style={{ fontWeight: 600, color: "var(--ui-text)", fontSize: 14 }}>{email.subject || "(no subject)"}</span>
        <span style={{ fontSize: 12, color: ((email.open_count ?? 0) > 0 || email.opened_at) ? "var(--ui-text-success)" : "var(--ui-text-muted)", /* BF_PORTAL_v789_CONTRAST */ whiteSpace: "nowrap" }}>
          {(email.open_count ?? 0) > 0
            ? `Opened${(email.open_count ?? 0) > 1 ? ` ${email.open_count}x` : ""}`
            : email.opened_at ? "Opened" : "Sent"}
        </span>
      </button>
      {isOpen && (
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 12, color: "var(--ui-text-muted)", marginBottom: 6 }}>
            From {email.from_address || "-"} * To {(email.to_addresses ?? []).join(", ") || "-"}
            {(() => {
              // BF_PORTAL_EMAIL_OPEN_DETAIL_v1: count + each open's date/time.
              const list = (email.opens && email.opens.length > 0)
                ? email.opens
                : (email.opened_at ? [{ opened_at: email.opened_at }] : []);
              if (list.length === 0) return null;
              const n = email.open_count ?? list.length;
              return (
                <div style={{ marginTop: 4 }}>
                  Opened {n} time{n === 1 ? "" : "s"}:
                  {list.map((o, i) => (
                    <span key={i} style={{ display: "block", marginLeft: 8 }}>
                      {new Date(o.opened_at).toLocaleString()}
                    </span>
                  ))}
                </div>
              );
            })()}
          </div>
          <iframe
            title={`email-${email.id}`}
            sandbox=""
            srcDoc={email.body_html ?? "<p>(no content)</p>"}
            style={{ width: "100%", minHeight: 200, border: "1px solid var(--ui-border)", borderRadius: 6, background: "var(--ui-surface-strong)" }}
          />
          <button type="button" data-testid="email-reply" onClick={() => setReplying(true)}
            style={{ marginTop: 8, border: "1px solid var(--ui-border)", borderRadius: 6, padding: "6px 14px", background: "var(--ui-accent-blue)", color: "#fff", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>
            Reply
          </button>
        </div>
      )}
      {replying && (
        <O365ComposeModal logScope={scope} open initialTo={replyAddress(email)} initialSubject={replySubject(email.subject)}
          initialBody={`<p></p><p></p><hr/><p style="color:#666">On ${email.created_at ? new Date(email.created_at).toLocaleString() : ""}, ${email.from_address ?? ""} wrote:</p><blockquote>${email.body_html ?? ""}</blockquote>`}
          onClose={() => setReplying(false)} onSent={() => { setReplying(false); onChanged?.(); }} />
      )}
    </div>
  );
}

function CallCard({ call, isOpen, onToggle }: { call: CallRow; isOpen: boolean; onToggle: () => void }) {
  const fmtDur = (s?: number | null) => {
    if (!s || s <= 0) return "";
    const m = Math.floor(s / 60); const sec = s % 60;
    return ` * ${m}:${String(sec).padStart(2, "0")}`;
  };
  const hasTranscript = Boolean(call.transcript_summary || call.transcript_text);
  return (
    <div>
      <div style={{ fontSize: 14, color: "var(--ui-text)", textTransform: "capitalize" }}>
        {call.direction || "call"}{fmtDur(call.recording_duration_sec)}
      </div>
      {call.recording_url ? (
        <AuthedAudio path={`/api/communications/recordings/by-conference/${encodeURIComponent(call.conference_id)}/media`} style={{ marginTop: 8 }} />
      ) : (
        <div style={{ fontSize: 12, color: "var(--ui-text-muted)", marginTop: 6 }}>No recording.</div>
      )}
      {hasTranscript && (
        <button type="button" onClick={onToggle} style={{ marginTop: 6, background: "transparent", border: "none", color: "var(--ui-accent-blue)", fontSize: 13, cursor: "pointer", padding: 0 }}>
          {isOpen ? "Hide transcript" : "Show transcript"}
        </button>
      )}
      {isOpen && hasTranscript && (
        <TranscriptSearch summary={call.transcript_summary} text={call.transcript_text} />
      )}
    </div>
  );
}

/** "Automation: <workflow name> - <step>" for an automation timeline item. */
export function automationLine(item: Pick<TimelineItem, "title" | "body" | "workflow_name" | "step">): string {
  const title = (item.title || "").trim();
  if (!item.workflow_name && /^Automation:/i.test(title)) return title;
  const name = (item.workflow_name || item.title || "Workflow").trim();
  const step = (item.step || item.body || "").trim();
  return "Automation: " + name + (step ? " - " + step : "");
}

/** The workflow (lightning bolt) icon automation items carry. */
function AutomationIcon() {
  return (
    <svg data-testid="automation-icon" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-label="Automation" role="img" style={{ flexShrink: 0 }}>
      <path d="M13 2 3 14h9l-1 8 10-12h-9Z" />
    </svg>
  );
}

function Tab({ id, label, current, onClick }: { id: FilterTab; label: string; current: FilterTab; onClick: (v: FilterTab) => void }) {
  const active = current === id;
  return (
    <button
      type="button"
      onClick={() => onClick(id)}
      style={{
        background: "none", border: "none", padding: "8px 0", cursor: "pointer",
        color: active ? "#0091ae" : "var(--ui-text-muted)", fontWeight: active ? 600 : 400,
        borderBottom: active ? "2px solid #0091ae" : "2px solid transparent",
      }}
    >
      {label}
    </button>
  );
}

const container: CSSProperties = { background: "var(--ui-surface-muted)", borderRadius: 6, padding: 16 };
const tabsRow: CSSProperties = { display: "flex", gap: 16, borderBottom: "1px solid var(--ui-border)", marginBottom: 16, flexWrap: "wrap" };
const card: CSSProperties = { background: "var(--ui-surface-strong)", borderRadius: 4, padding: 12, marginBottom: 8, border: "1px solid var(--ui-border-soft)" };
const cardHeader: CSSProperties = { display: "flex", justifyContent: "space-between", marginBottom: 4 };
const tsStyle: CSSProperties = { fontSize: 12, color: "var(--ui-text-muted)" };
const extra: CSSProperties = { fontSize: 12, color: "var(--ui-text-muted)", marginTop: 4 };
const empty: CSSProperties = { padding: 16, textAlign: "center", color: "var(--ui-text-muted)" };

// BF_PORTAL_ACTIVITY_PREVIEWS_v1
const PREVIEW_KINDS: ReadonlySet<string> = new Set(["note", "meeting", "call_logged", "recording", "voicemail"]);
const previewStyle: CSSProperties = { fontSize: 13, color: "var(--ui-text-muted)", fontStyle: "italic", margin: "2px 0 6px" };

function kindBadge(kind: Kind): CSSProperties {
  const palette: Record<Kind, { bg: string; fg: string }> = {
    note: { bg: "#fff8e1", fg: "#5b4900" },
    task: { bg: "#e8eaf6", fg: "#1a237e" },
    call: { bg: "#e3f2fd", fg: "#0d47a1" },
    email: { bg: "#e8f5e9", fg: "#1b5e20" },
    meeting: { bg: "#fce4ec", fg: "#880e4f" },
    voicemail: { bg: "#ede7f6", fg: "#311b92" }, // BF_PORTAL_TIMELINE_KINDS_v1
    sms: { bg: "#e0f7fa", fg: "#006064" },
    message: { bg: "#e0f7fa", fg: "#006064" },
    call_logged: { bg: "#e3f2fd", fg: "#0d47a1" },
    email_activity: { bg: "#e8f5e9", fg: "#1b5e20" },
    system: { bg: "#f3f4f6", fg: "#374151" },
    automation: { bg: "#e0f2f1", fg: "#004d40" },
    contract: { bg: "#dcfce7", fg: "#14532d" }, // BF_PORTAL_v864_ACTIVE_CONTRACTS
  };
  const c = palette[kind];
  return {
    display: "inline-block", padding: "2px 8px", borderRadius: 12,
    fontSize: 11, fontWeight: 600, textTransform: "capitalize",
    background: c.bg, color: c.fg,
  };
}
