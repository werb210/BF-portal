// BF_PORTAL_LINKEDIN_CONNECT_v1
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const { get, post, patch } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock("@/api", () => ({ api: { get, post, patch } }));

import { LinkedInAudiencePushButtons, LinkedInConnectPanel, LinkedInLeadsPanel } from "@/components/marketing/LinkedInLeadSync";

const base = {
  app_configured: true, connected: false, account_id: null, scopes_granted: null, connected_at: null, refresh_expires_at: null,
  redirect_uri: "https://server.boreal.financial/api/linkedin-ads/callback",
  lead_sync: { last_at: null, last_error: null, total: 0, last_30_days: 0 }, audiences: [], conversions_configured: false,
};

beforeEach(() => { get.mockReset(); post.mockReset(); patch.mockReset(); });

describe("LinkedIn Ads in the portal", () => {
  it("asks for the app keys and shows the redirect URL until they are set", async () => {
    get.mockResolvedValue({ ok: true, ...base, app_configured: false });
    render(<LinkedInConnectPanel />);
    expect(await screen.findByText(/Settings > Risk and ID checks > Your services/)).toBeInTheDocument();
    expect(screen.getByText(base.redirect_uri)).toBeInTheDocument();
  });

  it("Connect asks the server for LinkedIn's sign-in link", async () => {
    get.mockResolvedValue({ ok: true, ...base });
    post.mockResolvedValue({ ok: true, url: "" });
    render(<LinkedInConnectPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Connect LinkedIn Ads" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/linkedin-ads/connect", {}));
  });

  it("lists leads with their CRM contact and syncs on demand", async () => {
    get.mockImplementation(async (path: string) => {
      if (path === "/api/linkedin-ads/status") return { ok: true, ...base, connected: true, account_id: "5551234" };
      if (path === "/api/linkedin-ads/leads") return { ok: true, leads: [{ id: "l1", form_name: "Equipment", submitted_at: "2026-12-08T15:00:00Z", silo: "BF", name: "Jane Doe", email: "j@x.com", phone: null, company: "Acme Paving", job_title: "Owner", contact_id: "c1", contact_name: "Jane Doe", note: null }] };
      if (path === "/api/linkedin-ads/forms") return { ok: true, forms: [{ form_id: "3162", name: "Equipment", silo: "BF", leads: 1 }] };
      throw new Error("unexpected " + path);
    });
    post.mockResolvedValue({ ok: true, result: { added: 2, contactsCreated: 1 } });
    render(<LinkedInLeadsPanel />);
    expect(await screen.findByText("Acme Paving")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Silo for Equipment"), { target: { value: "BI" } });
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/api/linkedin-ads/forms/3162", { silo: "BI" }));
    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    expect(await screen.findByText("2 new lead(s), 1 new contact(s).")).toBeInTheDocument();
  });

  it("sends the ideal-client list straight to LinkedIn", async () => {
    get.mockResolvedValue({ ok: true, ...base, connected: true, account_id: "5551234" });
    post.mockResolvedValue({ ok: true, result: { total: 320, added: 320, removed: 0, created: true, name: "Boreal BF - ideal funded clients" } });
    render(<LinkedInAudiencePushButtons filters={() => ({ minAmount: 100000 })} />);
    fireEvent.click(await screen.findByRole("button", { name: "Send ideal clients to LinkedIn" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/linkedin-ads/audiences/push", { type: "seed", minAmount: 100000 }));
    expect(await screen.findByText(/320 people/)).toBeInTheDocument();
  });
});
