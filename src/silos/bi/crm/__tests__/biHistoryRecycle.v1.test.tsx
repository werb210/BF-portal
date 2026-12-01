// BF_PORTAL_BI_HISTORY_RECYCLE_v1 - the BI History panel and Recently deleted read from BI-Server.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => Object.assign(vi.fn(), {
  get: vi.fn(async (url: string) => url.includes("recycle-bin")
    ? { data: [{ id: "d1", entity: "contact", record_id: "c1", label: "Jane Doe", email: "j@x.test", detail: null, source: "staff", deleted_at: new Date().toISOString(), deleted_by_name: null, purge_at: new Date(Date.now() + 29 * 86400000).toISOString() }] }
    : { data: [{ id: "h1", field: "title", label: "Job title", old_value: null, new_value: "CFO", source: "staff", source_label: "Portal", changed_at: new Date().toISOString(), changed_by: "s1", changed_by_name: null }] }),
  post: vi.fn(async () => ({ ok: true, result: "restored" })), patch: vi.fn(), delete: vi.fn(),
}));
vi.mock("@/api", () => ({ api: apiMock }));

describe("BI history and Recently deleted", () => {
  it("opens the history from BI-Server", async () => {
    const { default: BIRecordHistory } = await import("../BIRecordHistory");
    render(<BIRecordHistory entity="contact" id="c1" />);
    const box = screen.getByTestId("bi-record-history") as HTMLDetailsElement;
    box.open = true;
    fireEvent(box, new Event("toggle"));
    expect(await screen.findByText("Job title")).toBeInTheDocument();
    expect(apiMock.get).toHaveBeenCalledWith("/api/v1/bi/crm/contacts/c1/history");
  });

  it("restores a deleted BI contact", async () => {
    const { default: RecentlyDeletedPage } = await import("@/pages/crm/RecentlyDeletedPage");
    render(<MemoryRouter><RecentlyDeletedPage apiBase="/api/v1/bi/crm" base="/silo/bi/crm" /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: /restore/i }));
    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith("/api/v1/bi/crm/recycle-bin/d1/restore", {}));
    expect(await screen.findByRole("link", { name: "Open it" })).toHaveAttribute("href", "/silo/bi/crm/contacts/c1");
  });
});
