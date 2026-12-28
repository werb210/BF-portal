// BF_PORTAL_PRE_CALL_BRIEF_v1 + BF_PORTAL_REPLY_DRAFTS_v1 + BF_PORTAL_LENDER_REPLIES_v1
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { get, post } = vi.hoisted(() => ({ get: vi.fn(async (url: string) => {
  if (url.startsWith("/api/calls/brief")) return { data: { found: true, lines: ["Sam Lee, Acme"], questions: ["How long have you been in business?"] } };
  if (url.startsWith("/api/lender-replies")) return { data: [{ message_id: "m1", kind: "offer", summary: "Approved $50k", received_at: "2026-12-28T16:00:00Z", decided: null, lender: "Lender Co", offer_id: "o1", amount: "50000", rate_factor: "1.32", term: "9 months", payment_frequency: "daily", expiry_date: null, maya_draft: true }] };
  return {};
}), post: vi.fn(async (url: string, _b?: unknown) => (url === "/api/reply-drafts" ? { ok: true, draft: "Hi Sam, it's with the lender." } : { ok: true })) }));
vi.mock("@/api", () => ({ api: Object.assign(vi.fn(), { get, post }) }));

import PreCallBrief from "@/components/crm/PreCallBrief";
import MayaDraftButton from "@/components/communications/MayaDraftButton";
import LenderRepliesCard from "@/pages/applications/tabs/LenderRepliesCard";

describe("Maya in the portal", () => {
  it("shows the brief and what to ask", async () => {
    render(<PreCallBrief contactId="c1" onClose={() => {}} />);
    expect(await screen.findByText("Sam Lee, Acme")).toBeTruthy();
    expect(screen.getByText("How long have you been in business?")).toBeTruthy();
  });

  it("puts Maya's draft in the box and sends nothing", async () => {
    const onDraft = vi.fn();
    render(<MayaDraftButton channel="sms" contactId={null} thread={[{ inbound: true, body: "Any news?" }]} onDraft={onDraft} />);
    fireEvent.click(screen.getByTestId("maya-draft"));
    await waitFor(() => expect(onDraft).toHaveBeenCalledWith("Hi Sam, it's with the lender."));
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("lets staff add an offer Maya read", async () => {
    render(<LenderRepliesCard applicationId="app-1" />);
    fireEvent.click(await screen.findByText("Add to offers"));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/lender-replies/applications/app-1/offers/o1/add", {}));
  });
});
