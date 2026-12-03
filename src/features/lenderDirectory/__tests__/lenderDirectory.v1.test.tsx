// BF_PORTAL_LENDER_DIRECTORY_v1 - directory search, proposed-change review and the application card's directory tab.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const row = (id: string, company: string, extra: Record<string, unknown> = {}) => ({
  lender_id: id, company, type: "bank", country: "US", hq_state: "MT", website: null, accepts_broker_deals: "yes", broker_submission: null,
  broker_submission_contact: null, contact: { name: null, title: null, email: "deals@x.test", phone: null }, application_url: null,
  bf_portal_lender_id: null, lends_in: ["MT"], products: [{ product: "SBA_7A", min_amount: 50000, max_amount: 5000000, currency: "USD" }], score: 80,
  reasons: [{ label: "Funds in Montana", status: "pass" }, { label: "Credit score not published", status: "unknown" }], ...extra,
});
const dir = vi.hoisted(() => ({
  facets: vi.fn(), search: vi.fn(), changes: vi.fn(), apply: vi.fn(), reject: vi.fn(), matches: vi.fn(), seen: vi.fn(), outcome: vi.fn(),
  lender: vi.fn(), addToBf: vi.fn(), importRows: vi.fn(), propose: vi.fn(), changeSets: vi.fn(), setChanges: vi.fn(),
}));
let role = "Admin";
vi.mock("../api", async (orig) => ({ ...(await orig<Record<string, unknown>>()), dirApi: dir, downloadDirectoryCsv: vi.fn() }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { role } }) }));

const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);

beforeEach(() => {
  role = "Admin";
  Object.values(dir).forEach((f) => f.mockReset());
  try { sessionStorage.clear(); } catch { /* ignore */ }
  dir.facets.mockResolvedValue({ total: 2, types: { bank: 2 }, products: { SBA_7A: 2 }, countries: { US: 2 }, broker: {}, last_import: null, pending_changes: 1 });
  dir.search.mockResolvedValue({ total: 2, by_type: { bank: 2 }, by_broker: { yes: 2 }, rows: [row("a", "Big Sky Bank"), row("b", "Glacier Bank")] });
  dir.seen.mockResolvedValue({ ok: true });
});

describe("Lender directory page", () => {
  it("lists every lender that funds in a state for a product, with the reasons", async () => {
    const { default: Page } = await import("../LenderDirectoryPage");
    wrap(<Page />);
    expect(await screen.findByText("Big Sky Bank")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Funds in (state / province)"), { target: { value: "MT" } });
    fireEvent.change(screen.getByLabelText("Product"), { target: { value: "SBA_GOVERNMENT" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(dir.search).toHaveBeenLastCalledWith(expect.objectContaining({ region: "MT", product: "SBA_GOVERNMENT", broker: "" }), 0, 50));
    await waitFor(() => expect(screen.getByTestId("dir-total")).toHaveTextContent("2 lenders"));
    expect(screen.getAllByText(/Funds in Montana/).length).toBeGreaterThan(0);
  });

  it('"Everyone" includes lenders that refuse broker deals', async () => {
    const { default: Page } = await import("../LenderDirectoryPage");
    wrap(<Page />);
    await screen.findByText("Big Sky Bank");
    fireEvent.change(screen.getByLabelText("Broker deals"), { target: { value: "all" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(dir.search).toHaveBeenLastCalledWith(expect.objectContaining({ broker: "yes,referral_only,unknown,no" }), 0, 50));
  });

  it("lists the lenders that can offer PGI under OCC 1194, with the label on each", async () => {
    dir.search.mockResolvedValue({ total: 1, by_type: { bank: 1 }, by_broker: { yes: 1 }, rows: [row("a", "Big Sky Bank", { occ_1194_eligible: "yes" })] });
    const { default: Page } = await import("../LenderDirectoryPage");
    wrap(<Page />);
    expect(await screen.findByText("PGI: eligible (OCC 1194)")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("PGI (OCC 1194)"), { target: { value: "yes" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(dir.search).toHaveBeenLastCalledWith(expect.objectContaining({ occ: "yes" }), 0, 50));
  });

  it("lists every waiting batch with its size, shows was → new, and accepts a whole batch", async () => {
    const set = { set_id: "s1", source: "research", title: "Montana banks", submitted_name: null, submitted_email: null, created_at: "2026-12-02T00:00:00Z",
      pending: 4200, new_lenders: 0, lender_updates: 4200, product_changes: 0 };
    dir.changeSets.mockResolvedValue({ rows: [set, { ...set, set_id: "s2", title: "New lenders 09", pending: 2841, new_lenders: 2841, lender_updates: 0 }], total: 7041 });
    dir.setChanges.mockResolvedValue({ rows: [{ id: "c1", set_id: "s1", lender_id: "a", company: "Big Sky Bank", kind: "update_lender", product: null,
      before: { website: "old.test" }, after: { website: "bigsky.test" }, source_url: "https://src.test", status: "pending", created_at: "2026-12-02T00:00:00Z",
      source: "research", title: "Montana banks", submitted_name: null, submitted_email: null }] });
    dir.apply.mockResolvedValue({ applied: 4200, failed: 0 });
    const { default: Page } = await import("../LenderDirectoryPage");
    wrap(<Page />);
    fireEvent.click(await screen.findByRole("tab", { name: "Proposed changes (1)" }));
    expect(await screen.findByText("7,041 changes waiting in 2 batches")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Montana banks/ }));
    expect(await screen.findByText("old.test")).toBeInTheDocument();
    expect(screen.getByText("bigsky.test")).toBeInTheDocument();
    expect(screen.getByText(/Showing 1 of 4,200/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Accept all" })[0]!);
    await waitFor(() => expect(dir.apply).toHaveBeenCalledWith([], ["s1"]));
    expect(await screen.findByText("Accepted 4,200.")).toBeInTheDocument();
  });

  it("staff see proposed changes but cannot accept them, and have no Import tab", async () => {
    role = "Staff";
    dir.changeSets.mockResolvedValue({ rows: [{ set_id: "s1", source: "lender", title: "Big Sky Bank: update from Pat", submitted_name: "Pat", submitted_email: "pat@bigsky.test",
      created_at: "2026-12-02T00:00:00Z", pending: 1, new_lenders: 0, lender_updates: 1, product_changes: 0 }], total: 1 });
    const { default: Page } = await import("../LenderDirectoryPage");
    wrap(<Page />);
    expect(screen.queryByRole("tab", { name: "Import" })).toBeNull();
    fireEvent.click(await screen.findByRole("tab", { name: "Proposed changes (1)" }));
    expect(await screen.findByText(/An Admin accepts or rejects/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accept all" })).toBeNull();
  });
});

describe("Application card - Lender directory tab", () => {
  it("shows the matches, marks new lenders and records an outcome", async () => {
    dir.matches.mockResolvedValue({ inputs: { region: "MT", products: ["SBA_7A"], amount: 250000 }, total: 2, new_lender_ids: ["b"], computed_at: "2026-12-02T00:00:00Z",
      matches: [row("a", "Big Sky Bank"), row("b", "Glacier Bank")] });
    dir.outcome.mockResolvedValue({ ok: true });
    const { default: Tab } = await import("../DirectoryMatchesTab");
    wrap(<Tab applicationId="app-1" />);
    expect(await screen.findByText(/2 directory lenders could fit/)).toBeInTheDocument();
    expect(screen.getByText(/\$250,000/)).toBeInTheDocument();
    expect(screen.getAllByText("New")).toHaveLength(1);
    await waitFor(() => expect(dir.seen).toHaveBeenCalledWith("app-1"));
    fireEvent.change(screen.getAllByLabelText("Record what happened")[0]!, { target: { value: "submitted" } });
    await waitFor(() => expect(dir.outcome).toHaveBeenCalledWith(expect.objectContaining({ lender_id: "a", application_id: "app-1", outcome: "submitted", region: "MT" })));
    fireEvent.click(screen.getByRole("button", { name: "Match again" }));
    await waitFor(() => expect(dir.matches).toHaveBeenLastCalledWith("app-1", true));
  });
});
