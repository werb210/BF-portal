// BF_PORTAL_BLOCK_v625_INBOX_COMPOSE_FULL_v1 — full compose: To/CC/BCC,
// subject, HTML-aware body, file attachments (25 MB total, ≤10 files - BF_PORTAL_BLOCK_v514),
// "Insert app link" button that pastes a portal deep-link into the body,
// signature is auto-appended server-side (v635) so we just show an
// indicator. Server-side /api/o365/mail/send (v634/v645) now passes
// attachments through to Graph as fileAttachment objects.
import { requestFollowUp } from "@/settingsPack/FollowUpPrompt"; // BF_PORTAL_v869_SETTINGS_PACK_TASK_DEFAULTS
import MayaDraftButton from "@/components/communications/MayaDraftButton"; // BF_PORTAL_REPLY_DRAFTS_v1
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { api } from "@/api";
import EmojiPicker from "@/components/communications/EmojiPicker"; // BF_PORTAL_BLOCK_v502
import { sanitizeHtml } from "@/lib/sanitizeHtml"; // BF_PORTAL_HTML_SANITIZE_v1
import { useSnippets, snippetBody } from "@/hooks/useSnippets"; // BF_PORTAL_EMAIL_SNIPPET_v48
import { RecipientAutocomplete } from "./RecipientAutocomplete";
import { confirmAction } from "@/lib/confirmAction";

type MailboxOption = { value: string; label: string };
type AppOption = { id: string; label: string };
type ComposeTemplate = {
  id: string;
  name: string;
  subject?: string | null;
  body_text?: string | null;
  body_html?: string | null;
  category?: string | null;
  is_active?: boolean | null;
};
type CollateralOption = {
  id: string;
  name: string;
  url?: string | null;
  description?: string | null;
  is_active?: boolean | null;
};
type Attachment = { name: string; contentType: string; contentBytes: string; size: number };
type OutlookDraftSummary = { id: string; subject: string; to: string[] };

// BF_PORTAL_BLOCK_v514_LARGE_EMAIL_ATTACHMENTS - BF-Server v513 uploads big files
// through Graph upload sessions, so the old 3 MB per-file cap is gone. 25 MB
// total per email is what most receiving mail servers accept.
const MAX_ATTACH_BYTES = 25 * 1024 * 1024;
const MAX_ATTACH_TOTAL_BYTES = 25 * 1024 * 1024;
const MAX_ATTACH_COUNT = 10;

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const idx = result.indexOf("base64,");
      resolve(idx >= 0 ? result.slice(idx + 7) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function normalizeItems<T extends { id: string }>(value: unknown): T[] {
  const maybeItems = value && typeof value === "object" && "items" in value ? (value as { items?: unknown }).items : value;
  return Array.isArray(maybeItems)
    ? maybeItems.filter((item): item is T => Boolean(item && typeof item === "object" && typeof (item as T).id === "string"))
    : [];
}

function escapeToHtml(s: string): string {
  return (s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br/>");
}

// BF_PORTAL_TEMPLATE_BODY_HTML_v1 -- the Settings > Templates editor is a plain-text
// textarea whose content is stored verbatim in body_html, so newlines collapsed when
// injected as HTML in the composer. Treat a body with no real HTML tags as plain text:
// escape it and convert newlines to <br/>. Genuine HTML bodies pass through unchanged.
function templateBodyToHtml(raw: string): string {
  const s = raw ?? "";
  if (!s) return "";
  const looksLikeHtml = /<(br|p|div|ul|ol|li|a|strong|em|b|i|h[1-6]|span|table)\b/i.test(s);
  return looksLikeHtml ? s : escapeToHtml(s);
}

// BF_PORTAL_BOOKING_BUTTON_SANITIZE_v1 — collapse a mangled/nested "Book a meeting" anchor
// (from the prior double-wrap bug) back to a single clean button whenever a body is loaded
// into the editor (init / reply / edit-sent / draft), so a half-broken body can't carry the
// raw `">Book a meeting` artifact forward.
// BF_PORTAL_BOOKING_BTN_v47 - brand navy, matching BF-Server v70 which emits
// this same button for the {{meeting_link}} token. The two must agree or an
// email can contain two differently coloured "Book a meeting" buttons.
const BOOKING_BTN_STYLE =
  "display:inline-block;margin:4px 0;padding:10px 18px;background:#0B1F3A;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;font-family:Segoe UI,Arial,sans-serif";
function sanitizeBookingHtml(html: string): string {
  if (!html || html.indexOf("Book a meeting") === -1) return html;
  return html.replace(
    /<a href="<a href="([^"]*)"[^>]*>Book a meeting<\/a>"[^>]*>Book a meeting<\/a>/g,
    (_m, url) => `<a href="${url}" style="${BOOKING_BTN_STYLE}">Book a meeting</a>`,
  );
}

const tbSelect: CSSProperties = {
  padding: "3px 6px",
  border: "1px solid var(--ui-border)",
  borderRadius: 4,
  background: "var(--ui-surface-strong)",
  color: "var(--ui-text)",
  cursor: "pointer",
  fontSize: 12,
  lineHeight: 1.2,
};
const tbBtn: CSSProperties = {
  padding: "3px 9px",
  border: "1px solid var(--ui-border)",
  borderRadius: 4,
  background: "var(--ui-surface-strong)",
  cursor: "pointer",
  fontSize: 13,
  lineHeight: 1.2,
};

// BF_PORTAL_v908_COMPOSE_LISTS - the portal's base styles remove list bullets and numbers, so a list made in the
// editor looked like plain lines (the buttons seemed to do nothing). The list gets its own markers and indent, inline
// so they also show in the recipient's email.
export function styleLists(root: HTMLElement | null): void {
  if (!root) return;
  root.querySelectorAll("ul").forEach((ul) => { ul.style.listStyleType = "disc"; ul.style.paddingLeft = "1.5em"; ul.style.margin = "0 0 0.5em"; });
  root.querySelectorAll("ol").forEach((ol) => { ol.style.listStyleType = "decimal"; ol.style.paddingLeft = "1.5em"; ol.style.margin = "0 0 0.5em"; });
}

export default function O365ComposeModal({
  open,
  initialTo = "",
  initialSubject = "",
  initialBody = "",
  initialAttachments = [],
  fromOptions = [],
  defaultFrom = "",
  appOptions = [],
  onClose,
  onSent,
  logScope,
  recipientName,
  onSentMessage,
}: {
  open: boolean;
  initialTo?: string;
  initialSubject?: string;
  initialBody?: string;
  initialAttachments?: Attachment[];
  fromOptions?: MailboxOption[];
  defaultFrom?: string;
  appOptions?: AppOption[];
  onClose: () => void;
  onSent?: () => void;
  logScope?: { kind: "contact" | "company"; id: string }; // BF_PORTAL_BLOCK_v734
  recipientName?: string; // BF_PORTAL_TEMPLATE_FIRSTNAME_v1
  /** BF_PORTAL_BI_SEND_EMAIL_v1 - what was sent, so another silo (BI) can log it on its own record. */
  onSentMessage?: (m: { to: string[]; subject: string; text: string; scheduledFor: string | null }) => void;
}) {
  const [composeTo, setComposeTo] = useState(initialTo);
  const [composeCc, setComposeCc] = useState("");
  const [composeBcc, setComposeBcc] = useState("");
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [composeFrom, setComposeFrom] = useState(defaultFrom);
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");
  // BF_PORTAL_EMAIL_SNIPPET_v48 - channel "message" because snippets are
  // written channel-agnostic (see SnippetsSettings v46); one #pnw works
  // everywhere rather than needing an email copy.
  // BF\_PORTAL\_SNIPPETS\_ALL\_CHANNELS\_v55 - widened for parity with the other three.
  const emailSnippets = useSnippets();
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [linkAppId, setLinkAppId] = useState("");
  const [templates, setTemplates] = useState<ComposeTemplate[]>([]); // v694
  const [templateId, setTemplateId] = useState(""); // v694
  const [bookingUrl, setBookingUrl] = useState(""); // v694
  const [collateral, setCollateral] = useState<CollateralOption[]>([]); // v694
  const [collateralIds, setCollateralIds] = useState<string[]>([]); // v694
  const [selfMailboxes, setSelfMailboxes] = useState<MailboxOption[]>([]); // BF_PORTAL_BLOCK_v730 — used when caller passes no fromOptions
  const [composeSending, setComposeSending] = useState(false);
  const [composeError, setComposeError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const backdropPress = useRef(false); // BF_PORTAL_v908_COMPOSE_SELECT
  const savedRange = useRef<Range | null>(null); // BF_PORTAL_COMPOSE_TOOLBAR_v1
  const [requestReadReceipt, setRequestReadReceipt] = useState(false);
  const [requestDeliveryReceipt, setRequestDeliveryReceipt] = useState(false);
  const [importance, setImportance] = useState<"low" | "normal" | "high">("normal");
  const [draftId, setDraftId] = useState<string | null>(null);
  // BF_PORTAL_DRAFT_NOT_FOUND_v27 - latched when Graph reports the draft item
  // no longer exists, so the 25s autosave cannot keep patching a dead id.
  const [autosaveStopped, setAutosaveStopped] = useState(false);
  const [drafts, setDrafts] = useState<OutlookDraftSummary[]>([]);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [scheduleAt, setScheduleAt] = useState(""); // scheduleSend-marker-v320
  const [scheduleMode, setScheduleMode] = useState(""); // schedule-dropdown-v1: "" | "1".."6" | "custom"
  const lastAutosaveKeyRef = useRef("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setComposeTo(initialTo);
    setComposeCc("");
    setComposeBcc("");
    setShowCcBcc(false);
    setComposeFrom(defaultFrom);
    setComposeSubject(initialSubject);
    const initHtml = sanitizeBookingHtml(/<[a-z][\s\S]*>/i.test(initialBody) ? initialBody : escapeToHtml(initialBody));
    setComposeBody(initHtml);
    if (bodyRef.current) bodyRef.current.innerHTML = sanitizeHtml(initHtml); // BF_PORTAL_HTML_SANITIZE_v1
    setRequestReadReceipt(false);
    setRequestDeliveryReceipt(false);
    setImportance("normal");
    setDraftId(null);
    setDraftSavedAt(null);
    setAutosaveStopped(false); // BF_PORTAL_DRAFT_NOT_FOUND_v27
    lastAutosaveKeyRef.current = "";
    setScheduleAt("");
    setScheduleMode("");
    setAttachments(initialAttachments ?? []);
    setLinkAppId("");
    setTemplateId("");
    setCollateralIds([]);
    setComposeError(null);
  }, [open, initialTo, initialSubject, initialBody, defaultFrom]);

  // Load the user's recent Outlook drafts so they can be reopened here.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    (async () => {
      try {
        const r: any = await api<any>("/api/o365/mail/drafts");
        const items = r?.items ?? r?.data?.items ?? [];
        if (alive) {
          setDrafts(Array.isArray(items)
            ? items
              .filter((item: any) => item && typeof item === "object" && typeof item.id === "string")
              .map((item: any) => ({
                id: item.id,
                subject: typeof item.subject === "string" && item.subject.trim() ? item.subject : "(no subject)",
                to: normalizeDraftRecipients(item.to ?? item.toRecipients),
              }))
            : []);
        }
      } catch { /* drafts list is best-effort */ }
    })();
    return () => { alive = false; };
  }, [open]);

  // Debounced autosave: keep the in-progress message in Outlook so an accidental
  // close or crash never loses work. Fires ~25s after the last edit.
  useEffect(() => {
    if (!open) return;
    const hasContent = !!((composeBody || "").replace(/<[^>]*>/g, "").trim() || composeSubject.trim());
    if (!hasContent || composeSending || savingDraft || autosaveStopped) return; // BF_PORTAL_DRAFT_NOT_FOUND_v27
    const autosaveKey = draftContentKey();
    if (lastAutosaveKeyRef.current === autosaveKey) return;
    const t = setTimeout(() => { void saveDraft(); }, 25000);
    return () => clearTimeout(t);
  }, [open, composeBody, composeSubject, composeTo, composeCc, composeBcc, composeFrom, importance, requestReadReceipt, requestDeliveryReceipt, composeSending, savingDraft, autosaveStopped]);

  // BF_PORTAL_BLOCK_v730 — when the caller passes no mailboxes (CRM / BI "Email"
  // actions), self-fetch them so the composer is fully drop-in everywhere and
  // never shows "No mailbox available".
  useEffect(() => {
    if (!open || fromOptions.length > 0) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await api<{ mine?: { address: string; display_name?: string } | null; shared?: { address: string; display_name?: string }[] }>("/api/crm/shared-mailboxes");
        if (cancelled) return;
        const opts: MailboxOption[] = [];
        // BF_PORTAL_BLOCK_v732 — "" = send as self (/me/sendMail). Sending the
        // literal address made the server treat it as a shared-mailbox send and
        // 403 with from_not_allowed when it didn't match the Graph /me mailbox.
        if (r?.mine?.address) opts.push({ value: "", label: `${r.mine.display_name || r.mine.address} (mine)` });
        for (const s of r?.shared ?? []) if (s?.address) opts.push({ value: s.address, label: s.display_name || s.address });
        setSelfMailboxes(opts);
        const firstMailbox = opts[0]?.value;
        if (firstMailbox) setComposeFrom((curr) => curr || firstMailbox);
      } catch { /* leave empty -> "No mailbox available" */ }
    })();
    return () => { cancelled = true; };
  }, [open, fromOptions.length]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const [templateResponse, collateralResponse, bookingResponse] = await Promise.allSettled([
          api<unknown>("/api/templates"),
          api<unknown>("/api/collateral"),
          api<{ bookingUrl?: string | null; booking_url?: string | null }>("/api/o365/me/booking-url"),
        ]);
        if (cancelled) return;
        if (templateResponse.status === "fulfilled") {
          setTemplates(normalizeItems<ComposeTemplate>(templateResponse.value).filter((template) => template.is_active !== false && (((template as { channel?: string }).channel ?? "email") === "email")));
        }
        if (collateralResponse.status === "fulfilled") {
          setCollateral(normalizeItems<CollateralOption>(collateralResponse.value).filter((item) => item.is_active !== false));
        }
        if (bookingResponse.status === "fulfilled") {
          setBookingUrl(bookingResponse.value?.bookingUrl ?? bookingResponse.value?.booking_url ?? "");
        }
      } catch {
        // Individual Promise.allSettled results above keep compose usable if optional comms metadata fails.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  function parseAddrs(s: string): string[] {
    return s.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
  }

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setComposeError(null);
    const next: Attachment[] = [];
    for (const f of Array.from(files)) {
      if (attachments.length + next.length >= MAX_ATTACH_COUNT) {
        setComposeError(`Maximum ${MAX_ATTACH_COUNT} attachments.`);
        break;
      }
      if (f.size > MAX_ATTACH_BYTES) {
        setComposeError(`"${f.name}" is over 25 MB, the most one email can carry.`);
        continue;
      }
      {
        // BF_PORTAL_BLOCK_v514 - total across all files, not just this one
        const used = attachments.reduce((n, a) => n + a.size, 0) + next.reduce((n, a) => n + a.size, 0);
        if (used + f.size > MAX_ATTACH_TOTAL_BYTES) {
          setComposeError(`Adding "${f.name}" would take this email over 25 MB. Send large files in separate emails.`);
          continue;
        }
      }
      try {
        const contentBytes = await fileToBase64(f);
        next.push({ name: f.name, contentType: f.type || "application/octet-stream", contentBytes, size: f.size });
      } catch {
        setComposeError(`Couldn't read "${f.name}".`);
      }
    }
    if (next.length) setAttachments((prev) => [...prev, ...next]);
    if (fileRef.current) fileRef.current.value = "";
  }

  function removeAttachment(idx: number) {
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
  }

  function syncBody() { setComposeBody(bodyRef.current?.innerHTML ?? ""); }
  function exec(cmd: string, value?: string) {
    bodyRef.current?.focus();
    // BF_PORTAL_v908_COMPOSE_LISTS - a list needs a block to turn into; in an empty editor (or a caret outside it)
    // insertUnorderedList / insertOrderedList did nothing. Put the caret in a paragraph inside the editor first.
    if (cmd === "insertUnorderedList" || cmd === "insertOrderedList") ensureCaretInEditor();
    document.execCommand(cmd, false, value);
    if (cmd === "insertUnorderedList" || cmd === "insertOrderedList") styleLists(bodyRef.current);
    syncBody();
  }
  function ensureCaretInEditor() {
    const el = bodyRef.current;
    if (!el) return;
    const sel = window.getSelection();
    const inside = !!sel && sel.rangeCount > 0 && el.contains(sel.anchorNode);
    if (inside && el.innerHTML.trim() !== "" && el.innerHTML.trim() !== "<br>") return;
    if (el.innerHTML.trim() === "" || el.innerHTML.trim() === "<br>") el.innerHTML = "<div><br></div>";
    const range = document.createRange();
    const target = el.lastElementChild ?? el;
    range.selectNodeContents(target);
    range.collapse(false);
    sel?.removeAllRanges();
    sel?.addRange(range);
  }
  // BF_PORTAL_COMPOSE_TOOLBAR_v1 - font/size/color come from <select>/<input> that steal
  // focus from the editor, collapsing its selection. Save the editor range on interaction
  // and restore it before applying, so formatting lands on the selected text.
  function saveSelection(): void {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && bodyRef.current && bodyRef.current.contains(sel.anchorNode)) {
      savedRange.current = sel.getRangeAt(0).cloneRange();
    }
  }
  function applySel(cmd: string, value?: string): void {
    bodyRef.current?.focus();
    const sel = window.getSelection();
    if (savedRange.current && sel) {
      sel.removeAllRanges();
      sel.addRange(savedRange.current);
    }
    document.execCommand(cmd, false, value);
    syncBody();
    saveSelection();
  }
  function insertHtmlAtCursor(html: string) {
    bodyRef.current?.focus();
    document.execCommand("insertHTML", false, html);
    syncBody();
  }

  // BF_PORTAL_EMAIL_SNIPPET_v48 - a snippet body is plain text and stays that
  // way. Inserting stored markup into a live contentEditable is how you get
  // nested tags and styling that survives into the sent email.
  function escapeSnippetHtml(text: string): string {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\n/g, "<br/>");
  }

  // Expands "#pnw" when space, tab or enter is pressed. Returns true if it
  // expanded, so the caller knows to swallow the keystroke.
  function expandEmailSnippet(): boolean {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false;
    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    if (node.nodeType !== Node.TEXT_NODE) return false;

    const caret = range.startOffset;
    const before = (node.textContent ?? "").slice(0, caret);
    // Same rule as the plain-text composers: the token must start a word, so
    // "ref#123" is left alone.
    const m = before.match(/(^|\s)#([a-z0-9_-]{1,40})$/i);
    if (!m || !m[2]) return false;

    const token = m[2].toLowerCase();
    const hit = emailSnippets.find((sn) => String(sn.shortcut ?? "").toLowerCase() === token);
    if (!hit) return false;
    const body = snippetBody(hit);
    if (!body) return false;

    // Select exactly the "#token" characters and let insertHTML replace them.
    const start = caret - token.length - 1;
    const del = document.createRange();
    del.setStart(node, start);
    del.setEnd(node, caret);
    sel.removeAllRanges();
    sel.addRange(del);

    insertHtmlAtCursor(escapeSnippetHtml(body));
    return true;
  }
  function insertLinkPrompt() {
    const url = window.prompt("Link URL:", "https://");
    if (url) exec("createLink", url);
  }

  function insertAppLink() {
    if (!linkAppId) return;
    const clientBase = (typeof window !== "undefined" && (window as any).BF_CLIENT_BASE) ||
      "https://client.boreal.financial";
    const url = `${clientBase}/portal/${encodeURIComponent(linkAppId)}`;
    insertHtmlAtCursor(`<a href="${url}">${url}</a><br/>`);
  }

  // BF_PORTAL_TEMPLATE_FIRSTNAME_v2 - resolve {{first_name}} from the known recipient name
  // when provided (CRM email path), else from the first To address (e.g.
  // "maria.restor@x.com" -> "Maria"). The Communications composer does not pass
  // recipientName, which is why the token rendered empty there.
  function deriveFirstName(): string {
    const toFirst = parseAddrs(composeTo)[0] ?? "";
    const source = ((recipientName ?? "").trim()) || toFirst;
    if (!source) return "";
    const base = source.includes("@") ? (source.split("@")[0] ?? "") : source;
    const token = base.split(/[\s._+\-0-9]+/).filter(Boolean)[0] ?? "";
    return token ? token.charAt(0).toUpperCase() + token.slice(1) : "";
  }

  function applyTemplate(nextTemplateId: string) {
    setTemplateId(nextTemplateId);
    const template = templates.find((item) => item.id === nextTemplateId);
    if (!template) return;
    if (template.subject) setComposeSubject(template.subject);
    const firstName = deriveFirstName();
    let html = template.body_html ? templateBodyToHtml(template.body_html) : (template.body_text ? escapeToHtml(template.body_text) : "");
    // Keep the {{first_name}} token when no recipient is known yet so the send path can
    // fill it once a To address is entered.
    if (firstName) html = html.split("{{first_name}}").join(firstName);
    if (bookingUrl) {
      const bookingButton = `<a href="${bookingUrl}" style="${BOOKING_BTN_STYLE}">Book a meeting</a>`;
      html = html.split("{{meeting_link}}").join(bookingButton);
    }
    // BF_PORTAL_TEMPLATE_REPLACE_BODY_v1 - applying a template replaces the composer body rather
    // than inserting at the cursor (which appended to existing text).
    if (html && bodyRef.current) {
      bodyRef.current.innerHTML = sanitizeHtml(html); // BF_PORTAL_HTML_SANITIZE_v1
      syncBody();
    }
  }

  function insertBookingUrl() {
    if (!bookingUrl) return;
    const btn = `<a href="${bookingUrl}" style="${BOOKING_BTN_STYLE}">Book a meeting</a>`;
    insertHtmlAtCursor(btn + "<br/>");
  }

  function draftContentKey(bodyHtml = composeBody) {
    return JSON.stringify({
      from: composeFrom || "",
      to: parseAddrs(composeTo),
      cc: parseAddrs(composeCc),
      bcc: parseAddrs(composeBcc),
      subject: composeSubject,
      body_html: bodyHtml,
      importance,
      requestReadReceipt,
      requestDeliveryReceipt,
    });
  }

  async function saveDraft() {
    setSavingDraft(true);
    setComposeError(null);
    try {
      const body_html = bodyRef.current?.innerHTML ?? composeBody;
      const r: any = await api<any>("/api/o365/mail/draft", {
        method: "POST",
        body: {
          draftId: draftId || undefined,
          from: composeFrom || undefined,
          to: parseAddrs(composeTo),
          cc: parseAddrs(composeCc),
          bcc: parseAddrs(composeBcc),
          subject: composeSubject,
          body_html,
          importance,
          isReadReceiptRequested: requestReadReceipt,
          isDeliveryReceiptRequested: requestDeliveryReceipt,
        },
      });
      const id = (r?.id ?? r?.data?.id) || null;
      if (id) {
        setDraftId(id);
        setAutosaveStopped(false); // BF_PORTAL_DRAFT_NOT_FOUND_v27
        setDrafts((prev) => {
          const summary = { id, subject: composeSubject.trim() || "(no subject)", to: parseAddrs(composeTo) };
          const rest = prev.filter((item) => item.id !== id);
          return [summary, ...rest];
        });
      }
      lastAutosaveKeyRef.current = draftContentKey(body_html);
      setDraftSavedAt(Date.now());
    } catch (e: any) {
      // BF_PORTAL_DRAFT_NOT_FOUND_v27 - 409 draft_not_found means the Outlook
      // item is gone, almost always because the message was already sent from
      // another mail client, which consumes the Drafts item. Drop the dead id,
      // stop autosaving and clear the stale "Saved" time so the composer stops
      // claiming it is saving work that it is not. Do NOT recreate the draft
      // automatically: that would put a phantom copy of a sent email back into
      // Drafts. An explicit Save draft click starts a new one.
      if (e?.status === 409 || e?.message === "draft_not_found") {
        const goneId = draftId;
        setDraftId(null);
        setDraftSavedAt(null);
        setAutosaveStopped(true);
        if (goneId) setDrafts((prev) => prev.filter((item) => item.id !== goneId));
        setComposeError("This draft is no longer in Outlook - it was sent or deleted elsewhere. Autosave is off; use Save draft to start a new one.");
      } else {
        setComposeError(e?.message ?? "Couldn't save draft.");
      }
    } finally {
      setSavingDraft(false);
    }
  }

  function normalizeDraftRecipients(value: any): string[] {
    if (Array.isArray(value)) {
      return value
        .map((item) => typeof item === "string" ? item : item?.emailAddress?.address ?? item?.address)
        .filter((item): item is string => typeof item === "string" && Boolean(item.trim()));
    }
    if (typeof value === "string") return parseAddrs(value);
    return [];
  }

  async function loadDraft(nextDraftId: string) {
    if (!nextDraftId) return;
    setComposeError(null);
    try {
      const r: any = await api<any>(`/api/o365/mail/draft/${encodeURIComponent(nextDraftId)}`);
      const draft = r?.item ?? r?.draft ?? r?.data?.item ?? r?.data ?? r;
      const to = normalizeDraftRecipients(draft?.to ?? draft?.toRecipients);
      const cc = normalizeDraftRecipients(draft?.cc ?? draft?.ccRecipients);
      const bcc = normalizeDraftRecipients(draft?.bcc ?? draft?.bccRecipients);
      const html = sanitizeBookingHtml(draft?.body_html ?? draft?.bodyHtml ?? draft?.body?.content ?? draft?.body_text ?? draft?.bodyPreview ?? "");
      setDraftId(nextDraftId);
      setComposeTo(to.join(", "));
      setComposeCc(cc.join(", "));
      setComposeBcc(bcc.join(", "));
      setShowCcBcc(cc.length > 0 || bcc.length > 0);
      const fromAddress = typeof draft?.from === "string" ? draft.from : draft?.from?.emailAddress?.address ?? draft?.from?.address;
      if (fromAddress) setComposeFrom(fromAddress);
      setComposeSubject(draft?.subject ?? "");
      setComposeBody(html);
      if (bodyRef.current) bodyRef.current.innerHTML = sanitizeHtml(html); // BF_PORTAL_HTML_SANITIZE_v1
      if (draft?.importance === "low" || draft?.importance === "normal" || draft?.importance === "high") setImportance(draft.importance);
      if (typeof draft?.isReadReceiptRequested === "boolean") setRequestReadReceipt(draft.isReadReceiptRequested);
      if (typeof draft?.isDeliveryReceiptRequested === "boolean") setRequestDeliveryReceipt(draft.isDeliveryReceiptRequested);
      setDraftSavedAt(null);
      setScheduleAt("");
      setScheduleMode("");
    } catch (e: any) {
      if (e?.status === 409 || e?.message === "draft_not_found") { // BF_PORTAL_DRAFT_NOT_FOUND_v27
        setDrafts((prev) => prev.filter((item) => item.id !== nextDraftId));
        setComposeError("That draft is no longer in Outlook - it was sent or deleted elsewhere.");
      } else {
        setComposeError(e?.message ?? "Couldn't open draft.");
      }
    }
  }

  async function discardDraft(id: string) {
    try {
      await api(`/api/o365/mail/draft/${encodeURIComponent(id)}`, { method: "DELETE" });
      setDrafts((prev) => prev.filter((item) => item.id !== id));
    } catch { /* draft cleanup is best-effort after send */ }
  }

  function toggleCollateral(id: string) {
    setCollateralIds((prev) => prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]);
  }

  async function sendComposed(scheduleIso?: string) {
    const to = parseAddrs(composeTo);
    const cc = parseAddrs(composeCc);
    const bcc = parseAddrs(composeBcc);
    if (to.length === 0) {
      setComposeError("Recipient required.");
      return;
    }
    if (!composeSubject.trim()) {
      setComposeError("Subject required.");
      return;
    }
    setComposeSending(true);
    setComposeError(null);
    try {
      // Rich-text editor: the body is already HTML. Convert any {{meeting_link}}
      // token (and legacy pasted booking URL) into the styled booking button.
      let body_html = bodyRef.current?.innerHTML ?? composeBody;
      const firstName = deriveFirstName();
      body_html = body_html.split("{{first_name}}").join(firstName);
      if (bookingUrl) {
        // BF_PORTAL_BOOKING_BUTTON_NO_DOUBLE_WRAP_v1 — the toolbar "Book a meeting"
        // button already inserts a full <a href="bookingUrl" ...> anchor. Replacing
        // every bare occurrence of bookingUrl with the whole button nested a button
        // inside that anchor's href and mangled the tag (raw `">Book a meeting` leaked
        // as text). Replace the token always; only buttonize a BARE pasted URL when it
        // isn't already wrapped in an anchor href.
        const bookingButton = `<a href="${bookingUrl}" style="${BOOKING_BTN_STYLE}">Book a meeting</a>`;
        body_html = body_html.split("{{meeting_link}}").join(bookingButton);
        if (!body_html.includes(`href="${bookingUrl}"`)) {
          body_html = body_html.split(bookingUrl).join(bookingButton);
        }
      } else {
        body_html = body_html.split("{{meeting_link}}").join("");
      }
      // Refresh the server's O365 token right before sending. MSAL refreshes
      // silently (no re-login) for the SSO session; the server can't refresh on
      // its own because a browser SPA never receives a refresh token, so the
      // stored access token would otherwise die ~hourly and Graph would reject
      // the send (graph_send_failed).
      // BF_PORTAL_SEND_REFRESH_TIMEOUT_v26 — this block is best-effort, but it
      // had no time limit, and acquireTokenSilent can hang rather than throw:
      // the hidden renew iframe never returns, or the cross-tab token lock is
      // held by a tab that has gone away. A catch cannot rescue a promise that
      // never settles, so the send request below was never issued and the
      // button sat on "Sending..." indefinitely with nothing in the network
      // log. Time-box it and send regardless; if the stored token really is
      // stale the server returns graph_send_failed, which is a visible error
      // the user can act on instead of a dead button.
      const REFRESH_TIMEOUT_MS = 8000;
      try {
        await Promise.race([
          (async () => {
            const { msalClient } = await import("@/auth/msal");
            const accounts = msalClient.getAllAccounts?.() ?? [];
            if (!accounts.length) return;
            const scopes = ["User.Read", "Mail.Send", "Mail.ReadWrite", "Mail.Send.Shared", "Calendars.ReadWrite", "Tasks.ReadWrite", "offline_access"];
            const result = await msalClient.acquireTokenSilent({ scopes, account: accounts[0] });
            if (!result?.accessToken) return;
            await api("/api/users/me/o365-tokens", {
              method: "POST",
              body: {
                access_token: result.accessToken,
                expires_in: result.expiresOn ? Math.max(0, Math.floor((result.expiresOn.getTime() - Date.now()) / 1000)) : null,
                account_id: accounts[0]?.homeAccountId ?? null,
              },
            });
          })(),
          new Promise((resolve) => setTimeout(resolve, REFRESH_TIMEOUT_MS)),
        ]);
      } catch { /* best-effort: a failed refresh must never block the send */ }
      await api("/api/o365/mail/send", {
        method: "POST",
        body: {
          from: composeFrom || undefined,
          to,
          cc,
          bcc,
          subject: composeSubject.trim(),
          body_html,
          isReadReceiptRequested: requestReadReceipt,
          isDeliveryReceiptRequested: requestDeliveryReceipt,
          importance,
          ...(scheduleIso ? { scheduleAt: scheduleIso } : {}),
          log_contact_id: logScope?.kind === "contact" ? logScope.id : undefined, // BF_PORTAL_BLOCK_v734
          log_company_id: logScope?.kind === "company" ? logScope.id : undefined,
          attachments: attachments.map(({ name, contentType, contentBytes }) => ({ name, contentType, contentBytes })),
          collateralIds,
        },
      });
      if (draftId) await discardDraft(draftId);
      if (logScope?.kind === "contact" && !scheduleIso) requestFollowUp("email", logScope.id); // BF_PORTAL_v869_SETTINGS_PACK_TASK_DEFAULTS
      onClose();
      try { onSentMessage?.({ to, subject: composeSubject.trim(), text: (() => { const d = document.createElement("div"); d.innerHTML = body_html; return (d.textContent ?? "").trim().slice(0, 5000); })(), scheduledFor: scheduleIso ?? null }); } catch { /* logging elsewhere never blocks a sent email */ }
      onSent?.();
    } catch (e: any) {
      // BF_PORTAL_BLOCK_v514 - show the server's reason (e.g. 25 MB cap, upload failure)
      const detail = e?.details?.detail ?? e?.details?.error?.message ?? null;
      if (typeof detail === "string" && detail) { setComposeError(detail); return; }
      setComposeError(e?.message ?? "Send failed.");
    } finally {
      setComposeSending(false);
    }
  }

  if (!open) return null;

  const totalAttachBytes = attachments.reduce((sum, a) => sum + a.size, 0);
  const sizeKb = Math.round(totalAttachBytes / 1024);

  return (
    <div
      // BF_PORTAL_v908_COMPOSE_SELECT - selecting text in the message and letting go of the mouse outside the card fired
      // a click on this backdrop ("Discard this message?"). Only a press that both starts and ends on the backdrop
      // closes the composer.
      onMouseDown={(e) => { backdropPress.current = e.target === e.currentTarget; }}
      onClick={async (e) => {
        const pressedHere = backdropPress.current;
        backdropPress.current = false;
        if (e.target !== e.currentTarget || !pressedHere) return;
        if (composeSending || savingDraft) return;
        const dirty = !!((composeBody || "").replace(/<[^>]*>/g, "").trim() || composeSubject.trim() || composeTo.trim());
        if (dirty && !(await confirmAction("Discard this message? Use \u201cSave draft\u201d to keep it."))) return;
        onClose();
      }}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ background: "var(--ui-surface-strong)", borderRadius: 8, padding: 20, width: "min(680px, 92vw)", maxHeight: "92vh", overflow: "auto", color: "var(--ui-text)", display: "flex", flexDirection: "column", gap: 10 }}
      >
        <h3 style={{ margin: 0, fontSize: 18 }}>New message</h3>

        {drafts.length > 0 && (
          <select
            value=""
            onChange={(e) => { const id = e.target.value; if (id) void loadDraft(id); }}
            disabled={composeSending || savingDraft}
            style={{ padding: 8, border: "1px solid var(--ui-border)", borderRadius: 4, fontSize: 14, background: "var(--ui-surface-strong)" }}
            aria-label="Open a saved draft"
          >
            <option value="">Open a saved draft…</option>
            {drafts.map((draft) => (
              <option key={draft.id} value={draft.id}>
                {(draft.subject || "(no subject)")}{draft.to?.length ? ` — ${draft.to.join(", ")}` : ""}
              </option>
            ))}
          </select>
        )}

        <select
          value={composeFrom}
          onChange={(e) => setComposeFrom(e.target.value)}
          style={{ padding: 8, border: "1px solid var(--ui-border)", borderRadius: 4, fontSize: 14, background: "var(--ui-surface-strong)" }}
        >
          {/* BF_PORTAL_BLOCK_v730 — fall back to self-fetched mailboxes */}
          {(fromOptions.length ? fromOptions : selfMailboxes).map((option) => (
            <option key={option.value || "self"} value={option.value}>{option.label}</option>
          ))}
          {fromOptions.length === 0 && selfMailboxes.length === 0 && <option value="">No mailbox available</option>}
        </select>

        {/* BF_PORTAL_RECIPIENT_AUTOSUGGEST_v53 - was a bare text input. Both
            lookups already existed server-side and neither was wired up. */}
        <RecipientAutocomplete
          value={composeTo}
          onChange={setComposeTo}
          style={{ padding: 8, border: "1px solid var(--ui-border)", borderRadius: 4, fontSize: 14, width: "100%", boxSizing: "border-box" }}
        />

        {showCcBcc ? (
          <>
            {/* BF_PORTAL_ONEDRIVE_ATTACHMENTS_v648 - Cc and Bcc suggest addresses exactly like To. */}
            <RecipientAutocomplete value={composeCc} onChange={setComposeCc} placeholder="Cc (comma-separated)" style={{ padding: 8, border: "1px solid var(--ui-border)", borderRadius: 4, fontSize: 14, width: "100%", boxSizing: "border-box" }} />
            <RecipientAutocomplete value={composeBcc} onChange={setComposeBcc} placeholder="Bcc (comma-separated)" style={{ padding: 8, border: "1px solid var(--ui-border)", borderRadius: 4, fontSize: 14, width: "100%", boxSizing: "border-box" }} />
          </>
        ) : (
          <button type="button" onClick={() => setShowCcBcc(true)} style={{ alignSelf: "flex-start", padding: "4px 8px", border: "none", background: "transparent", color: "var(--ui-accent-blue)", cursor: "pointer", fontSize: 13 }}>+ Cc / Bcc</button>
        )}

        <input type="text" placeholder="Subject" value={composeSubject} onChange={(e) => setComposeSubject(e.target.value)} style={{ padding: 8, border: "1px solid var(--ui-border)", borderRadius: 4, fontSize: 14 }} />

        <style>{`[contenteditable][data-placeholder]:empty:before{content:attr(data-placeholder);color:var(--ui-text-muted);}[contenteditable] ul,[contenteditable] ol{margin:4px 0 4px 22px;padding:0;}`}</style>
        {/* BF_PORTAL_BLOCK_v740_TOOLBAR_STICKY */}
        <div style={{ border: "1px solid var(--ui-border)", borderRadius: 4 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 3, padding: 5, borderBottom: "1px solid var(--ui-border)", background: "var(--ui-surface-muted)", position: "sticky", top: 0, zIndex: 5, borderTopLeftRadius: 4, borderTopRightRadius: 4 }}>
            <select title="Font" defaultValue="" onMouseDown={saveSelection} onChange={(e) => { applySel("fontName", e.target.value); e.currentTarget.selectedIndex = 0; }} style={tbSelect}>
              <option value="" disabled>Font</option>
              <option value="Aptos, Arial, sans-serif">Aptos</option>
              <option value="Arial, Helvetica, sans-serif">Arial</option>
              <option value="Calibri, sans-serif">Calibri</option>
              <option value="Georgia, serif">Georgia</option>
              <option value="'Times New Roman', Times, serif">Times</option>
              <option value="Verdana, sans-serif">Verdana</option>
              <option value="'Courier New', monospace">Courier</option>
            </select>
            <select title="Size" defaultValue="" onMouseDown={saveSelection} onChange={(e) => { applySel("fontSize", e.target.value); e.currentTarget.selectedIndex = 0; }} style={tbSelect}>
              <option value="" disabled>Size</option>
              <option value="2">Small</option>
              <option value="3">Normal</option>
              <option value="5">Large</option>
              <option value="6">X-Large</option>
              <option value="7">Huge</option>
            </select>
            <button type="button" title="Bold" onMouseDown={(e) => { e.preventDefault(); exec("bold"); }} style={tbBtn}><b>B</b></button>
            <button type="button" title="Italic" onMouseDown={(e) => { e.preventDefault(); exec("italic"); }} style={tbBtn}><i>I</i></button>
            <button type="button" title="Underline" onMouseDown={(e) => { e.preventDefault(); exec("underline"); }} style={tbBtn}><u>U</u></button>
            <button type="button" title="Strikethrough" onMouseDown={(e) => { e.preventDefault(); exec("strikeThrough"); }} style={tbBtn}><s>S</s></button>
            <label title="Text color" onMouseDown={saveSelection} style={{ ...tbBtn, display: "inline-flex", alignItems: "center", gap: 4, padding: "1px 6px" }}>
              <span style={{ fontWeight: 700 }}>A</span>
              <input type="color" defaultValue="#0B1F3A" onChange={(e) => applySel("foreColor", e.target.value)} style={{ width: 18, height: 18, border: "none", background: "transparent", padding: 0, cursor: "pointer" }} />
            </label>
            <button type="button" title="Bulleted list" onMouseDown={(e) => { e.preventDefault(); exec("insertUnorderedList"); }} style={tbBtn}>• List</button>
            <button type="button" title="Numbered list" onMouseDown={(e) => { e.preventDefault(); exec("insertOrderedList"); }} style={tbBtn}>1. List</button>
            <button type="button" title="Insert link" onMouseDown={(e) => { e.preventDefault(); insertLinkPrompt(); }} style={tbBtn}>🔗</button>
            <EmojiPicker compact onPick={(emoji) => { /* BF_PORTAL_BLOCK_v502 */ const sel = document.getSelection(); if (!bodyRef.current?.contains(sel?.anchorNode ?? null)) bodyRef.current?.focus(); document.execCommand("insertText", false, emoji); syncBody(); }} />
            <button type="button" title="Clear formatting" onMouseDown={(e) => { e.preventDefault(); exec("removeFormat"); }} style={tbBtn}>✕ⁿ</button>
          </div>
          {/* BF_PORTAL_REPLY_DRAFTS_v1 - on a reply, Maya drafts the answer in your voice above the quoted email. */}
          {(() => {
            const quoted = (() => { const d = document.createElement("div"); d.innerHTML = String(initialBody ?? ""); return (d.textContent ?? "").replace(/\s+/g, " ").trim(); })();
            if (quoted.length < 20) return null;
            return (
              <MayaDraftButton channel="email" contactId={logScope?.kind === "contact" ? logScope.id : null} thread={[{ inbound: true, body: `${composeSubject ? `Subject: ${composeSubject}\n` : ""}${quoted.slice(0, 4000)}` }]}
                onDraft={(text) => {
                  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
                  const html = text.split(/\n{2,}/).map((p) => `<div>${esc(p).replace(/\n/g, "<br>")}</div><div><br></div>`).join("");
                  if (bodyRef.current) { bodyRef.current.innerHTML = sanitizeHtml(html) + bodyRef.current.innerHTML; syncBody(); }
                }} />
            );
          })()}
          <style>{`.bf-compose-body ul { list-style: disc; padding-left: 1.5em; } .bf-compose-body ol { list-style: decimal; padding-left: 1.5em; }`}</style>{/* BF_PORTAL_v908_COMPOSE_LISTS */}
          <div
            ref={bodyRef}
            className="bf-compose-body"
            data-testid="compose-body"
            contentEditable
            suppressContentEditableWarning
            spellCheck /* BF_PORTAL_SPELLCHECK_v54 */
            lang="en-CA"
            onInput={syncBody}
            onKeyDown={(e) => {
              // BF_PORTAL_EMAIL_SNIPPET_v48 - space, tab or enter after a
              // shortcut expands it. preventDefault only when it actually
              // expanded, so ordinary typing is untouched.
              if (e.key !== " " && e.key !== "Tab" && e.key !== "Enter") return;
              if (expandEmailSnippet()) e.preventDefault();
            }}
            onKeyUp={saveSelection}
            onMouseUp={saveSelection}
            onBlur={saveSelection}
            data-placeholder="Message"
            style={{ minHeight: 170, maxHeight: 340, overflowY: "auto", padding: 8, fontSize: 14, outline: "none", lineHeight: 1.45 }}
          />
        </div>

        {appOptions.length > 0 && (
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <select
              value={linkAppId}
              onChange={(e) => setLinkAppId(e.target.value)}
              style={{ padding: 6, border: "1px solid var(--ui-border)", borderRadius: 4, fontSize: 13, flex: 1 }}
            >
              <option value="">Link to application…</option>
              {appOptions.map((a) => (
                <option key={a.id} value={a.id}>{a.label}</option>
              ))}
            </select>
            <button type="button" onClick={insertAppLink} disabled={!linkAppId} style={{ padding: "6px 10px", border: "1px solid var(--ui-border)", borderRadius: 4, background: "var(--ui-surface-strong)", cursor: linkAppId ? "pointer" : "default", fontSize: 13 }}>Insert link</button>
          </div>
        )}

        {/* BF_PORTAL_BLOCK_v694_COMMS — templates, booking URL, and collateral. */}
        {(templates.length > 0 || bookingUrl || collateral.length > 0) && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 10, border: "1px solid var(--ui-border)", borderRadius: 6, background: "var(--ui-surface-muted)" }}>
            {templates.length > 0 && (
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <select
                  value={templateId}
                  onChange={(e) => applyTemplate(e.target.value)}
                  style={{ padding: 6, border: "1px solid var(--ui-border)", borderRadius: 4, fontSize: 13, flex: 1, background: "var(--ui-surface-strong)" }}
                >
                  <option value="">Insert template…</option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>{template.name}{template.category ? ` · ${template.category}` : ""}</option>
                  ))}
                </select>
              </div>
            )}
            {bookingUrl && (
              <button type="button" onClick={insertBookingUrl} style={{ alignSelf: "flex-start", padding: "6px 10px", border: "1px solid var(--ui-border)", borderRadius: 4, background: "var(--ui-surface-strong)", cursor: "pointer", fontSize: 13 }}>Insert booking button</button>
            )}
            {collateral.length > 0 && (
              /* BF_PORTAL_BLOCK_v698_COLLATERAL_PULLDOWN_v1 — dropdown picker + removable chips (was checkboxes) */
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 12, color: "var(--ui-text-muted)", fontWeight: 600 }}>Collateral to include</span>
                <select
                  value=""
                  onChange={(e) => { const id = e.target.value; if (id) toggleCollateral(id); }}
                  style={{ padding: 6, border: "1px solid var(--ui-border)", borderRadius: 4, fontSize: 13, background: "var(--ui-surface-strong)" }}
                  aria-label="Add collateral"
                >
                  <option value="">Add collateral…</option>
                  {collateral.filter((item) => !collateralIds.includes(item.id)).map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
                {collateralIds.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
                    {collateralIds.map((id) => {
                      const item = collateral.find((c) => c.id === id);
                      if (!item) return null;
                      return (
                        <span key={id} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--ui-text)", background: "var(--ui-border)", borderRadius: 12, padding: "2px 8px" }} title={item.description ?? item.url ?? undefined}>
                          {item.name}
                          <button type="button" onClick={() => toggleCollateral(id)} aria-label={`Remove ${item.name}`} style={{ background: "transparent", border: "none", color: "var(--ui-text-muted)", cursor: "pointer", padding: 0, lineHeight: 1, fontSize: 13 }}>✕</button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <input ref={fileRef} type="file" multiple onChange={(e) => void handleFiles(e.target.files)} style={{ display: "none" }} />
            <button type="button" onClick={() => fileRef.current?.click()} style={{ padding: "6px 10px", border: "1px solid var(--ui-border)", borderRadius: 4, background: "var(--ui-surface-strong)", cursor: "pointer", fontSize: 13 }}>📎 Attach file</button>
            <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>
              {attachments.length === 0
                ? "Up to 10 files, 25 MB total"
                : `${attachments.length} file${attachments.length === 1 ? "" : "s"} · ${sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`} of 25 MB`}
            </span>
          </div>
          {attachments.length > 0 && (
            <ul style={{ margin: 0, padding: "4px 8px", listStyle: "none", border: "1px dashed var(--ui-border)", borderRadius: 4, background: "var(--ui-surface-muted)" }}>
              {attachments.map((a, idx) => (
                <li key={idx} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, padding: "2px 0" }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.name} <span style={{ color: "var(--ui-text-muted)" }}>({Math.round(a.size / 1024)} KB)</span></span>
                  <button type="button" onClick={() => removeAttachment(idx)} style={{ background: "transparent", border: "none", color: "var(--ui-text-muted)", cursor: "pointer", padding: "0 4px" }} aria-label={`Remove ${a.name}`}>✕</button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center", fontSize: 13, color: "var(--ui-text)" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }} title="Asks the recipient's mail client to confirm when they open it. Recipients can decline, and many (e.g. most Gmail) never send one.">
            <input type="checkbox" checked={requestReadReceipt} onChange={(e) => setRequestReadReceipt(e.target.checked)} />
            Request read receipt
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }} title="Confirms the recipient's mail server accepted the message (delivery, not read).">
            <input type="checkbox" checked={requestDeliveryReceipt} onChange={(e) => setRequestDeliveryReceipt(e.target.checked)} />
            Delivery receipt
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
            Importance
            <select value={importance} onChange={(e) => setImportance(e.target.value as "low" | "normal" | "high")} style={{ padding: 4, border: "1px solid var(--ui-border)", borderRadius: 4, fontSize: 13, background: "var(--ui-surface-strong)" }}>
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
            </select>
          </label>
        </div>

        <div style={{ fontSize: 11, color: "var(--ui-text-muted)", fontStyle: "italic" }}>
          Your email signature is added automatically.
        </div>

        {composeError && <div style={{ color: "#b00020", fontSize: 13 }}>{composeError}</div>}

        <div style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", position: "sticky", bottom: 0, background: "var(--ui-surface-strong)", paddingTop: 12, marginTop: 4, borderTop: "1px solid var(--ui-border)", zIndex: 6 }}>
          <div style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>
            {draftId ? "Outlook draft linked" : ""}
            {draftSavedAt ? ` · Saved ${new Date(draftSavedAt).toLocaleTimeString()}` : ""}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "flex-end" }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--ui-text)" }}>
              Schedule
              <select value={scheduleMode} onChange={(e) => setScheduleMode(e.target.value)} disabled={composeSending || savingDraft} style={{ padding: 4, border: "1px solid var(--ui-border)", borderRadius: 4, fontSize: 13 }}>
                <option value="">Send later...</option>
                <option value="1">In 1 hour</option>
                <option value="2">In 2 hours</option>
                <option value="3">In 3 hours</option>
                <option value="4">In 4 hours</option>
                <option value="5">In 5 hours</option>
                <option value="6">In 6 hours</option>
                <option value="custom">Custom...</option>
              </select>
              {scheduleMode === "custom" && (
                <input type="datetime-local" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} disabled={composeSending || savingDraft} style={{ padding: 4, border: "1px solid var(--ui-border)", borderRadius: 4, fontSize: 13 }} />
              )}
            </label>
            <button type="button" disabled={composeSending || savingDraft || !scheduleMode || (scheduleMode === "custom" && !scheduleAt)} onClick={() => { let iso = ""; if (scheduleMode === "custom") { iso = scheduleAt ? new Date(scheduleAt).toISOString() : ""; } else if (scheduleMode) { iso = new Date(Date.now() + Number(scheduleMode) * 3600 * 1000).toISOString(); } if (iso) void sendComposed(iso); }} style={{ padding: "8px 14px", border: "1px solid var(--ui-accent-blue)", borderRadius: 4, background: "var(--ui-surface-strong)", color: "var(--ui-accent-blue)", fontWeight: 600, cursor: (composeSending || savingDraft || !scheduleMode || (scheduleMode === "custom" && !scheduleAt)) ? "default" : "pointer" }}>Schedule send</button>
            <button type="button" onClick={onClose} disabled={composeSending || savingDraft} style={{ padding: "8px 14px", border: "1px solid var(--ui-border)", borderRadius: 4, background: "var(--ui-surface-strong)", cursor: composeSending || savingDraft ? "default" : "pointer" }}>Cancel</button>
            <button type="button" onClick={() => void saveDraft()} disabled={composeSending || savingDraft} style={{ padding: "8px 14px", border: "1px solid var(--ui-border)", borderRadius: 4, background: "var(--ui-surface-strong)", cursor: composeSending || savingDraft ? "default" : "pointer" }}>{savingDraft ? "Saving..." : "Save draft"}</button>
            <button type="button" onClick={() => void sendComposed()} disabled={composeSending || savingDraft} style={{ padding: "8px 14px", border: "none", borderRadius: 4, background: "var(--ui-accent-blue)", color: "#fff", fontWeight: 600, cursor: composeSending || savingDraft ? "default" : "pointer" }}>{composeSending ? "Sending..." : "Send"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
