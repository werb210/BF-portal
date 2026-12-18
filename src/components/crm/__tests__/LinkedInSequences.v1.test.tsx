// BF_PORTAL_LINKEDIN_SEQUENCES_v1 / BF_PORTAL_LI_IF_THEN_v1
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const get = vi.fn(); const post = vi.fn(); const patch = vi.fn(); const put = vi.fn();
vi.mock("@/api", () => ({ api: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a), patch: (...a: unknown[]) => patch(...a), put: (...a: unknown[]) => put(...a) } }));
import { LinkedInSequences, connectionsGraph, defaultGraph, insertAt, parseConnectionsCsv, problemsOf, removeNode, type Graph } from "../LinkedInSequences";

const SEQ = { id: "s1", name: "PGI lenders", status: "active", graph: defaultGraph(), team: [{ id: "u1", name: "Todd W" }, { id: "u2", name: "Andrew P" }], search_url: "https://www.linkedin.com/sales/search/people?query=x",
  enrolled: 120, active: 100, replied: 3, finished: 2, from_search: 75, accepted: 18, invites_sent: 40, messages_sent: 12, today: 7, acceptance_rate: 45 };
const ITEM = (n: number, kind = "invite") => ({ enrollment_id: `e${n}`, contact_id: `c${n}`, sequence: "PGI lenders", kind, name: `Jane ${n}`, company_name: "First Bank", job_title: "VP", email: null, linkedin_url: null,
  open_url: "https://www.linkedin.com/search/results/people/?keywords=Jane", subject: kind === "inmail" ? "PGI" : null, text: "Hi Jane" });

beforeEach(() => {
  get.mockReset(); post.mockReset(); patch.mockReset();
  Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => undefined) } });
  get.mockImplementation(async (path: string) => {
    if (path.endsWith("/sequences")) return { ok: true, data: [SEQ] };
    if (path.includes("/session")) return { ok: true, data: { open: true, hours: "Monday to Friday, 9 am to 4 pm", done_today: 7, daily_limit: 40, invites_today: 3, invites_daily_limit: 20, invites_this_week: 20, weekly_invite_limit: 100, sequences: 1, items: [ITEM(1), ITEM(2, "inmail")] } };
    if (path.endsWith("/connections/count")) return { ok: true, data: { count: 0 } };
    if (path.endsWith("/me")) return { ok: true, data: { name: null, invites_per_day: 20, actions_per_day: 40 } };
    if (path.endsWith("/pending-accepts")) return { ok: true, data: [
      { enrollment_id: "e9", name: "Paul Troskey", company: "Northview Bank", linkedin_url: null, sequence: "PGI lenders", waiting_for: "accept" },
      { enrollment_id: "e8", name: "Susan Ferguson", company: "BNC", linkedin_url: null, sequence: "PGI lenders", waiting_for: "reply" }] };
    return { ok: true, data: {} };
  });
  post.mockResolvedValue({ ok: true, data: { added: 25 } });
  patch.mockResolvedValue({ ok: true });
  put.mockResolvedValue({ ok: true, data: { name: null, invites_per_day: 10, actions_per_day: 40 } });
});

describe("the if/then flow", () => {
  it("Todd's example passes LinkedIn's rules", () => {
    expect(problemsOf(defaultGraph())).toEqual({});
  });
  it("a message on the No path (not connected) is flagged", () => {
    const g = defaultGraph();
    const r = insertAt(g, { parent: "acc", port: "no" }, "message");
    expect(problemsOf(r.graph)[r.id]).toMatch(/only reach connections/);
  });
  it("adding a step puts it in the slot and keeps what followed", () => {
    const g = defaultGraph();
    const r = insertAt(g, { parent: "w2", port: "next" }, "follow");
    expect(r.graph.nodes.w2!.next).toBe(r.id);
    expect(r.graph.nodes[r.id]!.next).toBe("m2");
  });
  it("removing an if/then keeps the Yes path and drops the No path", () => {
    const g: Graph = removeNode(defaultGraph(), "hasEmail");
    expect(g.nodes.inmail!.next).toBe("email");
    expect(g.nodes.task).toBeUndefined();
  });
});

describe("connections", () => {
  it("a sequence for my connections starts with a message and passes the rules; an invitation in it is flagged", () => {
    expect(problemsOf(connectionsGraph())).toEqual({});
    const g = connectionsGraph();
    const r = insertAt(g, { parent: null, port: "next" }, "invite");
    expect(problemsOf(r.graph)[r.id]).toMatch(/no invitation/);
  });
  it("reads LinkedIn's Connections.csv (notes first, quoted commas)", () => {
    const csv = 'Notes:\n"When exporting your connection data, you may notice..."\n\nFirst Name,Last Name,URL,Email Address,Company,Position,Connected On\nJane,Doe,https://www.linkedin.com/in/jane,,"First Bank, N.A.",VP,12 Dec 2026\r\nJohn,Roe,https://www.linkedin.com/in/john,john@x.com,Acme,CEO,01 Jan 2020\n';
    const rows = parseConnectionsCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ first_name: "Jane", company: "First Bank, N.A.", position: "VP", connected_on: "12 Dec 2026" });
    expect(rows[1]!.email).toBe("john@x.com");
  });
});

describe("LinkedIn sequences", () => {
  afterEach(()=>vi.useRealTimers());
  it("the builder opens full screen with Close", async () => {
    get.mockImplementation(async (path: string) => (path.endsWith("/sequences") ? { ok: true, data: [] } : { ok: true, data: [] }));
    render(<LinkedInSequences />);
    fireEvent.click(await screen.findByText("New sequence"));
    expect(screen.getByRole("dialog", { name: "Sequence builder" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "Sequence builder" })).toBeNull();
  });
  it("ticking 'already connected' switches to a message-first flow with no search box", async () => {
    get.mockImplementation(async (path: string) => (path.endsWith("/sequences") ? { ok: true, data: [] } : { ok: true, data: [] }));
    render(<LinkedInSequences />);
    fireEvent.click(await screen.findByText("New sequence"));
    fireEvent.click(screen.getByLabelText("People I'm already connected with"));
    expect(screen.queryByLabelText("Sales Navigator search URL")).toBeNull();
    expect(screen.getAllByTestId("li-flow-step")[0]!.textContent).toContain("Message");
    fireEvent.click(screen.getByText("Save sequence"));
    await waitFor(() => expect(post.mock.calls[0]![1].graph.connected_only).toBe(true));
  });
  it("each person sets their own invitations a day", async () => {
    render(<LinkedInSequences />);
    const box = await screen.findByLabelText("My invitations a day");
    expect((box as HTMLInputElement).value).toBe("20");
    fireEvent.change(box, { target: { value: "10" } });
    await waitFor(() => expect(put).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/me", { invites_per_day: 10 }));
  });
  it("shows each sequence's numbers, its team and search, and adds lenders and banks", async () => {
    render(<LinkedInSequences />);
    expect(await screen.findByText("PGI lenders")).toBeTruthy();
    expect(screen.getByText("18 (45%)")).toBeTruthy();
    expect(screen.getByText("Todd W, Andrew P")).toBeTruthy();
    expect(screen.getByText("75 from search")).toBeTruthy();
    fireEvent.click(screen.getByText("Add lenders and banks"));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/sequences/s1/enroll", { audience: "lenders", limit: 500 }));
    fireEvent.click(screen.getByText("Join team"));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/sequences/s1/team", { join: true }));
  });
  it("the session opens each step's page, copies the wording, and only explicit manual confirmation moves on", async () => {
    vi.useFakeTimers({toFake:["Date"]});
    vi.setSystemTime(new Date("2026-07-06T16:00:00Z"));
    post.mockResolvedValueOnce({ok:true,data:{ok:true,kind:"invite",outcome:"sent"}});
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    render(<LinkedInSequences />);
    fireEvent.click(await screen.findByText("Start session"));
    expect(await screen.findByText("Jane 1")).toBeTruthy();
    expect(screen.getByText(/3 of 20 invitations today/)).toBeTruthy();
    fireEvent.click(screen.getByText("Find on LinkedIn and copy"));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith("Hi Jane"));
    expect(open).toHaveBeenCalledWith(ITEM(1).open_url, "_blank", "noopener");
    fireEvent.keyDown(window, { key: "Enter" });
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Confirm manually · Invitation sent"));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/session/e1", { outcome: "sent" }));
    expect(await screen.findByText("Jane 2")).toBeTruthy();
    fireEvent.click(screen.getByText("Open in Sales Navigator and copy"));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith("PGI\n\nHi Jane"));
    expect(screen.getByText("Confirm manually · InMail sent")).toBeTruthy();
  });
  it("lists invitations waiting to be accepted and messages waiting for a reply", async () => {
    render(<LinkedInSequences />);
    const acc = await screen.findByTestId("li-pending");
    fireEvent.click(within(acc).getByRole("button", { name: "Accepted" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/pending-accepts/e9", {}));
    fireEvent.click(within(screen.getByTestId("li-replies")).getByRole("button", { name: "They replied" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/enrollments/e8/replied", {}));
  });
  it("requires independent verification for qualifying replies and separates opt-outs", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<LinkedInSequences/>);
    const replies=within(await screen.findByTestId("li-replies"));
    fireEvent.click(replies.getByText("Verified PGI reply"));
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(replies.getByText("Verified PGI reply"));
    await waitFor(()=>expect(post).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/enrollments/e8/replied",{verified_pgi_reply:true}));
    fireEvent.click(replies.getByText("Record opt-out"));
    await waitFor(()=>expect(post).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/enrollments/e8/replied",{opt_out:true}));
    confirm.mockRestore();
  });
  it("the builder starts with Todd's example, has the Sales Navigator box, and saves the graph", async () => {
    get.mockImplementation(async (path: string) => (path.endsWith("/sequences") ? { ok: true, data: [] } : { ok: true, data: [] }));
    render(<LinkedInSequences />);
    fireEvent.click(await screen.findByText("New sequence"));
    const flow = screen.getAllByTestId("li-flow-step").map((b) => b.textContent ?? "");
    expect(flow[0]).toContain("View profile");
    expect(flow.some((t) => t.includes("If accepted invitation (within 4 days)"))).toBe(true);
    expect(flow.some((t) => t.includes("Wait 2 hours"))).toBe(true);
    expect(screen.getAllByText("Yes").length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByTestId("li-flow-step").find((b) => (b.textContent ?? "").includes("Connection invitation"))!);
    expect((screen.getByLabelText("Invitation note") as HTMLTextAreaElement).value).toContain("{first_name}");
    expect((screen.getByText("+ Connection invitation") as HTMLButtonElement).disabled).toBe(true); // one per sequence
    fireEvent.change(screen.getByLabelText("Sales Navigator search URL"), { target: { value: "https://www.linkedin.com/sales/search/people?query=abc" } });
    fireEvent.click(screen.getByText("Save sequence"));
    await waitFor(() => expect(post.mock.calls[0]![0]).toBe("/api/v1/bi/linkedin-connect/sequences"));
    const body = post.mock.calls[0]![1];
    expect(body.search_url).toBe("https://www.linkedin.com/sales/search/people?query=abc");
    expect(body.graph.nodes.acc).toMatchObject({ kind: "if_accepted", yes: "w2", no: "inmail" });
  });
  it("click a step on the left, then a + in the flow, to add it", async () => {
    get.mockImplementation(async (path: string) => (path.endsWith("/sequences") ? { ok: true, data: [] } : { ok: true, data: [] }));
    render(<LinkedInSequences />);
    fireEvent.click(await screen.findByText("New sequence"));
    const before = screen.getAllByTestId("li-flow-step").length;
    fireEvent.click(screen.getByText("+ Task for me"));
    fireEvent.click(screen.getAllByTestId("li-drop")[0]!);
    expect(screen.getAllByTestId("li-flow-step").length).toBe(before + 1);
    expect(screen.getByLabelText("Task")).toBeTruthy(); // the new step is selected
  });
});
