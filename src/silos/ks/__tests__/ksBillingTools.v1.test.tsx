// BF_PORTAL_KS_BILLING_TOOLS_v1 - pause billing, pay link and the MRR report card.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

const ks = vi.hoisted(() => ({
  payLink: vi.fn(async () => ({ link: "https://invoice.stripe.test/in_1" })),
  sendPaymentReminder: vi.fn(async () => ({ ok: true, link: "https://invoice.stripe.test/in_1" })),
  pauseBilling: vi.fn(async () => ({ ok: true })),
  resumeBilling: vi.fn(async () => ({ ok: true })),
}));
vi.mock("../ksApi", async (orig) => ({ ...(await orig<Record<string, unknown>>()), ksApi: ks }));
vi.mock("../ksUi", async (orig) => ({ ...(await orig<Record<string, unknown>>()), confirmAction: vi.fn(async () => true) }));

const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
const licensee = { id: "l1", company_name: "Acme", contact_email: "a@acme.test", stripe_subscription_id: "sub_1" } as any;

describe("Keystone billing tools", () => {
  it("pauses billing until a date and shows the pay link", async () => {
    const { BillingTools } = await import("../KsLicenseeDetail");
    wrap(<BillingTools l={licensee} />);
    fireEvent.change(screen.getByLabelText("Resume on"), { target: { value: "2027-03-01" } });
    fireEvent.click(screen.getByTestId("ks-pause"));
    await waitFor(() => expect(ks.pauseBilling).toHaveBeenCalledWith("l1", { reason: undefined, resume_on: "2027-03-01" }));
    fireEvent.click(screen.getByTestId("ks-pay-link"));
    expect(await screen.findByText("https://invoice.stripe.test/in_1")).toBeInTheDocument();
  });

  it("offers Resume when billing is paused", async () => {
    const { BillingTools } = await import("../KsLicenseeDetail");
    wrap(<BillingTools l={{ ...licensee, billing_paused_at: "2026-12-01T00:00:00Z" }} />);
    expect(screen.getByTestId("ks-billing-paused")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("ks-resume"));
    await waitFor(() => expect(ks.resumeBilling).toHaveBeenCalledWith("l1"));
  });

  it("shows MRR, ARR, plans and the lists", async () => {
    const { MrrReport } = await import("../KsDashboard");
    wrap(<MrrReport r={{ currency: "CAD", mrr: 1194, arr: 14328, paying: 2, by_plan: [{ plan: "growth", licensees: 2, mrr: 1194 }], new_this_month: [{ id: "a", company_name: "NewCo", mrr: 597 }], lost_this_month: [], paused: [], past_due: [], trend: [] }} />);
    expect(screen.getByTestId("ks-mrr-report")).toHaveTextContent("Growth");
    expect(screen.getByText("NewCo")).toBeInTheDocument();
  });
});
