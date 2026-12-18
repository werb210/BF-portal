import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import SiloContext from "@/context/SiloContext";
import { AuthContext, type AuthContextValue } from "@/auth/AuthContext";
import Acquisition, { routeLabel } from "../Acquisition";
import Register from "../tabs/RegisterTab";
import { parseProspects } from "../SalesList";
import { invitationWindow } from "@/components/crm/pgiSchedule";
import { defaultGraph, problemsOf } from "@/components/crm/LinkedInSequences";

const { get, raw, page, post } = vi.hoisted(() => ({ get: vi.fn(), raw: vi.fn(), page: vi.fn(), post: vi.fn() }));
vi.mock("@/api", () => ({ api: Object.assign(get, { get, post }), apiGetEnvelope: page, rawApiFetch: raw }));
function mount(role = "Staff", silo: "bi" | "bf" | "slf" = "bi", register = false) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <SiloContext.Provider value={{ silo, setSilo: vi.fn() }}>
        <AuthContext.Provider value={{ user: { id: "staff", role } } as AuthContextValue}>
          {register ? <Register /> : <Acquisition navigate={vi.fn()} />}
        </AuthContext.Provider>
      </SiloContext.Provider>
    </QueryClientProvider>,
  );
}
const when = "2026-07-06T14:00:00Z";
const route = { contact_id: "c", path: "linkedin", reason: "manual_linkedin", evaluated_at: when };
beforeEach(() => {
  get.mockImplementation(async (path: string) => {
    if (path.endsWith("/engagement/contacts/c"))
      return {
        contact: {
          contact_id: "c",
          stage: "replied",
          flow_name: "Bank introduction",
          owner_user_id: "staff",
          events: [{ at: when, kind: "responded", actor_name: "Andrew" }],
        },
      };
    if (path.includes("/board?stage="))
      return {
        stages: [
          { count: 1, cards: [{ contact_id: "c", full_name: "Pat", owner_name: "Andrew", meeting_at: when }] },
        ],
      };
    if (path.endsWith("/capabilities")) return { advertising: "bf_staff_only", personalLinkedIn: false };
    if (path === "/api/linkedin-ads/status")
      return {
        connected: true,
        account_id: "123",
        accounts: [{ id: "123" }],
        scopes_granted: "r_ads r_ads_reporting",
        lead_sync: { last_30_days: 2 },
        audiences: [],
      };
    if (path === "/api/linkedin-ads/pgi/conversions") return { days: 30, impressions: 16, clicks: 3, conversions: 1 };
    if (path === "/api/pgi/v1/review")
      return { events: [{ id: "producer", source: "linkedin_mail", state: "review", kind: "message_notice" }] };
    if (path.endsWith("/bf/review"))
      return [{ id: "consumer", source: "pgi_page", reason: "missing_contact", kind: "created" }];
    if (path.endsWith("/queue"))
      return [
        { id: "j", state: "manual", contact_id: "c", attempts: 0, channel: "human", payload: {}, owner_id: "staff" },
        { id: "k", state: "manual", contact_id: "b", attempts: 0, channel: "human", payload: {}, owner_id: "other" },
      ];
    if (path.includes("/routes?")) return [route];
    if (path.endsWith("/evidence"))
      return [
        { id: "e", kind: "acceptance_notice", verified: true, qualifying: true, occurred_at: when, rep_id: "Tony" },
      ];
    if (path.endsWith("/bookings")) return [{ id: "b", kind: "cancelled", starts_at: when, occurred_at: when }];
    if (path.endsWith("/timeline") || path.endsWith("/engagement")) return { events: [] };
    if (path.endsWith("/flows"))
      return { flows: [{ id: "f", name: "Lender flow", status: "paused", waiting: 13, emailed: 2 }] };
    if (path.endsWith("/pgi-register"))
      return {
        rows: [
          {
            company: "Example Bank",
            company_id: "x",
            rep_name: "Tony",
            registered_reason: "accepted our LinkedIn invitation",
            registered_at: when,
            people: [{ name: "Client", email: "staff@example.test", notes: "private" }],
          },
        ],
      };
    if (path.endsWith("/weekly"))
      return {
        deliveries: [{ id: "d", recipient: "carrier", week_key: "2026-W18", state: "attempting", sha256: "digest" }],
      };
    if (path.endsWith("/reconciliation"))
      return {
        firms: [{ company_id: "x", legal_name: "Example Bank", registered_at: when }],
        bf_tasks_to_verify: [],
      };
    return [];
  });
  page.mockResolvedValue({
    data: [
      {
        id: "c",
        full_name: "Synthetic",
        tags: ["linkedin_connection"],
        company_id: "f",
        company_name: "Example Bank",
      },
    ],
    total: 26,
  });
});
describe("BI acquisition", () => {
  it.each(["bf", "slf"] as const)("never reads in %s", (silo) => {
    mount("Admin", silo);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(get).not.toHaveBeenCalled();
  });
  it("uses BF reporting and blocks ad submissions without write grants", async () => {
    mount("Marketing");
    await screen.findByText("Synthetic");
    fireEvent.click(screen.getByText("Advertising"));
    expect(await screen.findByText(/16 impressions/)).toBeTruthy();
    expect(screen.getByText("Submit seed")).toBeDisabled();
    expect(screen.getByText("Apply targeting")).toBeDisabled();
    expect(post).not.toHaveBeenCalled();
  });
  it("keeps producer verification separate from BI retry after CRM correction", async () => {
    mount("Admin");
    post.mockResolvedValue({ state: "review" });
    raw.mockResolvedValue({ status: 204 });
    fireEvent.click(await screen.findByText(/Review · 2/));
    fireEvent.click(await screen.findByText("Retry after correction"));
    await screen.findByText("BI state · review");
    expect(post).toHaveBeenCalledWith("/api/v1/bi/pgi-acquisition/v1/bf/review/consumer", { action: "retry" });
    fireEvent.change(await screen.findByLabelText("Independently verified email"), {
      target: { value: "test@example.org" },
    });
    fireEvent.click(screen.getByText("Confirm verified match"));
    await waitFor(() =>
      expect(raw).toHaveBeenCalledWith(
        "/api/pgi/v1/review/producer",
        expect.objectContaining({ body: { action: "resolve", email: "test@example.org" } }),
      ),
    );
  });
  it("denies non-staff", () => {
    mount("Lender");
    expect(page).not.toHaveBeenCalled();
  });
  it("paginates no-email contacts and separates notices, ownership and cancellations", async () => {
    mount();
    expect(await screen.findByText(/Manual LinkedIn/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Email coverage"), { target: { value: "no_email" } });
    fireEvent.click(await screen.findByText("Next"));
    await waitFor(() =>
      expect(page).toHaveBeenCalledWith(expect.stringMatching(/reach=no_email.*page=2/), expect.anything()),
    );
    fireEvent.click(await screen.findByText("History & bookings"));
    expect(await screen.findByText("CRM only")).toBeTruthy();
    expect(screen.getByText(/Booking · cancelled/)).toBeTruthy();
    expect(screen.getByText(/Rep Tony/)).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });
  it("links meetings to the owner and logs a human note without sending", async () => {
    mount();
    post.mockResolvedValue({ ok: true });
    fireEvent.click(screen.getByText("Inbox & meetings"));
    fireEvent.change(screen.getByLabelText("Outreach stage"), { target: { value: "initial_call" } });
    fireEvent.click(await screen.findByText("Pat"));
    expect(await screen.findByText(/Outreach · responded/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Completed human follow-up/), {
      target: { value: "Answered in assigned mailbox" },
    });
    fireEvent.click(screen.getByText("Log completed follow-up"));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/api/v1/bi/engagement/contacts/c/action", {
        action: "followed_up",
        note: "Answered in assigned mailbox",
      }),
    );
    expect(post).toHaveBeenCalledTimes(1);
  });
  it("shows paused campaigns without enabling staff preview", async () => {
    mount();
    fireEvent.click(screen.getByText("Campaigns"));
    expect(await screen.findByText(/Lender flow · paused/)).toBeTruthy();
    expect(screen.getByText("Admin dry run")).toBeDisabled();
    expect(screen.getByText(/13 waiting · 2 emailed/)).toBeTruthy();
  });
  it("respects assignment and requires HTTP 204 before completion", async () => {
    mount();
    fireEvent.click(await screen.findByText(/Review · 2/));
    const buttons = screen.getAllByText("Claim work");
    expect(buttons[1]).toBeDisabled();
    raw.mockResolvedValueOnce({ status: 200 }).mockResolvedValue({ status: 204 });
    fireEvent.click(buttons[0]!);
    expect(await screen.findByRole("alert")).toHaveTextContent("not confirmed");
    expect(screen.queryByText(/Close reviewed/)).toBeNull();
    fireEvent.click(buttons[0]!);
    fireEvent.click(await screen.findByText(/Close reviewed/));
    expect(await screen.findByText(/No delivery recorded/)).toBeTruthy();
    expect(raw).toHaveBeenLastCalledWith(
      expect.stringMatching(/queue\/j\/complete$/),
      expect.objectContaining({ method: "POST" }),
    );
    expect(get.mock.calls.some(([path]) => String(path).endsWith("/review"))).toBe(false);
  });
  it("keeps credit and delivery history private, flags historical acceptances", async () => {
    mount("Staff", "bi", true);
    expect(await screen.findByText(/Historical acceptance · non-qualifying/)).toBeTruthy();
    expect(screen.getByText("Make a link for PGI")).toBeDisabled();
    expect(screen.getByText("digest")).toBeTruthy();
    fireEvent.click(screen.getByText("Review historical acceptances"));
    expect(await screen.findByText(/No verified alternative/)).toBeTruthy();
    expect(screen.queryByText("Reconcile historical evidence")).toBeNull();
    fireEvent.click(screen.getByText("Carrier preview"));
    expect(screen.getByText(/Client/)).toBeTruthy();
    expect(screen.queryByText(/Tony|private|digest/)).toBeNull();
    expect(post).not.toHaveBeenCalled();
  });
  it("prioritizes suppression and keeps missing email out of email routes", () => {
    expect(routeLabel({ email: null, marketing_contact: false, marketing_block: "unsubscribe" }, route)).toContain(
      "blocked",
    );
    expect(
      routeLabel({ email: null, marketing_contact: true, marketing_block: null }, { ...route, path: "email" }),
    ).toMatch(/Missing email/);
  });
  it("blocks phone tasks and duplicate lead links", () => {
    const g = defaultGraph();
    g.nodes.task!.text = "Call the prospect";
    expect(problemsOf(g).task).toMatch(/digital/);
    const item = "Test\tBank\tVP\thttps://www.linkedin.com/sales/lead/abc";
    expect(parseProspects(item)).toHaveLength(1);
    expect(() => parseProspects(item + "\n" + item)).toThrow(/duplicate/);
    expect(() => parseProspects(item.replace("linkedin.com", "linkedin.com.example.org"))).toThrow();
  });
  it("applies Alberta civil time across DST and respects lower limits", () => {
    expect(invitationWindow(19, 25, new Date(when))).toBe(true);
    expect(invitationWindow(20, 25, new Date(when))).toBe(false);
    expect(invitationWindow(10, 10, new Date(when))).toBe(false);
    expect(invitationWindow(1, 20, new Date("2026-01-05T14:00:00Z"))).toBe(false);
    expect(invitationWindow(1, 20, new Date("2026-01-05T23:00:00Z"))).toBe(false);
    expect(invitationWindow(1, 20, new Date("2026-07-04T16:00:00Z"))).toBe(false);
  });
});
