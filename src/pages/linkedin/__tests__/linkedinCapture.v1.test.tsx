// BF_PORTAL_LINKEDIN_CAPTURE_v1
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

const post = vi.fn();
vi.mock("@/api", () => ({ api: { post: (...a: unknown[]) => post(...a), get: vi.fn() } }));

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
});
