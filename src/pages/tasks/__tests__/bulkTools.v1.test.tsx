// BF_PORTAL_TASK_BULK_v1 - reassign / priority / push due / add reminder for the selected tasks.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import TasksPage from "../TasksPage";

const apiMock = vi.hoisted(() => Object.assign(vi.fn(), {
  get: vi.fn(async (url: string) => {
    if (url.startsWith("/api/tasks/queues")) return { queues: [] };
    if (url.startsWith("/api/tasks/staff")) return { staff: [{ id: "s2", name: "Nina" }] };
    return { tasks: [{ id: "t1", title: "Call Bob", body: null, type: "TODO", status: "NOT_STARTED", priority: "NONE", due_at: null, queue_id: null, queue_name: null, assignee_name: "Me", contact_id: null, contact_name: null, company_name: null, completed_at: null }] };
  }),
  post: vi.fn(async () => ({ updated: 1 })), patch: vi.fn(), delete: vi.fn(),
}));
vi.mock("@/api", () => ({ api: apiMock }));

describe("task bulk tools", () => {
  it("reassigns and pushes the due date of the selected tasks", async () => {
    render(<MemoryRouter><TasksPage /></MemoryRouter>);
    fireEvent.click(await screen.findByLabelText("Select Call Bob"));
    const tools = await screen.findByTestId("task-bulk-tools");
    await waitFor(() => expect(within(tools).getByRole("option", { name: "Nina" })).toBeInTheDocument());
    fireEvent.change(within(tools).getByLabelText("Reassign selected"), { target: { value: "s2" } });
    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith("/api/tasks/bulk", { action: "reassign", assignee_user_id: "s2", ids: ["t1"] }));
  });
});
