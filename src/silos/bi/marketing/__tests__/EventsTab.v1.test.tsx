// BF_PORTAL_BI_MARKETING_EVENTS_v1
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.fn();
vi.mock("@/api", () => ({ api: (...a: unknown[]) => api(...a) }));
import EventsTab from "../tabs/EventsTab";

const event = { id: "e1", name: "CBA Expo", kind: "trade_show", status: "planning", starts_on: "2027-03-10", ends_on: "2027-03-12", city: "Austin", region: "TX",
  country: "US", venue: null, website: null, owner_name: null, budget_cents: null, spent_cents: null, goal: null, notes: null,
  tasks_total: 6, tasks_done: 1, contacts_total: 2, follow_ups_open: 2, follow_ups_due: 1 };

describe("BI marketing events tab", () => {
  it("lists events, shows follow-ups due, and adds a person met", async () => {
    api.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
      if (path === "/api/v1/bi/marketing-events") return { ok: true, events: [event] };
      if (path === "/api/v1/bi/marketing-events/e1/people" && init?.method === "POST") {
        return { ok: true, registered: 1, event, tasks: [], people: [{ id: "p1", contact_id: "c1", audience: "bank", met_at: "2027-03-11", notes: null,
          follow_up_on: "2027-03-14", followed_up_at: null, followed_up_by: null, follow_up_note: null, full_name: "Jane Banker", email: "jane@bank.com",
          phone: null, title: null, company: "First Bank", on_register: true }] };
      }
      return { ok: true, event, tasks: [{ id: "t1", title: "Register or book the booth", due_on: "2027-01-24", done_at: null, done_by: null }], people: [] };
    });
    render(<EventsTab />);
    await waitFor(() => expect(screen.getByText("CBA Expo")).toBeTruthy());
    expect(screen.getByTestId("bi-events-due").textContent).toContain("1 follow-up due");
    fireEvent.click(screen.getByTestId("bi-event-row"));
    await waitFor(() => expect(screen.getByText("Register or book the booth")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Jane Banker" } });
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "First Bank" } });
    fireEvent.click(screen.getByTestId("bi-event-add-person"));
    await waitFor(() => expect(screen.getByText("Added. Their firm is now on the PGI register.")).toBeTruthy());
    expect(screen.getByText("On register")).toBeTruthy();
    const post = api.mock.calls.find((c) => c[0] === "/api/v1/bi/marketing-events/e1/people")!;
    expect(JSON.parse(post[1].body)).toMatchObject({ full_name: "Jane Banker", company: "First Bank", audience: "lender" });
  });
});
