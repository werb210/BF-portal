import { describe, it, expect, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
const apiMock = vi.hoisted(() => vi.fn(async (path: string) => path.endsWith("/items") ? { ok: true, items: [{ id: "i1", title: "OCC brief", kind: "pdf", size_bytes: 1048576, sort: 10, active: true }] } : { ok: true }));
vi.mock("@/api", () => ({ api: apiMock }));
import PgiPackTab from "../PgiPackTab";

describe("BF_PORTAL_PGI_PACK_v1", () => {
  it("lists the pack's files and explains the merge field", async () => {
    render(<PgiPackTab />);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(screen.getByDisplayValue("OCC brief")).toBeTruthy();
    expect(screen.getByText("{pack_link}")).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith("/api/v1/bi/pgi-pack/items");
  });
});
