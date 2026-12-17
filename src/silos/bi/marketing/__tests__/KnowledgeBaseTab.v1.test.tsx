// BF_PORTAL_PGI_KB_v1 - reviewing PGI America's answers before they are published on boreal.insure/questions.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.fn();
vi.mock("@/api", () => ({ api: (...a: unknown[]) => api(...a) }));
import KnowledgeBaseTab from "../tabs/KnowledgeBaseTab";

const base = { category: "claims", asker_firm: "Prairie Bank", notify: true, contact_id: "c1", published: false, follow_up_note: null, created_at: "2026-12-17T16:00:00Z",
  answer_received_at: "2026-12-17T17:00:00Z", approved_by: null, approved_at: null, source: "website", batch_code: "A1B2C3", batch_sent_at: "2026-12-17T16:20:00Z",
  raw_reply: "Q1: Yes.", asker_email: null, answer: null };
const rows = [
  { ...base, id: "11111111-1111-4111-8111-111111111111", question: "Can the lender be named on the policy?", role: "bank", asker_name: "Sam Lee", status: "answered", draft_answer: "Where state rules allow it." },
  { ...base, id: "22222222-2222-4222-8222-222222222222", question: "Does it cover SBA 504 loans?", role: "lender", asker_name: null, status: "sent", draft_answer: null },
  { ...base, id: "33333333-3333-4333-8333-333333333333", question: "How are claims paid?", role: "bank", asker_name: null, status: "approved", draft_answer: null, answer: "To the guarantor.", published: true },
];

beforeEach(() => {
  api.mockReset();
  api.mockImplementation(async (path: string) => (path === "/api/v1/bi/kb/review"
    ? { ok: true, questions: rows, settings: { enabled: true, to_address: "pgi@example.com", cc_address: "", reply_to: "", answers_to: "" } } : { ok: true }));
});

describe("knowledge base tab", () => {
  it("shows answers to review, questions waiting and published answers", async () => {
    render(<KnowledgeBaseTab />);
    expect(await screen.findByText("To review (1)")).toBeTruthy();
    expect(screen.getByDisplayValue("Where state rules allow it.")).toBeTruthy();
    expect(screen.getByText(/Sam Lee · Prairie Bank/)).toBeTruthy();
    expect(screen.getByText("Waiting for PGI America (1)")).toBeTruthy();
    expect(screen.getByText(/ref A1B2C3/)).toBeTruthy();
    expect(screen.getByText("Published answers (1)")).toBeTruthy();
  });
  it("approves with the edited answer", async () => {
    render(<KnowledgeBaseTab />);
    const box = await screen.findByDisplayValue("Where state rules allow it.");
    fireEvent.change(box, { target: { value: "Where state insurance rules allow it, yes." } });
    fireEvent.click(screen.getByRole("button", { name: "Approve and publish" }));
    await waitFor(() => expect(api).toHaveBeenCalledWith("/api/v1/bi/kb/questions/11111111-1111-4111-8111-111111111111/approve",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ question: "Can the lender be named on the policy?", answer: "Where state insurance rules allow it, yes.", category: "claims", publish: true }) })));
  });
  it("sends an answer back with a note", async () => {
    render(<KnowledgeBaseTab />);
    fireEvent.change(await screen.findByLabelText("Note for PGI America"), { target: { value: "Which states allow it?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send back" }));
    await waitFor(() => expect(api).toHaveBeenCalledWith("/api/v1/bi/kb/questions/11111111-1111-4111-8111-111111111111/send-back",
      expect.objectContaining({ body: JSON.stringify({ note: "Which states allow it?" }) })));
  });
});
