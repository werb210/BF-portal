// BF_PORTAL_REPORT_PDF_v1 - the Download PDF button makes a PDF of the cards on screen.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const exportMock = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("../exportPdf", () => ({ exportElementToPdf: exportMock }));
vi.mock("../ReportDataCards", () => ({ ReportDataCard: ({ report }: { report: string }) => <div>card {report}</div> }));
const apiMock = vi.hoisted(() => Object.assign(vi.fn(), {
  get: vi.fn(async (url: string) => url.includes("catalog")
    ? { reports: [{ key: "speed_to_lead", title: "Speed to lead", silo: "BF", group: "operations", size: "half", description: "" }] }
    : { tabs: [], dashboard: { cards: [{ id: "c1", report: "speed_to_lead", size: "half" }] }, teamTabs: [], canPublishTeamTabs: false }),
  put: vi.fn(async () => ({})), post: vi.fn(), patch: vi.fn(), delete: vi.fn(),
}));
vi.mock("@/api", () => ({ api: apiMock }));

describe("Dashboard PDF", () => {
  it("exports the dashboard cards", async () => {
    const { default: ReportsBoard } = await import("../ReportsBoard");
    render(<ReportsBoard mode="dashboard" />);
    const btn = await screen.findByTestId("reports-pdf");
    await waitFor(() => expect(btn).not.toBeDisabled());
    fireEvent.click(btn);
    await waitFor(() => expect(exportMock).toHaveBeenCalledWith(screen.getByTestId("reports-masonry"), "Dashboard"));
  });
});

describe("buildPdf", () => {
  it("writes a PDF with one page per picture and a header", async () => {
    const { buildPdf } = await vi.importActual<typeof import("../exportPdf")>("../exportPdf");
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const bytes = buildPdf([{ jpeg, width: 10, height: 5, drawW: 736, drawH: 368 }, { jpeg, width: 10, height: 5, drawW: 736, drawH: 368 }], "Dashboard (Q4)", "Dec 1, 2026");
    const text = new TextDecoder("latin1").decode(bytes);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("/Count 2");
    expect(text).toContain("(Dashboard \\(Q4\\)) Tj");
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
  });
});

describe("pageCuts", () => {
  it("ends a page between cards instead of through one", async () => {
    const { pageCuts } = await vi.importActual<typeof import("../exportPdf")>("../exportPdf");
    // cards: 0-900, 920-1400; a page holds 1000 -> first page ends at 900/920, not 1000.
    expect(pageCuts(1400, 1000, [{ top: 0, bottom: 900 }, { top: 920, bottom: 1400 }])).toEqual([920, 1400]);
  });
  it("splits a card taller than a page", async () => {
    const { pageCuts } = await vi.importActual<typeof import("../exportPdf")>("../exportPdf");
    expect(pageCuts(2500, 1000, [{ top: 0, bottom: 2500 }])).toEqual([1000, 2000, 2500]);
  });
});
