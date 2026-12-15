import { useState, type CSSProperties } from "react";
import type { Scope } from "@/api/crm";
import { NotePopup } from "./popups/NotePopup";
import O365ComposeModal from "@/components/communications/O365ComposeModal";
import { CallPopup } from "./popups/CallPopup";
import { SmsPopup } from "./popups/SmsPopup";
import TaskModal from "@/components/tasks/TaskModal";
import { MeetingPopup } from "./popups/MeetingPopup";
import { EmailLogPopup } from "./popups/EmailLogPopup"; // BF_PORTAL_v789_BI_ACTIVITY
import { logBiActivity, type CrmTarget } from "@/api/biCrmActivity";

type Action = "note" | "email" | "call" | "sms" | "task" | "meeting" | "logemail";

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
  const close = (): void => setOpen(null);

  return (
    <>
      <div style={row}>
        {onEdit && <ActionBtn label="Edit" onClick={onEdit} testId={editTestId} />}
        {onDelete && <ActionBtn label={deleting ? "Deleting\u2026" : "Delete"} onClick={onDelete} disabled={deleting} danger testId={deleteTestId} />}
        {/* BF_PORTAL_BLOCK_v751_CRM_GOOGLE_BUTTON */}
        {(googleQuery ?? contactName) && (
          <ActionBtn
            label="Google"
            onClick={() => {
              const q = (googleQuery ?? contactName ?? "").trim();
              if (q) window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`, "_blank", "noopener,noreferrer");
            }}
            testId="crm-google-search"
          />
        )}
        {/* BF_PORTAL_CLARITY_REVERT_v172 - Clarity has no working per-session
            playback deep link (the /player/<project>/<user>/<session> URL renders
            blank even when correctly formed), so the v170 "open the exact
            recording" path is dropped. Back to the v163 behaviour: open the
            project's recordings dashboard and copy the phone digits so the staffer
            can filter/search for this contact's session. */}
        {contactPhone && (
          <ActionBtn
            label="Clarity"
            testId="crm-clarity-recordings"
            onClick={() => {
              const digits = String(contactPhone ?? "").replace(/[^0-9]/g, "");
              try { if (digits && navigator.clipboard) void navigator.clipboard.writeText(digits); } catch { /* clipboard optional */ }
              window.open("https://clarity.microsoft.com/projects/view/x8jrwbuviw/impressions", "_blank", "noopener,noreferrer");
            }}
          />
        )}
        <ActionBtn label="Note" onClick={() => setOpen("note")} />
        <ActionBtn label="Email" onClick={() => setOpen("email")} />
        {target === "bi" && <ActionBtn label="Log email" onClick={() => setOpen("logemail")} testId="crm-log-email" />}
        <ActionBtn
          label="Call"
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
        {target === "bi" && scope.kind === "contact" && (
          <ActionBtn label="Log call" onClick={() => setOpen("call")} testId="crm-log-call" />
        )}
        {scope.kind === "contact" && (
          <ActionBtn label="SMS" onClick={() => setOpen("sms")} />
        )}
        <ActionBtn label="Task" onClick={() => setOpen("task")} />
        <ActionBtn label="Meeting" onClick={() => setOpen("meeting")} />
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

function ActionBtn({ label, onClick, testId, danger, disabled }: { label: string; onClick: () => void; testId?: string; danger?: boolean; disabled?: boolean }): JSX.Element {
  return <button onClick={onClick} disabled={disabled} data-testid={testId} style={danger ? { ...btn, borderColor: "var(--ui-text-danger)", color: "var(--ui-text-danger)" } : btn}>{label}</button>;
}

const row: CSSProperties = { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 };
const btn: CSSProperties = {
  background: "var(--ui-surface-strong)", color: "var(--ui-text)", border: "1px solid var(--ui-border)",
  borderRadius: 6, padding: "10px 14px", minHeight: 44, cursor: "pointer", fontSize: 13,
};
