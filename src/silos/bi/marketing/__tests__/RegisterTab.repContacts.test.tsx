// BF_PORTAL_REP_REGISTER_v1 - rep contacts and the rep who introduced each firm show on the PGI register tab.
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.fn();
vi.mock("@/api", () => ({ api: (...a: unknown[]) => api(...a) }));
import RegisterTab from "../tabs/RegisterTab";

describe("PGI register tab: rep contacts", () => {
  it("shows who introduced each firm and lists every rep contact", async () => {
    api.mockResolvedValue({
      ok: true, links: [],
      rows: [{ company_id: "c1", company: "Lone Star Bank", city: null, region: null, country: "US", registered_at: "2026-11-30T00:00:00Z", registered_reason: "met Anthony Allen",
        first_emailed: null, first_clicked: null, first_replied: null, first_call: null, intake_opened: null, intake_sent: null, existing_agreement: null,
        existing_agreement_with: null, stage: "Engaged", people: [], rep_name: "Anthony Allen" }],
      rep_contacts: [{ id: "f1", rep_id: "r1", rep_name: "Anthony Allen", audience: "broker", full_name: "Bo Broker", company_name: "Deal Brokers", title: null,
        email: "bo@deal.test", phone_e164: null, source: "manual", added_at: "2026-11-30T00:00:00Z", stage: "Emailed", on_register: false, credited_to_rep: false, registered_at: null }],
    });
    render(<RegisterTab />);
    await waitFor(() => expect(screen.getByText("Introduced by")).toBeTruthy());
    expect(screen.getAllByText("Anthony Allen").length).toBeGreaterThan(1);
    expect(screen.getByText("Bo Broker")).toBeTruthy();
    expect(screen.getByText("Brokers not yet")).toBeTruthy();
    fireEvent.click(screen.getByText("Carrier preview"));
    expect(screen.queryByText(/Anthony Allen|Bo Broker/)).toBeNull();
    expect(screen.getByText(/Introduction by Boreal Risk Management/)).toBeTruthy();
  });
});
