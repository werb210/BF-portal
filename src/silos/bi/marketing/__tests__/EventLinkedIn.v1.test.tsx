// BF_PORTAL_BI_EVENTS_LINKEDIN_v1
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.fn();
vi.mock("@/api", () => ({ api: (...a: unknown[]) => api(...a) }));
import EventLinkedIn from "../tabs/EventLinkedIn";

const ev = { id: "11111111-1111-4111-8111-111111111111", name: "CBA Expo", starts_on: "2027-03-10", ends_on: "2027-03-12", venue: "Convention Center", city: "Austin", region: "TX", country: "US", website: null, goal: "Meet bank lenders" };

describe("Publish a BI event on LinkedIn", () => {
  it("creates the LinkedIn event for the chosen page and saves its link on the BI event", async () => {
    api.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
      if (path === "/api/linkedin-ads/status") return { ok: true, connected: true, organizations: [{ id: "77", name: "Boreal Risk Management" }] };
      if (path === "/api/linkedin-ads/events" && init?.method === "POST") return { ok: true, event_id: "7123", url: "https://www.linkedin.com/events/7123/", posted: true };
      throw new Error("unexpected " + path);
    });
    const published = vi.fn(async () => undefined);
    render(<EventLinkedIn event={ev} onPublished={published} />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Publish on LinkedIn" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Publish on LinkedIn" }));
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(published).toHaveBeenCalledWith("7123", "https://www.linkedin.com/events/7123/"));
    const body = JSON.parse(String(api.mock.calls.find((c) => c[0] === "/api/linkedin-ads/events")![1].body));
    expect(body).toMatchObject({ silo: "BI", bi_event_id: ev.id, organization_id: "77", format: "in_person", address: { city: "Austin", country: "US" } });
  });

  it("shows the link once the event is on LinkedIn", () => {
    api.mockResolvedValue({ ok: true, connected: true, organizations: [] });
    render(<EventLinkedIn event={{ ...ev, linkedin_event_url: "https://www.linkedin.com/events/7123/" }} onPublished={async () => undefined} />);
    expect(screen.getByRole("link", { name: "open the event" }).getAttribute("href")).toBe("https://www.linkedin.com/events/7123/");
  });
});
