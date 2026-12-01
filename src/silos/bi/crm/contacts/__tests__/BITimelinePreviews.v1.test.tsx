// BF_PORTAL_BI_TIMELINE_PREVIEWS_v1 - long BI timeline items get a one-line summary from BI-Server; short ones are not asked about.
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ apiFn: vi.fn() as any }));
vi.mock("@/api", () => ({ api: h.apiFn, default: h.apiFn }));

import { BIContactTimeline } from "@/silos/bi/crm/contacts/BIContactPanels";

const long = "We went through the personal guarantee quote and the lender wants it bound before funding. ".repeat(3);

describe("BI timeline previews", () => {
  it("shows the summary above a long item and asks only about long items", async () => {
    h.apiFn.mockImplementation(async (path: string, init?: { method?: string; body?: { ids: string[] } }) => {
      if (path.endsWith("/timeline")) return { events: [
        { id: "a1", event_type: "email", body: long, occurred_at: "2026-05-02T10:00:00Z" },
        { id: "a2", event_type: "note", body: "Left a voicemail.", occurred_at: "2026-05-01T10:00:00Z" },
      ] };
      if (path === "/api/v1/bi/crm/activity-previews" && init?.method === "POST") return { data: { a1: "Lender wants the PGI bound before funding." } };
      return {};
    });
    render(<BIContactTimeline contactId="c1" />);
    expect(await screen.findByTestId("bi-timeline-preview")).toHaveTextContent("Lender wants the PGI bound before funding.");
    const call = h.apiFn.mock.calls.find((c: any[]) => c[0] === "/api/v1/bi/crm/activity-previews");
    expect(call[1].body.ids).toEqual(["a1"]);
    await waitFor(() => expect(screen.getAllByTestId("bi-timeline-preview")).toHaveLength(1));
  });
});
