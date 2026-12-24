// BF_PORTAL_POLICY_DOCS_v1
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
const raw = vi.fn(async () => ({ ok: true }));
vi.mock("@/api", () => ({ rawApiFetch: (...a: unknown[]) => (raw as any)(...a) }));
vi.mock("@/lib/authToken", () => ({ getAuthToken: () => "t" }));
import PolicyDocsUpload from "../PolicyDocsUpload";

describe("policy documents upload", () => {
  it("sends the files to BI-Server for the application", async () => {
    render(<PolicyDocsUpload applicationId="a1" />);
    fireEvent.change(screen.getByLabelText("Add policy documents"), { target: { files: [new File(["%PDF"], "policy.pdf", { type: "application/pdf" })] } });
    await waitFor(() => expect(raw).toHaveBeenCalled());
    expect((raw.mock.calls[0] as any)[0]).toBe("/api/v1/bi/applications/a1/policy-documents");
    expect(await screen.findByRole("status")).toBeTruthy();
  });
});
