// BF_PORTAL_QBO_CLIENT_INVOICE_v1 - Settings -> QuickBooks client invoices (wire instructions, the deposit account read
// from QuickBooks, days to pay) and the card's invoice status (emailed to, due, what is left, overdue, not emailed).
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  status: vi.fn(), connect: vi.fn(), disconnect: vi.fn(), saveTaxCode: vi.fn(), saveSettings: vi.fn(), accounts: vi.fn(), invoice: vi.fn(), retry: vi.fn(),
}));
vi.mock("../quickbooksApi", async () => ({ ...(await vi.importActual<any>("../quickbooksApi")), quickbooksApi: h }));

import QuickBooksCard from "../QuickBooksCard";
import QuickBooksInvoiceBadge, { invoiceLabel } from "../QuickBooksInvoiceBadge";

const connected = {
  ok: true, configured: true, connected: true, environment: "production", missing: [],
  connection: { realmId: "9341452", companyName: "Boreal Financial", connectedAt: "2027-01-02T00:00:00Z", connectedByName: "Todd", refreshExpiresAt: null, environment: "production" },
  invoices: { open: 0, paid: 0, failed: 0 }, settings: { taxCode: null, wireInstructions: null, depositAccountId: null, dueDays: 15 },
};

beforeEach(() => { Object.values(h).forEach((f) => f.mockReset()); });

describe("Settings -> QuickBooks -> Client invoices", () => {
  it("lists the QuickBooks bank accounts and saves the wire instructions, the account and the days to pay", async () => {
    h.status.mockResolvedValue(connected);
    h.accounts.mockResolvedValue({ ok: true, accounts: [{ id: "35", name: "RBC Business Chequing", currency: "CAD" }] });
    h.saveSettings.mockResolvedValue({ ok: true, settings: {} });
    render(<QuickBooksCard />);
    expect(await screen.findByTestId("quickbooks-invoice-settings")).toBeInTheDocument();
    expect(screen.getByText(/goes out without payment details/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("option", { name: "RBC Business Chequing (CAD)" })).toBeInTheDocument());
    fireEvent.change(screen.getByTestId("quickbooks-wire"), { target: { value: "Wire to 2630108 Alberta Ltd." } });
    fireEvent.change(screen.getByTestId("quickbooks-deposit"), { target: { value: "35" } });
    fireEvent.change(screen.getByTestId("quickbooks-due-days"), { target: { value: "10" } });
    fireEvent.click(screen.getByTestId("quickbooks-invoice-save"));
    await waitFor(() => expect(h.saveSettings).toHaveBeenCalledWith({ wireInstructions: "Wire to 2630108 Alberta Ltd.", depositAccountId: "35", dueDays: 10 }));
    expect(await screen.findByTestId("quickbooks-invoice-msg")).toHaveTextContent("Invoice settings saved.");
  });

  it("refuses days to pay that are not 0 to 120, and is not shown until QuickBooks is connected", async () => {
    h.status.mockResolvedValue(connected);
    h.accounts.mockResolvedValue({ ok: true, accounts: [] });
    const { unmount } = render(<QuickBooksCard />);
    fireEvent.change(await screen.findByTestId("quickbooks-due-days"), { target: { value: "500" } });
    fireEvent.click(screen.getByTestId("quickbooks-invoice-save"));
    expect(await screen.findByTestId("quickbooks-invoice-msg")).toHaveTextContent("0 to 120");
    expect(h.saveSettings).not.toHaveBeenCalled();
    unmount();

    h.status.mockResolvedValue({ ...connected, connected: false, connection: null });
    render(<QuickBooksCard />);
    expect(await screen.findByTestId("quickbooks-connect")).toBeInTheDocument();
    expect(screen.queryByTestId("quickbooks-invoice-settings")).toBeNull();
  });
});

describe("the card's invoice status", () => {
  const base = { qboInvoiceId: "130", docNumber: "1042", amount: 20800, status: "open" as const, syncState: "ok", lastError: null, attempts: 0, syncedAt: null, url: null };

  it("says who it was emailed to, when it is due, what is left and when it is overdue", () => {
    expect(invoiceLabel({ ...base, balance: 20800, sentTo: "brandon@voss.example", dueDate: "2027-01-30" }))
      .toBe("QuickBooks invoice - #1042 - $20,800.00 - Open - emailed to brandon@voss.example - due 2027-01-30");
    expect(invoiceLabel({ ...base, balance: 800, sentTo: "brandon@voss.example", dueDate: "2027-01-01", overdue: true }))
      .toBe("QuickBooks invoice - #1042 - $20,800.00 - Overdue - $800.00 left - emailed to brandon@voss.example - due 2027-01-01");
    expect(invoiceLabel({ ...base, status: "paid", balance: 0, sentTo: "brandon@voss.example" })).toBe("QuickBooks invoice - #1042 - $20,800.00 - Paid");
  });

  it("an invoice that could not be emailed says why", async () => {
    h.invoice.mockResolvedValue({ ok: true, configured: true, invoice: { ...base, sentTo: null, lastError: "The invoice is in QuickBooks but was not emailed: the file has no client email address." } });
    render(<QuickBooksInvoiceBadge applicationId="app-1" />);
    expect(await screen.findByTestId("qbo-invoice-note")).toHaveTextContent(/no client email address/);
    expect(screen.getByTestId("qbo-invoice")).toHaveTextContent("not emailed");
    expect(screen.queryByTestId("qbo-invoice-retry")).toBeNull();
  });
});
