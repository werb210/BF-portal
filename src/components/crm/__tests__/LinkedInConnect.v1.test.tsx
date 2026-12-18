// BF_PORTAL_LINKEDIN_CONNECT_QUEUE_v1
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const get = vi.fn();
const post = vi.fn();
vi.mock("@/api", () => ({ api: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) } }));

import { LinkedInConnectButton, LinkedInInviteList, linkedInOpenUrl } from "../LinkedInConnect";

beforeEach(() => { get.mockReset(); post.mockReset(); post.mockResolvedValue({ ok: true }); });

describe("LinkedIn connect", () => {
  it("opens the profile, or a LinkedIn search for the name and company", () => {
    expect(linkedInOpenUrl({ linkedin_url: "https://www.linkedin.com/in/jane/" })).toBe("https://www.linkedin.com/in/jane/");
    expect(linkedInOpenUrl({ name: "Jane Doe", company_name: "Acme" })).toBe("https://www.linkedin.com/search/results/people/?keywords=Jane%20Doe%20Acme");
    expect(linkedInOpenUrl({ name: "Dan Lanchoney", company_name: "Drladvisory", email: "dlanchoney@drladvisory.com" })).toBe("https://www.linkedin.com/search/results/people/?keywords=Dan%20Lanchoney");
    // LINKEDIN_SEARCH_SHORT_COMPANY_v1 - legal endings dropped, first two words only
    expect(linkedInOpenUrl({ name: "Samantha McDavid", company_name: "Kentucky Farmers Bank Corporation" })).toBe("https://www.linkedin.com/search/results/people/?keywords=Samantha%20McDavid%20Kentucky%20Farmers");
    expect(linkedInOpenUrl({ name: "Rob Evans", company_name: "The Business Development Corporation of South Carolina" })).toBe("https://www.linkedin.com/search/results/people/?keywords=Rob%20Evans%20Business%20Development");
    expect(linkedInOpenUrl({ name: "OC Isaac", company_name: "TruFund Financial Services, Inc." })).toBe("https://www.linkedin.com/search/results/people/?keywords=OC%20Isaac%20TruFund%20Financial");
  });

  it("records the invite after the person is opened", async () => {
    // BF_PORTAL_LINKEDIN_MORE_v1 - the note is copied when LinkedIn is opened
    const writeText = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clipboard: { writeText } });
    get.mockResolvedValue({ ok: true, data: { note: "Hi Jane, I'm with Boreal Financial." } });
    render(<LinkedInConnectButton contactId="c1" name="Jane Doe" companyName="Acme" />);
    await waitFor(() => expect(get).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    fireEvent.click(screen.getByText("Connect on LinkedIn"));
    expect(writeText).toHaveBeenCalledWith("Hi Jane, I'm with Boreal Financial.");
    fireEvent.click(screen.getByText("I sent the invite"));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/linkedin-connect/contacts/c1/status", { status: "invited" }));
    expect(await screen.findByText("LinkedIn: Invite sent")).toBeTruthy();
  });

  it("shows today's list with the weekly count", async () => {
    get.mockResolvedValue({ ok: true, data: { items: [{ id: "c1", name: "Jane Doe", company_name: "Acme", job_title: null, linkedin_url: null, open_url: "https://www.linkedin.com/search/results/people/?keywords=Jane", reason: "Open deal" }], invitedToday: 2, invitedThisWeek: 30, weeklyLimit: 100, daily: 15, remaining: 400 } });
    render(<LinkedInInviteList />);
    expect(await screen.findByText("Jane Doe")).toBeTruthy();
    expect(screen.getByText(/30 of 100 this week/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("LinkedIn profile link for Jane Doe"), { target: { value: "linkedin.com/in/jane" } });
    fireEvent.click(screen.getByText("Invite sent"));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/linkedin-connect/contacts/c1/status", { status: "invited", linkedin_url: "linkedin.com/in/jane" }));
  });

  // BI_PORTAL_LINKEDIN_MARK_FEEDBACK_v1
  it("a search-page link is left out, the invite still saves, and the row says why", async () => {
    post.mockReset(); post.mockResolvedValue({ ok: true, data: {} });
    get.mockResolvedValue({ ok: true, data: { items: [{ id: "c1", name: "Jane Doe", company_name: "Acme", job_title: null, linkedin_url: null, open_url: "https://www.linkedin.com/search/results/people/?keywords=Jane", reason: "Open deal" }], invitedToday: 0, invitedThisWeek: 0, weeklyLimit: 100, daily: 15, remaining: 400 } });
    render(<LinkedInInviteList />);
    expect(await screen.findByText("Jane Doe")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("LinkedIn profile link for Jane Doe"), { target: { value: "https://www.linkedin.com/search/results/people/?keywords=Jane" } });
    fireEvent.click(screen.getByText("Invite sent"));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/linkedin-connect/contacts/c1/status", { status: "invited" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/search page, not their profile/);
  });

  it("stays hidden when the list can't be read", async () => {
    get.mockResolvedValue({ data: { tasks: [] } });
    const { container } = render(<LinkedInInviteList />);
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(container.innerHTML).toBe("");
  });
});

// BF_PORTAL_LINKEDIN_PGI_LIST_v1
import SiloContext from "@/context/SiloContext";
describe("PGI invite list", () => {
  it("uses Boreal Risk Management's contacts in the Insurance silo, filters to no email, and shows the first message", async () => {
    get.mockResolvedValue({ ok: true, data: { items: [{ id: "b1", name: "Jane Doe", company_name: "First Bank", job_title: "VP Lending", linkedin_url: null, open_url: "https://www.linkedin.com/search/results/people/?keywords=Jane", reason: "Lender or bank", note: "Hi Jane" }], invitedToday: 0, invitedThisWeek: 0, weeklyLimit: 100, daily: 15, remaining: 40 } });
    post.mockResolvedValue({ ok: true, data: { message: "Thanks for connecting, Jane.", open_url: "https://www.linkedin.com/in/jane/" } });
    render(<SiloContext.Provider value={{ silo: "BI" } as any}><LinkedInInviteList /></SiloContext.Provider>);
    expect(await screen.findByText("Jane Doe")).toBeTruthy();
    expect(get).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/queue?limit=20");
    // LINKEDIN_COPY_NOTE_v1 - the note can be copied again
    const writeText = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clipboard: { writeText } });
    fireEvent.click(screen.getByText("Copy note"));
    expect(writeText).toHaveBeenCalledWith("Hi Jane");
    fireEvent.click(screen.getByLabelText("No email only"));
    await waitFor(() => expect(get).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/queue?no_email=1&limit=20"));
    fireEvent.click(await screen.findByText("Already connected"));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/v1/bi/linkedin-connect/contacts/b1/status", { status: "connected" }));
    expect(await screen.findByText("Thanks for connecting, Jane.")).toBeTruthy();
  });
});
