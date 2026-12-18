// BF_PORTAL_PGI_REGISTER_v1
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.fn();
vi.mock("@/api", () => ({ api: (...a: unknown[]) => api(...a) }));
import {AuthContext} from "@/auth/AuthContext";
import RegisterTab from "../tabs/RegisterTab";

describe("PGI register tab", () => {
  it("lists firms and makes a link shown once", async () => {
    api.mockImplementation(async (path: string, init?: { method?: string }) => {
      if (path === "/api/v1/bi/pgi-register/links" && init?.method === "POST") return { ok: true, id: "l1", url: "https://www.boreal.insure/pgi-register?k=abc" };
      return { ok: true, links: [], rows: [{ company_id: "1", company: "Prairie Lending", city: "Austin", region: "TX", country: "US", registered_at: "2026-11-25T18:00:00Z",
        registered_reason: "clicked a link", first_emailed: null, first_clicked: "2026-11-25T18:00:00Z", first_replied: null, first_call: null,
        intake_opened: null, intake_sent: null, existing_agreement: null, existing_agreement_with: null, stage: "Clicked", people: [] }] };
    });
    render(<AuthContext.Provider value={{user:{role:"Admin"}} as any}><RegisterTab /></AuthContext.Provider>);
    await waitFor(() => expect(screen.getByText("Prairie Lending")).toBeTruthy());
    fireEvent.click(screen.getByTestId("register-make-link"));
    await waitFor(() => expect(screen.getByTestId("register-new-link").textContent).toContain("pgi-register?k=abc"));
  });
});
