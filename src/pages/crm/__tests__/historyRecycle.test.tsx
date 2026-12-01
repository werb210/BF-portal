// BF_PORTAL_CRM_HISTORY_RECYCLE_v1 - the History tab and the Recently deleted page.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/api", () => ({ api: { get: h.get, post: h.post } }));

import RecordHistory, { showValue } from "@/components/crm/RecordHistory";
import RecentlyDeletedPage, { daysLeft } from "../RecentlyDeletedPage";

beforeEach(() => { h.get.mockReset(); h.post.mockReset(); });

describe("History tab", () => {
  it("reads values in plain words", () => {
    expect(showValue(null)).toBe("(empty)");
    expect(showValue("true")).toBe("Yes");
    expect(showValue('["lender","bank"]')).toBe("lender, bank");
  });

  it("lists each change with who, how and the old and new value, and filters by field", async () => {
    h.get.mockResolvedValue({ data: [
      { id: "2", field: "job_title", label: "Job title", old_value: "EVP", new_value: "CFO", source: "staff", source_label: "Portal", changed_at: "2026-12-01T16:00:00Z", changed_by: "u1", changed_by_name: "Todd W" },
      { id: "1", field: "email", label: "Email", old_value: null, new_value: "a@b.co", source: "import", source_label: "Import", changed_at: "2026-11-30T16:00:00Z", changed_by: null, changed_by_name: null },
    ] });
    render(<RecordHistory entity="contact" id="c1" />);
    expect(await screen.findAllByTestId("history-row")).toHaveLength(2);
    expect(h.get).toHaveBeenCalledWith("/api/crm/contacts/c1/history");
    expect(screen.getByText(/Todd W · Portal/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Show changes to"), { target: { value: "email" } });
    expect(screen.getAllByTestId("history-row")).toHaveLength(1);
    expect(screen.getByText("a@b.co")).toBeTruthy();
  });
});

describe("Recently deleted", () => {
  it("counts the days left", () => {
    expect(daysLeft("2026-12-10T00:00:00Z", Date.parse("2026-12-01T00:00:00Z"))).toBe(9);
  });

  it("restores a record and offers a link to it", async () => {
    h.get.mockResolvedValue({ data: [
      { id: "d1", entity: "contact", record_id: "c9", label: "Hugh O'Donnell", email: "h@x.co", detail: "Harvest", source: "staff", deleted_at: "2026-12-01T10:00:00Z", deleted_by_name: "Todd W", purge_at: "2026-12-31T10:00:00Z" },
    ] });
    h.post.mockResolvedValue({ ok: true });
    render(<MemoryRouter><RecentlyDeletedPage /></MemoryRouter>);
    expect(await screen.findByText("Hugh O'Donnell")).toBeTruthy();
    expect(screen.getByText("by Todd W")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(h.post).toHaveBeenCalledWith("/api/crm/recycle-bin/d1/restore", {}));
    expect(await screen.findByText("Open it")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open it" }).getAttribute("href")).toBe("/crm/contacts/c9");
  });
});
