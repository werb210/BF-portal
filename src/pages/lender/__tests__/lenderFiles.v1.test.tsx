// BF_PORTAL_LENDER_FILE_STATUS_v1
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
const get = vi.fn(), post = vi.fn(async () => ({ clientTold: true }));
vi.mock("@/api", () => ({ api: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => (post as any)(...a) } }));
import LenderFilesSection from "../LenderFilesSection";

describe("files we sent you", () => {
  it("lists the files and sends a need-more-info request", async () => {
    get.mockResolvedValue({ documents: { bank_statements: "Bank statements" }, files: [{ applicationId: "a1", businessName: "Acme", requestedAmount: 250000, productCategory: "TERM", sentAt: "2026-12-20", stage: "With you", openRequests: 0 }] });
    render(<LenderFilesSection />);
    expect(await screen.findByText("Acme")).toBeTruthy();
    fireEvent.click(screen.getByText("Need more info"));
    fireEvent.click(screen.getByLabelText("Bank statements"));
    fireEvent.click(screen.getByText("Send"));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/lender-files/a1/request-info", { documents: ["bank_statements"], note: "" }));
    expect(await screen.findByRole("status")).toBeTruthy();
  });
});
