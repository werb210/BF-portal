// BF_PORTAL_EMAIL_CONTACTS_v1
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("@/api", () => ({ api: { get: h.get, put: h.put } }));
import { EmailContactsSettings } from "../ListSettings";

describe("Contacts from email settings", () => {
  it("shows the saved choice and saves a change", async () => {
    h.get.mockResolvedValue({ data: { create_from_sent: "work", enrich_from_signatures: true } });
    h.put.mockImplementation(async (_p: string, body: unknown) => ({ data: body }));
    render(<EmailContactsSettings />);
    const select = await screen.findByLabelText("New contacts from email you send");
    expect((select as HTMLSelectElement).value).toBe("work");
    fireEvent.change(select, { target: { value: "off" } });
    await waitFor(() => expect(h.put).toHaveBeenCalledWith("/api/crm/settings/email-contacts", { create_from_sent: "off", enrich_from_signatures: true }));
    expect(await screen.findByText("Saved.")).toBeTruthy();
  });
});
