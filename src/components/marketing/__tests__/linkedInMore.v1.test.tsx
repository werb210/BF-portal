// BF_PORTAL_LINKEDIN_MORE_v1
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const get = vi.fn(); const post = vi.fn(); const patch = vi.fn();
vi.mock("@/api", () => ({ api: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a), patch: (...a: unknown[]) => patch(...a) } }));
import { LinkedInCommentsPanel, LinkedInFormFollowUp, LinkedInPagesPanel, LinkedInEventsPanel } from "../LinkedInMore";

beforeEach(() => { get.mockReset(); post.mockReset(); patch.mockReset(); post.mockResolvedValue({ ok: true }); patch.mockResolvedValue({ ok: true }); });

describe("LinkedIn more", () => {
  it("shows each page's followers and post numbers", async () => {
    get.mockResolvedValue({ ok: true, data: [{ id: "1", name: "Boreal Financial", followers: 412, totals: { impressions: 5000, clicks: 150, likes: 80, comments: 9, shares: 4, engagement: 0.05 }, posts: [{ urn: "urn:li:share:9", text: "Rates update", published_at: null, url: "https://x", impressions: 300, clicks: 12, likes: 7, comments: 2, shares: 1 }] }] });
    render(<LinkedInPagesPanel />);
    expect(await screen.findByText("Boreal Financial")).toBeTruthy();
    expect(screen.getByText("412")).toBeTruthy();
    expect(screen.getByText("Rates update")).toBeTruthy();
  });

  it("replies to a comment as the page", async () => {
    get.mockResolvedValue({ ok: true, data: [{ urn: "urn:c1", post_urn: "urn:li:share:9", post_text: "Rates update", post_url: "https://x", organization_id: "1", organization_name: "Boreal Financial", text: "Great post", at: null, from_page: false, author: "LinkedIn member", replied: false, parent_urn: null }] });
    render(<LinkedInCommentsPanel />);
    fireEvent.change(await screen.findByLabelText("Reply as the page"), { target: { value: "Thanks!" } });
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/linkedin-ads/pages/comments/reply", { organization_id: "1", post_urn: "urn:li:share:9", comment_urn: "urn:c1", text: "Thanks!" }));
  });

  it("saves a form's follow-up, and a text needs the form's permission box", async () => {
    get.mockImplementation((u: string) => Promise.resolve(u.includes("staff") ? { staff: [{ id: "u1", name: "Andrew" }] } : { flows: [{ id: "f1", name: "Lenders welcome" }] }));
    render(<LinkedInFormFollowUp form={{ form_id: "3162", name: "PGI for lenders" }} />);
    fireEvent.click(screen.getByRole("button", { name: /Follow-up: off/ }));
    fireEvent.click(screen.getByLabelText("Email them right away"));
    fireEvent.click(screen.getByLabelText("Text them right away"));
    expect(screen.getByText(/Only people who tick it get a text/)).toBeTruthy();
    fireEvent.click(await screen.findByLabelText("Andrew"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/api/linkedin-ads/forms/3162", expect.objectContaining({ auto_email_on: true, sms_on: true, sms_consent_on_form: false, owner_user_ids: ["u1"] })));
  });

  it("switches an event's reminders off", async () => {
    get.mockResolvedValue({ ok: true, events: [{ event_id: "77", silo: "BI", name: "PGI for lenders", url: "https://x", starts_at: null, registrations: 4, reminders_on: true, followup_text: null, emails_sent: { day: 4 } }] });
    render(<LinkedInEventsPanel />);
    fireEvent.click(await screen.findByLabelText("Reminder emails"));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/api/linkedin-ads/events/77", { reminders_on: false }));
    expect(screen.getByText(/4 day-before/)).toBeTruthy();
  });
});

import { LinkedInCompanyAudiencePanel } from "../LinkedInMore";
describe("PGI banks and lenders audience", () => {
  it("sends the company list and reports the counts", async () => {
    get.mockResolvedValue({ ok: true, data: null });
    post.mockResolvedValue({ ok: true, result: { total: 412, with_domain: 380, added: 412, removed: 0 } });
    render(<LinkedInCompanyAudiencePanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Send to LinkedIn" }));
    expect(await screen.findByText(/Sent 412 banks and lenders/)).toBeTruthy();
    expect(post).toHaveBeenCalledWith("/api/linkedin-ads/audiences/companies", {});
  });
});
