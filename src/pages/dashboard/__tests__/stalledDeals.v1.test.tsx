// BF_PORTAL_STALLED_DEALS_v1
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const get = vi.fn();
vi.mock("@/api", () => ({ api: { get: (...a: unknown[]) => get(...a) } }));
import StalledDealsCard from "../StalledDealsCard";
import { withStalledCardOnce } from "../DashboardHome";

describe("stalled deals card", () => {
  it("shows my stalled files with the next step, and everyone's on request", async () => {
    get.mockResolvedValue({ items: [{ applicationId: "a1", businessName: "Acme", action: "Chase the lender - no reply in 2 days", reason: "Sent to 2 lender(s), no answer yet", priority: 85, stage: "Off to Lender" }] });
    render(<MemoryRouter><StalledDealsCard /></MemoryRouter>);
    expect(await screen.findByText("Acme")).toBeTruthy();
    expect(screen.getByText("Chase the lender - no reply in 2 days")).toBeTruthy();
    expect(get).toHaveBeenCalledWith("/api/next-actions?mine=1");
    fireEvent.click(screen.getByText("Everyone"));
    await waitFor(() => expect(get).toHaveBeenLastCalledWith("/api/next-actions"));
  });
  it("is added once, under the Team card", () => {
    const out = withStalledCardOnce([{ id: "dash_kpis", report: "dash_kpis", size: "full" }, { id: "dash_team", report: "dash_team", size: "full" }] as any, false);
    expect(out.cards.map((c) => c.report)).toEqual(["dash_kpis", "dash_team", "dash_stalled"]);
    expect(withStalledCardOnce(out.cards, false).added).toBe(false);
    expect(withStalledCardOnce([], true).added).toBe(false);
  });
});
