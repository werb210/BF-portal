// BF_PORTAL_SCHEDULED_EMAIL_CANCEL_v1 - a scheduled email shows "Scheduled for ..." with Cancel, not "Sent".
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ del: vi.fn(async (_u: string) => ({})), emails: [] as any[] }));
const del = h.del;
vi.mock("@/api", () => {
  const get = vi.fn(async (url: string) => {
    if (url.endsWith("/emails")) return { items: h.emails };
    if (url.endsWith("/calls")) return { items: [] };
    if (url === "/api/o365/mail/scheduled") return { items: [{ id: "s1", subject: "Thoughts", to_preview: "rtomilson@clarkhill.com", send_at: "2026-12-14T20:10:00Z" }] };
    return [];
  });
  return { api: Object.assign(get, { get, post: vi.fn(async () => ({})), patch: vi.fn(async () => ({})), put: vi.fn(async () => ({})), delete: h.del }) };
});
vi.mock("@/api/crm", () => ({ crmApi: { timeline: vi.fn(async () => []), getContact: vi.fn(async () => ({})), sharedMailboxes: vi.fn(async () => ({ mine: null, shared: [] })) } }));
import { UnifiedTimeline } from "../UnifiedTimeline";
import { ScheduledEmails } from "../ScheduledEmails";

beforeEach(() => { del.mockClear(); vi.spyOn(window, "confirm").mockReturnValue(true); });

describe("scheduled emails", () => {
  it("the contact shows Scheduled for, with Cancel", async () => {
    h.emails = [{ id: "e1", subject: "Thoughts", created_at: "2026-12-13T22:38:59Z", scheduled_email_id: "s1", scheduled_for: "2026-12-14T20:10:00Z", schedule_status: "pending" }];
    render(<UnifiedTimeline contactId="c1" scope={{ kind: "contact", id: "c1" }} />);
    const row = await screen.findByTestId("email-scheduled");
    expect(row.textContent).toContain("Scheduled for");
    expect(row.textContent).not.toContain("Sent");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(del).toHaveBeenCalledWith("/api/o365/mail/scheduled/s1"));
  });
  it("a sent email still says Sent", async () => {
    h.emails = [{ id: "e2", subject: "Hello", created_at: "2026-12-13T22:38:59Z", schedule_status: "sent" }];
    render(<UnifiedTimeline contactId="c1" scope={{ kind: "contact", id: "c1" }} />);
    expect(await screen.findByText("Sent")).toBeTruthy();
  });
  it("Communications > Scheduled lists them with Cancel", async () => {
    render(<ScheduledEmails />);
    expect(await screen.findByText("rtomilson@clarkhill.com")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(del).toHaveBeenCalledWith("/api/o365/mail/scheduled/s1"));
  });
});
