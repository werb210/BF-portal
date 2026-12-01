// BF_PORTAL_BOARD_ORDER_v1 - dropping a card on another card in the same column saves the new order.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import PipelinePage from "@/pages/pipeline/PipelinePage";

const apiMock = vi.hoisted(() => Object.assign(vi.fn(), { get: vi.fn(), post: vi.fn(async () => ({ ok: true })), patch: vi.fn(), delete: vi.fn() }));
vi.mock("@/api", () => ({ api: apiMock }));

const card = (id: string) => ({ id, name: `Biz ${id}`, pipeline_state: "Received", requested_amount: 1000, created_at: new Date().toISOString() });

describe("pipeline manual sort", () => {
  it("puts the dragged card above the card it is dropped on and saves the column order", async () => {
    apiMock.mockResolvedValueOnce({ items: [card("a"), card("b"), card("c")] });
    render(<MemoryRouter><PipelinePage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId("pipeline-card-c")).toBeInTheDocument());
    const dt = { effectAllowed: "", dropEffect: "" };
    fireEvent.dragStart(screen.getByTestId("pipeline-card-c"), { dataTransfer: dt });
    fireEvent.dragOver(screen.getByTestId("pipeline-card-a"), { dataTransfer: dt });
    fireEvent.drop(screen.getByTestId("pipeline-card-a"), { dataTransfer: dt });
    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith("/api/portal/applications/board-order", { stage: "Received", ids: ["c", "a", "b"] }));
    const order = screen.getAllByTestId(/^pipeline-card-/).map((el) => el.getAttribute("data-testid"));
    expect(order).toEqual(["pipeline-card-c", "pipeline-card-a", "pipeline-card-b"]);
  });
});
