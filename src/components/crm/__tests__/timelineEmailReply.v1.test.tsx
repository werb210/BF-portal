// BF_PORTAL_TIMELINE_EMAIL_REPLY_v1 - an expanded email in the timeline has Reply, which opens the composer.
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

const h = vi.hoisted(() => ({ emails: [] as any[], compose: vi.fn() }));
vi.mock("@/api", () => {
  const get = vi.fn(async (url: string) => {
    if (url.endsWith("/emails")) return { items: h.emails };
    if (url.endsWith("/calls")) return { items: [] };
    return [];
  });
  return { api: Object.assign(get, { get, post: vi.fn(async () => ({})), patch: vi.fn(), put: vi.fn(), delete: vi.fn() }) };
});
vi.mock("@/api/crm", () => ({ crmApi: { timeline: vi.fn(async () => []) } }));
vi.mock("@/components/communications/O365ComposeModal", () => ({
  default: (p: any) => { h.compose(p); return <div data-testid="composer">{p.initialTo} | {p.initialSubject}</div>; },
}));
import { UnifiedTimeline, replyAddress, replySubject } from "../UnifiedTimeline";

describe("Reply on a timeline email", () => {
  it("opens the composer addressed to the sender with Re:", async () => {
    h.emails = [{ id: "e1", subject: "Your PGI question", from_address: "sam@lender.com", to_addresses: ["andrew.p@boreal.financial"], body_html: "<p>Hi</p>", created_at: "2026-12-15T18:00:00Z" }];
    render(<UnifiedTimeline contactId="c1" scope={{ kind: "contact", id: "c1" }} />);
    fireEvent.click(await screen.findByText("Your PGI question"));
    fireEvent.click(screen.getByTestId("email-reply"));
    expect(screen.getByTestId("composer").textContent).toBe("sam@lender.com | Re: Your PGI question");
    expect(h.compose.mock.calls[0]?.[0]?.logScope).toEqual({ kind: "contact", id: "c1" });
  });
  it("replies to the contact on an email we sent, and keeps one Re:", () => {
    expect(replyAddress({ from_address: "todd.w@boreal.financial", to_addresses: ["sam@lender.com"] })).toBe("sam@lender.com");
    expect(replySubject("RE: Hello")).toBe("RE: Hello");
  });
});
