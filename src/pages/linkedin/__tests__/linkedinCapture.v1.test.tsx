// BF_PORTAL_LINKEDIN_CAPTURE_v1
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const post = vi.fn();
const get = vi.fn(async () => ({ ok: true, data: [] as any[] }));
vi.mock("@/api", () => ({ api: { post: (...a: unknown[]) => post(...a), get: (...a: unknown[]) => (get as any)(...a) } }));

import LinkedInCapturePage, { readCaptureHash } from "../LinkedInCapturePage";
import { bookmarkletHref, captureScript } from "../bookmarklet";

describe("Save to Boreal CRM", () => {
  it("the bookmark reads the open profile and opens the portal window", () => {
    const href = bookmarkletHref("https://staff.boreal.financial");
    expect(href.startsWith("javascript:")).toBe(true);
    expect(decodeURIComponent(href)).toContain("https://staff.boreal.financial/linkedin-capture#");
    expect(() => new Function(captureScript())).not.toThrow(); // valid JavaScript
  });

  it("saves what the bookmark read and shows the result", async () => {
    const d = { url: "https://www.linkedin.com/in/samanthamcdavidaapncp/", name: "Samantha McDavid, CUCO", headline: "Members Choice Credit Union", title: "Policy and Procedures Coordinator", company: "Members Choice Credit Union", location: "Ashland, Kentucky, United States" };
    window.location.hash = encodeURIComponent(JSON.stringify(d));
    expect(readCaptureHash(window.location.hash)?.company).toBe("Members Choice Credit Union");
    post.mockResolvedValue({ ok: true, data: { contact_id: "c1", summary: "Moved from Kentucky Farmers Bank Corporation to Members Choice Credit Union (LinkedIn, 2026-12-10).", contact_added: false, company_added: true, registered: true, moved: { from: "Kentucky Farmers Bank Corporation", to: "Members Choice Credit Union" } } });
    render(<LinkedInCapturePage />);
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/capture", expect.objectContaining({ company: "Members Choice Credit Union" })));
    expect(await screen.findByText(/Moved from Kentucky Farmers Bank Corporation/)).toBeTruthy();
    expect(screen.getByText(/now on the PGI register/)).toBeTruthy();
  });

  // BF_PORTAL_SALESNAV_CAPTURE_v1
  it("a Sales Navigator results page: saves everyone on it, then adds them to a LinkedIn sequence", async () => {
    const people = [
      { sales_url: "https://www.linkedin.com/sales/lead/ACw1", name: "Sarika Sikand", title: "VP, SBA Business Development", company: "SBA Lafayette", location: "Woodbridge, New Jersey, United States", headline: "" },
      { sales_url: "https://www.linkedin.com/sales/lead/ACw2", name: "Sarab Singh", title: "VP- Sr. SBA Officer", company: "Huntington National Bank", location: "Greater Chicago Area", headline: "" },
    ];
    window.location.hash = encodeURIComponent(JSON.stringify({ list: people }));
    get.mockResolvedValue({ ok: true, data: [{ id: "s1", name: "PGI lenders" }] } as any);
    post.mockReset();
    post.mockImplementation(async (path: string) => path.endsWith("/capture-list")
      ? { ok: true, data: { saved: 2, added: 2, companies_added: 1, moved: 0, skipped: 0, contact_ids: ["c1", "c2"] } }
      : { ok: true, data: { added: 2 } });
    render(<LinkedInCapturePage />);
    expect(await screen.findByText(/2 people from Sales Navigator/)).toBeTruthy();
    expect(await screen.findByText(/Saved 2: 2 new contacts, 1 new companies/)).toBeTruthy();
    expect(post.mock.calls[0]![1]).toEqual({ people });
    fireEvent.click(await screen.findByText("Add them to this LinkedIn sequence"));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/sequences/s1/enroll", { contact_ids: ["c1", "c2"], limit: 2 }));
    expect(await screen.findByText("Added 2 to PGI lenders.")).toBeTruthy();
  });

  it("the bookmark also reads a Sales Navigator results page", () => {
    expect(captureScript()).toContain("/sales/lead/");
    expect(captureScript()).toContain("{list:people,page:location.href");
  });
});
