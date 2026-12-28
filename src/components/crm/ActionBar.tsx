import { useState, type CSSProperties } from "react";
import type { Scope } from "@/api/crm";
import { NotePopup } from "./popups/NotePopup";
import O365ComposeModal from "@/components/communications/O365ComposeModal";
import { CallPopup } from "./popups/CallPopup";
import PreCallBrief from "./PreCallBrief"; // BF_PORTAL_PRE_CALL_BRIEF_v1
import { SmsPopup } from "./popups/SmsPopup";
import TaskModal from "@/components/tasks/TaskModal";
import { MeetingPopup } from "./popups/MeetingPopup";
import { EmailLogPopup } from "./popups/EmailLogPopup"; // BF_PORTAL_v789_BI_ACTIVITY
import { logBiActivity, type CrmTarget } from "@/api/biCrmActivity";

type Action = "note" | "email" | "call" | "sms" | "task" | "meeting" | "logemail" | "brief";

// BF_PORTAL_UNIFIED_TASK_MODAL_v1 - CRM Task action uses the shared task modal with the current record locked.
// BF_PORTAL_BLOCK_v334_BI_ACTIONBAR_v1 — optional Edit/Delete so BI can adopt this
// shared bar without losing them; BF callers omit these props and are unchanged.
// BF_PORTAL_v789_BI_ACTIVITY - target "bi" (BI contacts and companies): Note, Call, Meeting and Email
// log to BI-Server's activity endpoint instead of BF-Server's CRM. Email opens a log form rather than
// the Office 365 composer, and on a contact "Log call" sits beside the dialer's Call button. Task and
// SMS behave as they always have.
export function ActionBar({ scope, contactEmail, contactPhone, contactName, googleQuery, onChanged, onAction, onEdit, onDelete, deleting, editTestId, deleteTestId, target = "bf" }: {
  scope: Scope;
  target?: CrmTarget;
  onAction?: (eventType: string) => void; // BF_PORTAL_BLOCK_v846_BI_EMAIL_TIMELINE
  contactEmail?: string;
  contactPhone?: string;
  contactName?: string;
  googleQuery?: string; // BF_PORTAL_BLOCK_v751_CRM_GOOGLE_BUTTON
  onChanged: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  deleting?: boolean;
  editTestId?: string;
  deleteTestId?: string;
}): JSX.Element {
  const [open, setOpen] = useState<Action | null>(null);
  const [more, setMore] = useState(false);
  const close = (): void => setOpen(null);

  return (
    <>
      {/* BF_PORTAL_UI_REVIEW_v1 (Todd 2026-12-20) - the everyday actions in one row; Edit, logging and Delete under
          "More", so Delete is never one click from Email. Google and Clarity removed. */}
      <div style={row}>
        <ActionBtn label="Email" onClick={() => setOpen("email")} disabled={scope.kind === "contact" && !String(contactEmail ?? "").trim()} title={scope.kind === "contact" && !String(contactEmail ?? "").trim() ? "No email address on this contact" : undefined} />
        <ActionBtn
          label="Call"
          disabled={scope.kind === "contact" && !String(contactPhone ?? "").trim()}
          title={scope.kind === "contact" && !String(contactPhone ?? "").trim() ? "No phone number on this contact" : undefined}
          onClick={() => {
            if (scope.kind === "contact") {
              if (!contactPhone) { window.alert("No phone number on this contact"); return; }
              import("@/dialer/actions").then(({ startOutboundPstn }) => {
                void startOutboundPstn(contactPhone, {
                  contactId: scope.id,
                  contactName: contactName ?? null,
                  source: "actionbar",
                });
              });
              return;
            }
            setOpen("call");
          }}
        />
        {scope.kind === "contact" && target !== "bi" && <ActionBtn label="Brief" onClick={() => setOpen("brief")} title="What is on file, and what to ask, before you call" />}
        {scope.kind === "contact" && (
          <ActionBtn label="SMS" onClick={() => setOpen("sms")} disabled={!String(contactPhone ?? "").trim()} title={!String(contactPhone ?? "").trim() ? "No phone number on this contact" : undefined} />
        )}
        <ActionBtn label="Meeting" onClick={() => setOpen("meeting")} />
        <ActionBtn label="Task" onClick={() => setOpen("task")} />
        <ActionBtn label="Note" onClick={() => setOpen("note")} />
        {(onEdit || onDelete || target === "bi") && (
          <span style={{ position: "relative" }}>
            <ActionBtn label={"More \u25BE"} onClick={() => setMore((m) => !m)} testId="crm-more" />
            {more && (
              <span role="menu" style={menu} onMouseLeave={() => setMore(false)}>
                {onEdit && <MenuItem label="Edit" onClick={() => { setMore(false); onEdit(); }} testId={editTestId} />}
                {target === "bi" && <MenuItem label="Log an email sent elsewhere" onClick={() => { setMore(false); setOpen("logemail"); }} testId="crm-log-email" />}
                {target === "bi" && scope.kind === "contact" && <MenuItem label="Log a call" onClick={() => { setMore(false); setOpen("call"); }} testId="crm-log-call" />}
                {onDelete && <MenuItem label={deleting ? "Deleting\u2026" : "Delete"} danger disabled={deleting} onClick={() => { setMore(false); onDelete(); }} testId={deleteTestId} />}
              </span>
            )}
          </span>
        )}
      </div>

      {open === "note" && (
        <NotePopup scope={scope} target={target} onClose={close} onCreated={() => { onAction?.("note"); onChanged?.(); }} />
      )}
      {/* BF_PORTAL_BI_SEND_EMAIL_v1 (Andrew 2026-12-14): Email on an Insurance record sends from the person's own mailbox
          (same composer as Financial) and logs it on the BI timeline; "Log email" stays for mail sent elsewhere. */}
      {open === "email" && target === "bi" && (
        <O365ComposeModal open initialTo={contactEmail ?? ""} recipientName={contactName ?? undefined} onClose={close}
          onSentMessage={(m) => { void logBiActivity(scope, { event_type: "email", body: m.text, meta: { direction: "outbound", address: m.to.join(", "), subject: m.subject, ...(m.scheduledFor ? { scheduled_for: m.scheduledFor } : {}) } }).catch((e) => console.warn("[crm] BI email log failed", e)).finally(() => onChanged?.()); }}
          onSent={() => { onAction?.("email"); }} />
      )}
      {open === "logemail" && target === "bi" && (
        <EmailLogPopup scope={scope} defaultEmail={contactEmail} onClose={close} onLogged={() => { onAction?.("email"); onChanged?.(); }} />
      )}
      {open === "email" && target !== "bi" && (
        <O365ComposeModal logScope={scope} open initialTo={contactEmail ?? ""} recipientName={contactName ?? undefined} onClose={close} onSent={() => { onAction?.("email"); onChanged?.(); }} />
      )}
      {open === "brief" && scope.kind === "contact" && (
        <PreCallBrief contactId={scope.id} onClose={close} onCall={contactPhone ? () => { import("@/dialer/actions").then(({ startOutboundPstn }) => { void startOutboundPstn(contactPhone, { contactId: scope.id, contactName: contactName ?? null, source: "actionbar" }); }); } : undefined} />
      )}
      {open === "call" && (scope.kind !== "contact" || target === "bi") && (
        <CallPopup scope={scope} target={target} defaultPhone={contactPhone} onClose={close} onLogged={() => { onAction?.("call"); onChanged?.(); }} />
      )}
      {open === "sms" && scope.kind === "contact" && (
        <SmsPopup contactId={scope.id} defaultPhone={contactPhone} onClose={close} onSent={() => { onAction?.("sms"); onChanged?.(); }} />
      )}
      {open === "task" && (
        <TaskModal
          contact={scope.kind === "contact" ? { id: scope.id, name: contactName ?? null, email: contactEmail ?? null, phone: contactPhone ?? null } : null}
          companyId={scope.kind === "company" ? scope.id : null}
          onClose={close}
          onCreated={() => { onAction?.("task"); onChanged?.(); close(); }}
        />
      )}
      {open === "meeting" && (
        <MeetingPopup scope={scope} target={target} defaultPhone={contactPhone} defaultEmail={contactEmail} defaultName={contactName} onClose={close} onCreated={() => { onAction?.("meeting"); onChanged?.(); }} />
      )}
    </>
  );
}

const menu: CSSProperties = { position: "absolute", top: "100%", right: 0, zIndex: 40, marginTop: 4, minWidth: 210, background: "var(--ui-surface-strong, #fff)", border: "1px solid var(--ui-border)", borderRadius: 8, boxShadow: "0 8px 24px rgba(0,0,0,0.15)", padding: 4, display: "flex", flexDirection: "column" };
function MenuItem({ label, onClick, testId, danger, disabled }: { label: string; onClick: () => void; testId?: string; danger?: boolean; disabled?: boolean }): JSX.Element {
  return <button type="button" role="menuitem" data-testid={testId} disabled={disabled} onClick={onClick}
    style={{ textAlign: "left", background: "none", border: "none", padding: "8px 10px", fontSize: 13, borderRadius: 6, cursor: disabled ? "default" : "pointer", color: danger ? "var(--ui-text-danger, #b91c1c)" : "var(--ui-text)" }}>{label}</button>;
}
function ActionBtn({ label, onClick, testId, danger, disabled, title }: { label: string; onClick: () => void; testId?: string; danger?: boolean; disabled?: boolean; title?: string }): JSX.Element {
  return <button onClick={onClick} disabled={disabled} title={title} data-testid={testId} style={{ ...(danger ? { ...btn, borderColor: "var(--ui-text-danger)", color: "var(--ui-text-danger)" } : btn), ...(disabled ? { opacity: 0.45, cursor: "not-allowed" } : {}) }}>{label}</button>;
}

const row: CSSProperties = { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 };
const btn: CSSProperties = {
  background: "var(--ui-surface-strong)", color: "var(--ui-text)", border: "1px solid var(--ui-border)",
  borderRadius: 6, padding: "10px 14px", minHeight: 44, cursor: "pointer", fontSize: 13,
};
