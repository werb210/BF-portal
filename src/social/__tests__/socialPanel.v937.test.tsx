// BF_PORTAL_v937_SOCIAL_POSTING
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), del: vi.fn(), raw: vi.fn() }));
vi.mock("@/api", () => ({ api: { get: (...a: unknown[]) => h.get(...a), post: (...a: unknown[]) => h.post(...a), delete: (...a: unknown[]) => h.del(...a) }, rawApiFetch: (...a: unknown[]) => h.raw(...a) }));
import SocialPanel from "../SocialPanel";

const NETWORKS = [
  { key: "facebook", label: "Facebook", provider: "meta", configured: true, settings: [] },
  { key: "instagram", label: "Instagram", provider: "meta", configured: true, settings: [] },
  { key: "x", label: "X", provider: "x", configured: false, settings: ["X_CLIENT_ID", "X_CLIENT_SECRET"] },
  { key: "bluesky", label: "Bluesky", provider: "bluesky", configured: true, settings: [] },
];
const ACCOUNTS = [{ id: "a1", network: "facebook", name: "Boreal Financial", status: "connected", last_error: null }, { id: "a2", network: "instagram", name: "@boreal", status: "connected", last_error: null }];

beforeEach(() => {
  h.get.mockReset(); h.post.mockReset();
  h.get.mockImplementation(async (url: string) => (url.includes("/accounts") ? { networks: NETWORKS, accounts: ACCOUNTS, ready: true } : { posts: [] }));
});

describe("Marketing > Social", () => {
  it("posting screen has no connect or disconnect buttons", async () => {
    render(<SocialPanel />);
    await screen.findByText("Boreal Financial");
    expect(screen.queryByTestId("connect-x")).toBeNull();
    expect(screen.queryByRole("button", { name: "Disconnect" })).toBeNull();
    expect(screen.getByTestId("social-body")).toBeTruthy();
  });

  it("set-up screen offers to connect each network and says which are not set up yet", async () => {
    render(<SocialPanel mode="accounts" />);
    expect(await screen.findByText("Connect Facebook and Instagram")).toBeTruthy();
    expect((screen.getByTestId("connect-x") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("connect-x").textContent).toContain("not set up yet");
    expect(screen.queryByTestId("social-body")).toBeNull();
  });

  it("posts one message to the ticked accounts", async () => {
    h.post.mockResolvedValue({ post: { id: "p1", status: "published", account_ids: ["a1"], results: {} } });
    render(<SocialPanel />);
    await screen.findByText("Boreal Financial");
    fireEvent.change(screen.getByTestId("social-body"), { target: { value: "New equipment rates" } });
    fireEvent.click(screen.getAllByRole("checkbox")[0]!);
    expect(screen.getByTestId("social-send").textContent).toBe("Post to 1 account");
    fireEvent.click(screen.getByTestId("social-send"));
    await waitFor(() => expect(h.post).toHaveBeenCalledWith("/api/social/posts", { body: "New equipment rates", link_url: null, image_url: null, account_ids: ["a1"], scheduled_at: null }));
    expect(await screen.findByText("Posted to every account.")).toBeTruthy();
  });

  it("takes the picture from the linked article and posts with it (v951)", async () => {
    h.get.mockImplementation(async (url: string) => (url.includes("/link-preview") ? { preview: { title: "Rates hold", description: "The bank held rates.", site: "Example News", image_url: "https://cdn.news.example/a.jpg" } }
      : url.includes("/accounts") ? { networks: NETWORKS, accounts: ACCOUNTS, ready: true } : { posts: [] }));
    h.post.mockResolvedValue({ post: { id: "p2", status: "published", account_ids: ["a1"], results: {} } });
    render(<SocialPanel />);
    await screen.findByText("Boreal Financial");
    fireEvent.change(screen.getByTestId("social-body"), { target: { value: "Worth a read" } });
    const link = screen.getByTestId("social-link");
    fireEvent.change(link, { target: { value: "https://news.example/story" } });
    fireEvent.blur(link);
    expect((await screen.findByTestId("social-link-found")).textContent).toContain("Rates hold");
    expect(h.get).toHaveBeenCalledWith("/api/social/link-preview?url=https%3A%2F%2Fnews.example%2Fstory");
    expect((screen.getByTestId("social-headline") as HTMLInputElement).value).toBe("Rates hold"); // BF_PORTAL_SOCIAL_HEADLINE_v1
    fireEvent.click(screen.getAllByRole("checkbox")[0]!);
    fireEvent.click(screen.getByTestId("social-send"));
    await waitFor(() => expect(h.post).toHaveBeenCalledWith("/api/social/posts", { body: "Worth a read", link_url: "https://news.example/story", image_url: "https://cdn.news.example/a.jpg", link_title: "Rates hold", link_description: "The bank held rates.", account_ids: ["a1"], scheduled_at: null }));
  });

  it("says so when the article has no picture, and does not look up a half-typed link (v951)", async () => {
    h.get.mockImplementation(async (url: string) => (url.includes("/link-preview") ? { preview: { title: "No art", image_url: null } }
      : url.includes("/accounts") ? { networks: NETWORKS, accounts: ACCOUNTS, ready: true } : { posts: [] }));
    render(<SocialPanel />);
    await screen.findByText("Boreal Financial");
    const link = screen.getByTestId("social-link");
    fireEvent.change(link, { target: { value: "https://" } });
    fireEvent.blur(link);
    expect(h.get.mock.calls.some((c) => String(c[0]).includes("/link-preview"))).toBe(false);
    fireEvent.change(link, { target: { value: "https://news.example/plain" } });
    fireEvent.blur(link);
    expect((await screen.findByTestId("social-link-none")).textContent).toContain("no picture");
  });

  it("won't send to Instagram without a picture", async () => {
    render(<SocialPanel />);
    await screen.findByText("@boreal");
    fireEvent.change(screen.getByTestId("social-body"), { target: { value: "Hi" } });
    fireEvent.click(screen.getAllByRole("checkbox")[1]!);
    expect(screen.getByText("Instagram needs a picture.")).toBeTruthy();
    expect((screen.getByTestId("social-send") as HTMLButtonElement).disabled).toBe(true);
  });
  // BF_PORTAL_SOCIAL_HIDE_SHARED_v1
  it("hides Share to profiles once every profile has the post", async () => {
    const LI = [{ id: "pg", network: "linkedin", name: "Boreal Risk Management (page)", status: "connected", last_error: null }, { id: "td", network: "linkedin", name: "Todd", status: "connected", last_error: null }, { id: "an", network: "linkedin", name: "Andrew", status: "connected", last_error: null }];
    const page = { id: "p1", body: "Big news", link_url: null, image_url: null, account_ids: ["pg"], scheduled_at: null, status: "published", created_at: "2026-12-13", published_at: "2026-12-13", results: { pg: { ok: true, network: "linkedin", external_id: "urn:li:share:1" } } };
    const shareTodd = { id: "p2", body: "", link_url: null, image_url: null, account_ids: ["td"], scheduled_at: null, status: "published", created_at: "2026-12-13", published_at: "2026-12-13", reshare_of: "urn:li:share:1", results: { td: { ok: true, network: "linkedin", external_id: "urn:li:share:2" } } };
    const shareAndrew = { ...shareTodd, id: "p3", account_ids: ["an"], results: { an: { ok: true, network: "linkedin", external_id: "urn:li:share:3" } } };
    const setup = (posts: unknown[]) => h.get.mockImplementation(async (url: string) => (url.includes("/accounts") ? { networks: NETWORKS, accounts: LI, ready: true } : { posts }));
    setup([page, shareTodd]);
    const { unmount } = render(<SocialPanel />);
    expect(await screen.findByText("Share to profiles")).toBeTruthy();
    unmount();
    setup([page, shareTodd, shareAndrew]);
    render(<SocialPanel />);
    await screen.findAllByText("Big news");
    expect(screen.queryByText("Share to profiles")).toBeNull();
  });
});
