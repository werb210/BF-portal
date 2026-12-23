// BF_PORTAL_PGI_REGISTER_v1
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.fn();
vi.mock("@/api", () => ({ api: (...a: unknown[]) => api(...a) }));
import RegisterTab from "../tabs/RegisterTab";

describe("PGI register tab", () => {
  it("lists firms and makes a link shown once", async () => {
    api.mockImplementation(async (path: string, init?: { method?: string }) => {
      if (path === "/api/v1/bi/pgi-register/links" && init?.method === "POST") return { ok: true, id: "l1", url: "https://www.boreal.insure/pgi-register?k=abc" };
      return { ok: true, links: [], rows: [{ company_id: "1", company: "Prairie Lending", city: "Austin", region: "TX", country: "US", registered_at: "2026-11-25T18:00:00Z",
        registered_reason: "clicked a link", first_emailed: null, first_clicked: "2026-11-25T18:00:00Z", first_replied: null, first_call: null,
        intake_opened: null, intake_sent: null, existing_agreement: null, existing_agreement_with: null, stage: "Clicked", people: [] }] };
    });
    render(<RegisterTab />);
    await waitFor(() => expect(screen.getByText("Prairie Lending")).toBeTruthy());
    fireEvent.click(screen.getByTestId("register-make-link"));
    await waitFor(() => expect(screen.getByTestId("register-new-link").textContent).toContain("pgi-register?k=abc"));
  });
});

describe("BI_PORTAL_REGISTER_DELIVERY_v1", () => {
  it("shows what happened to the last Friday email for each address", async () => {
    api.mockImplementation(async (path: string) => {
      if (path === "/api/v1/bi/pgi-register/weekly") return { ok: true, settings: { enabled: true, to_address: "craig@pgicover.test", cc_address: "todd.w@boreal.financial" },
        sends: [{ sent_at: "2026-12-25T15:15:00Z", to_address: "craig@pgicover.test", firms: 700, new_firms: 60, is_test: false,
          delivery: [{ email: "craig@pgicover.test", status: "dropped", at: "2026-12-25T15:16:00Z", reason: "Bounced Address" }, { email: "todd.w@boreal.financial", status: "delivered", at: "2026-12-25T15:16:00Z", reason: null }] }] };
      return { ok: true, links: [], rows: [] };
    });
    render(<RegisterTab />);
    const list = await screen.findByLabelText("Delivery of the last email");
    expect(list.textContent).toContain("craig@pgicover.test: not sent (blocked by SendGrid) (Bounced Address)");
    expect(list.textContent).toContain("todd.w@boreal.financial: delivered");
  });
});
