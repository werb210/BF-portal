import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";

const data = {
  days: 30,
  linkedin: { totals: { invites: 10, accepted: 4, messages: 6, replies: 2, acceptance_rate: 40 }, byPerson: [{ name: "Andrew", invites: 10, accepted: 4, messages: 6, replies: 2, acceptance_rate: 40 }], bySequence: [] },
  email: { totals: { campaigns: 1, sent: 200, open_rate: 30, click_rate: 10, bounced: 10, unsubscribed: 1 }, campaigns: [{ subject: "PGI for lenders", sent_at: "2026-12-20T00:00:00Z", sent: 200, opened: 57, clicked: 19, open_rate: 30, click_rate: 10, bounced: 10, unsubscribed: 1 }] },
  funnel: { total: { sent: 100, opened: 50, clicked: 10, replied: 5, responded: 4, initial_call: 2, demo: 1, signed_up: 1 }, leaks: { unanswered: 1, avg_reply_hours: 72 }, byFlow: [], registered: 3 },
  lenders: [{ company: "First Bank", contacts: 3, opened: 2, clicked: 1, replied: 1, meetings: 0, signed_up: 0, last_activity: null }],
};
const apiMock = vi.fn(async () => data);
vi.mock("@/api", () => ({ api: (...a: unknown[]) => apiMock(...(a as [])) }));

import BIMarketingCard, { isBIMarketingKey } from "../BIMarketingReports";

describe("BI marketing report cards", () => {
  beforeEach(() => apiMock.mockClear());
  it("knows its four keys", () => {
    expect(["bi_mkt_linkedin", "bi_mkt_email", "bi_mkt_funnel", "bi_mkt_lenders"].every(isBIMarketingKey)).toBe(true);
    expect(isBIMarketingKey("bi_insurance")).toBe(false);
  });
  it("shows LinkedIn by person", async () => {
    render(<BIMarketingCard report="bi_mkt_linkedin" days={31} />);
    const card = await screen.findByTestId("bi-mkt-linkedin");
    expect(within(card).getByText("Andrew")).toBeTruthy();
    expect(within(card).getAllByText("40%").length).toBeGreaterThan(0);
  });
  it("shows campaigns, the funnel and lenders", async () => {
    render(<><BIMarketingCard report="bi_mkt_email" days={32} /><BIMarketingCard report="bi_mkt_funnel" days={32} /><BIMarketingCard report="bi_mkt_lenders" days={32} /></>);
    expect(within(await screen.findByTestId("bi-mkt-email")).getByText("PGI for lenders")).toBeTruthy();
    expect((await screen.findByTestId("bi-mkt-funnel")).textContent).toContain("3 days");
    expect(within(await screen.findByTestId("bi-mkt-lenders")).getByText("First Bank")).toBeTruthy();
    expect(apiMock).toHaveBeenCalledTimes(1); // one request shared by the cards
  });
});
