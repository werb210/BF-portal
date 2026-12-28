// BF_PORTAL_CONVERSATION_CHECKS_v1
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/fraud/fraudApi", () => ({
  fraudApi: {
    conversationChecks: vi.fn(async () => ({ ok: true, data: [{ id: "k1", source: "call", source_id: "t1", source_at: "2026-12-27T18:00:00Z", created_at: "2026-12-27T18:00:00Z", reviewed_at: null, reviewed_by: null,
      flags: [{ topic: "Time in business", said: "about three years now", on_file: "18 months", source: "application", severity: "check" }] }] })),
    markReviewed: vi.fn(async () => ({ ok: true })),
  },
}));
import ConversationChecksCard from "@/fraud/ConversationChecksCard";

describe("Things to double-check from calls", () => {
  it("shows the quote and what is on file", async () => {
    render(<ConversationChecksCard applicationId="app-1" />);
    expect(await screen.findByText(/Things to double-check from calls \(1\)/)).toBeTruthy();
    expect(screen.getByText(/about three years now/)).toBeTruthy();
    expect(screen.getByText(/On file \(application\): 18 months/)).toBeTruthy();
  });
});
