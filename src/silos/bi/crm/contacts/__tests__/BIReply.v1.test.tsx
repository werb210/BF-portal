// BF_PORTAL_BI_REPLY_v1 - Insurance emails and replies get a Reply button; flow emails show their subject, not "(no subject)".
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const h = vi.hoisted(() => ({ apiFn: vi.fn() as any, composed: [] as any[] }));
vi.mock("@/api", () => ({ api: h.apiFn, default: h.apiFn }));
vi.mock("@/components/communications/O365ComposeModal", () => ({
  default: (p: any) => { h.composed.push(p); return <div data-testid="composer">{p.initialTo} | {p.initialSubject}</div>; },
}));

import { BIContactCommsFeed, BIContactTimeline } from "@/silos/bi/crm/contacts/BIContactPanels";

const reply = { contactId: "c1", email: "jane@bank.test", name: "Jane Doe" };

describe("BI reply", () => {
  it("shows a flow email's subject and replies to the contact with Re:", async () => {
    h.apiFn.mockImplementation(async (path: string) => (path.endsWith("/activity")
      ? { items: [{ id: "e1", event_type: "email", body: "Brokers - United States: PGicover's summary, for your clients", meta: { direction: "sent" }, created_at: "2026-12-10T19:52:44Z" }] }
      : {}));
    render(<BIContactCommsFeed contactId="c1" reply={reply} />);
    expect(await screen.findByText("Brokers - United States: PGicover's summary, for your clients")).toBeTruthy();
    expect(screen.queryByText("(no subject)")).toBeNull();
    fireEvent.click(screen.getByTestId("bi-reply"));
    expect(screen.getByTestId("composer").textContent).toBe("jane@bank.test | Re: Brokers - United States: PGicover's summary, for your clients");
  });

  it("puts Reply on a 'replied by email' note in the timeline", async () => {
    h.apiFn.mockImplementation(async (path: string) => (path.endsWith("/timeline")
      ? { events: [{ id: "n1", event_type: "note", body: "Replied by email. The emails have stopped for them.", occurred_at: "2026-12-10T19:10:43Z" },
                   { id: "n2", event_type: "import", body: "Added from a list import", occurred_at: "2026-11-29T17:55:49Z" }] }
      : {}));
    render(<BIContactTimeline contactId="c1" reply={reply} />);
    expect(await screen.findByText(/Replied by email/)).toBeTruthy();
    expect(screen.getAllByTestId("bi-reply")).toHaveLength(1);
  });

  it("shows no Reply when the contact has no email", async () => {
    h.apiFn.mockImplementation(async () => ({ items: [{ id: "e1", event_type: "email", body: "Hello", meta: {}, created_at: "2026-12-10T19:52:44Z" }] }));
    render(<BIContactCommsFeed contactId="c1" reply={{ contactId: "c1", email: null }} />);
    expect(await screen.findByText("Hello")).toBeTruthy();
    expect(screen.queryByTestId("bi-reply")).toBeNull();
  });
});
