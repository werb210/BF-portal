// BF_PORTAL_INTEGRATION_ERRORS_v1
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/api", () => ({ default: api }));

import IntegrationErrorsSettings from "../IntegrationErrorsSettings";

describe("Integration errors", () => {
  beforeEach(() => {
    api.get.mockReset(); api.post.mockReset();
    api.get.mockResolvedValue({
      errors: [{ id: "e1", service: "twilio", kind: "sms_undelivered", message: "Text undelivered (Twilio error 30007)", target: "+15875551234", occurred_at: "2026-12-07T20:00:00Z", resolved_at: null }],
      services: { sendgrid: { open: 0, last_at: null }, twilio: { open: 1, last_at: "2026-12-07T20:00:00Z" }, microsoft: { open: 0, last_at: null }, signnow: { open: 0, last_at: null } },
    });
    api.post.mockResolvedValue({ ok: true, resolved: 1 });
  });

  it("shows open failures with a count per service", async () => {
    render(<IntegrationErrorsSettings />);
    expect(await screen.findByText("Text not delivered")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Twilio texts (1 open)" })).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/api/integration-errors", { params: { status: "open", service: undefined } });
  });

  it("marks one fixed", async () => {
    render(<IntegrationErrorsSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Mark fixed" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/api/integration-errors/e1/resolve"));
  });
});
