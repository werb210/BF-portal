// BF_PORTAL_LINKEDIN_SEQUENCES_v1
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const get = vi.fn(); const post = vi.fn(); const patch = vi.fn();
vi.mock("@/api", () => ({ api: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a), patch: (...a: unknown[]) => patch(...a) } }));
import { LinkedInSequences } from "../LinkedInSequences";

const SEQ = { id: "s1", name: "PGI lenders", status: "active", daily_limit: 35, steps: [{ kind: "invite", after_days: 0, text: "Hi" }, { kind: "message", after_days: 1, text: "Thanks" }], enrolled: 120, active: 100, replied: 3, finished: 2, accepted: 18, invites_sent: 40, messages_sent: 12, today: 7, acceptance_rate: 45 };
const ITEM = (n: number) => ({ enrollment_id: `e${n}`, contact_id: `c${n}`, sequence: "PGI lenders", step: 0, steps: 2, kind: "invite", name: `Jane ${n}`, company_name: "First Bank", job_title: "VP", linkedin_url: null, open_url: "https://www.linkedin.com/search/results/people/?keywords=Jane", text: "Hi Jane" });

beforeEach(() => {
  get.mockReset(); post.mockReset(); patch.mockReset();
  Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => undefined) } });
  get.mockImplementation(async (path: string) => {
    if (path.endsWith("/sequences")) return { ok: true, data: [SEQ] };
    if (path.includes("/session")) return { ok: true, data: { open: true, hours: "Monday to Friday, 9 am to 4 pm", done_today: 7, daily_limit: 35, invites_this_week: 20, weekly_invite_limit: 100, sequences: 1, items: [ITEM(1), ITEM(2)] } };
    if (path.endsWith("/pending-accepts")) return { ok: true, data: [{ enrollment_id: "e9", name: "Paul Troskey", company: "Northview Bank", linkedin_url: null, invited_at: null, sequence: "PGI lenders" }] };
    return { ok: true, data: {} };
  });
  post.mockResolvedValue({ ok: true, data: { added: 25 } });
  patch.mockResolvedValue({ ok: true });
});

describe("LinkedIn sequences", () => {
  it("shows each sequence's numbers and adds lenders and banks", async () => {
    render(<LinkedInSequences />);
    expect(await screen.findByText("PGI lenders")).toBeTruthy();
    expect(screen.getByText("18 (45%)")).toBeTruthy();
    fireEvent.click(screen.getByText("Add lenders and banks"));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/sequences/s1/enroll", { audience: "lenders", limit: 500 }));
    expect((await screen.findByText(/Added 25 lenders and banks/))).toBeTruthy();
  });
  it("the session shows one person at a time and Enter marks the invitation sent and moves on", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    render(<LinkedInSequences />);
    fireEvent.click(await screen.findByText("Start session"));
    expect(await screen.findByText("Jane 1")).toBeTruthy();
    expect(screen.getByText(/7 of 35 today/)).toBeTruthy();
    fireEvent.click(screen.getByText("Find on LinkedIn and copy"));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith("Hi Jane"));
    fireEvent.keyDown(window, { key: "Enter" });
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/session/e1", { outcome: "sent" }));
    expect(await screen.findByText("Jane 2")).toBeTruthy();
    fireEvent.click(screen.getByText("They replied"));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/session/e2", { outcome: "replied" }));
  });
  it("lists invitations waiting to be accepted", async () => {
    render(<LinkedInSequences />);
    expect(await screen.findByText("Paul Troskey")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accepted" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/pending-accepts/e9", {}));
  });
  it("the drag-and-drop builder starts with view profile, invitation and two messages, and saves waits as days", async () => {
    get.mockImplementation(async (path: string) => (path.endsWith("/sequences") ? { ok: true, data: [] } : { ok: true, data: [] }));
    render(<LinkedInSequences />);
    fireEvent.click(await screen.findByText("New sequence"));
    const flow = screen.getAllByTestId("li-flow-step").map((b) => b.textContent ?? "");
    expect(flow[0]).toContain("View profile");
    expect(flow.some((t) => t.includes("Connection invitation"))).toBe(true);
    fireEvent.click(screen.getAllByTestId("li-flow-step").find((b) => (b.textContent ?? "").includes("Connection invitation"))!);
    expect((screen.getByLabelText("Invitation note") as HTMLTextAreaElement).value).toContain("{first_name}");
    expect((screen.getByText("+ Connection invitation") as HTMLButtonElement).disabled).toBe(true); // one per sequence
    fireEvent.click(screen.getByText("Save sequence"));
    await waitFor(() => expect(post.mock.calls[0]![0]).toBe("/api/v1/bi/linkedin-connect/sequences"));
    expect(post.mock.calls[0]![1].steps.map((x: any) => [x.kind, x.after_days])).toEqual([["visit", 0], ["invite", 1], ["message", 1], ["message", 5]]);
  });

  it("a message placed before the invitation is flagged and saving is blocked", async () => {
    get.mockImplementation(async (path: string) => (path.endsWith("/sequences") ? { ok: true, data: [] } : { ok: true, data: [] }));
    render(<LinkedInSequences />);
    fireEvent.click(await screen.findByText("New sequence"));
    const { problemsOf } = await import("../LinkedInSequences");
    expect(problemsOf([{ id: "a", kind: "message", text: "Hi" }, { id: "b", kind: "invite", text: "x" }])[0]).toBe("Messages go after the invitation");
    expect(problemsOf([{ id: "b", kind: "invite", text: "x" }, { id: "a", kind: "visit" }])[1]).toBe("Goes before the invitation");
  });
});
