// BF_PORTAL_PARTNER_TRACKER_v1
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const tracker = vi.fn();
const setTrained = vi.fn(async () => ({ trained: true }));
vi.mock("@/api/biLenders", () => ({ biLendersApi: { partnerTracker: () => tracker(), setTrained: (...a: unknown[]) => (setTrained as any)(...a) } }));
vi.mock("react-hot-toast", () => ({ default: { error: vi.fn(), success: vi.fn() } }));
import PartnerTracker from "../PartnerTracker";

describe("partner tracker", () => {
  it("shows the funnel and each partner's next step, and ticks trained", async () => {
    tracker.mockResolvedValue({ funnel: { replied: 5, demo: 2, signed: 1 }, partners: [
      { id: "l1", company_name: "A Bank", contact_full_name: "Jo", stage: "signed", next_step: "Book their training call", days_in_stage: 10, referrals_total: 0, referrals_90d: 0, policies: 0, trained_at: null },
    ] });
    render(<PartnerTracker />);
    expect(await screen.findByText("A Bank")).toBeTruthy();
    expect(screen.getByText("Book their training call")).toBeTruthy();
    expect(screen.getByText("5")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("A Bank trained"));
    await waitFor(() => expect(setTrained).toHaveBeenCalledWith("l1", true));
  });
});
