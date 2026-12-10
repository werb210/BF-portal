// BF_PORTAL_TASK_OPEN_v1 - clicking a task opens it (never completes it) and shows Call / Text / Email.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const get = vi.fn();
const post = vi.fn();
const openDialer = vi.fn();
vi.mock("@/api", () => ({ api: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a), patch: vi.fn() } }));
vi.mock("@/dialer/store", () => ({ openDialer: (...a: unknown[]) => openDialer(...a) }));
vi.mock("@/components/communications/O365ComposeModal", () => ({ default: () => null }));
vi.mock("@/pages/tasks/ManageQueuesModal", () => ({ default: () => null }));
vi.mock("@/components/tasks/TaskModal", () => ({ default: () => null }));
vi.mock("@/offline/outbox", () => ({ postOrQueue: vi.fn(() => Promise.resolve()) }));

import CalendarTasksPanel from "../CalendarTasksPanel";

const TASKS = [
  { id: "t1", title: "Call Jesus Medero - clicked the HVAC email", body: "They clicked.", type: "CALL", status: "NOT_STARTED", priority: "HIGH", due_at: new Date().toISOString(), reminder_at: null, queue_id: null, queue_name: null, assignee_user_id: null, assignee_name: null, contact_id: "c1", contact_name: "Jesus Medero", contact_phone: "+14035550101", contact_email: "j@ezkool.com", company_id: null, company_name: "EZ KOOL CORP", completed_at: null },
  { id: "t2", title: "Call Edward More", body: null, type: "CALL", status: "NOT_STARTED", priority: "HIGH", due_at: new Date().toISOString(), reminder_at: null, queue_id: null, queue_name: null, assignee_user_id: null, assignee_name: null, contact_id: null, contact_name: null, company_id: null, company_name: null, completed_at: null },
];

beforeEach(() => {
  get.mockReset(); post.mockReset(); openDialer.mockReset();
  get.mockImplementation((url: string) => Promise.resolve(url.startsWith("/api/tasks?") ? { tasks: TASKS } : url.includes("queues") ? { queues: [] } : { staff: [] }));
});

describe("opening a task", () => {
  it("opens the task with Call, Text and Email, and does not complete it", async () => {
    render(<MemoryRouter><CalendarTasksPanel currentUserId="u1" /></MemoryRouter>);
    fireEvent.click(await screen.findByText("Call Jesus Medero - clicked the HVAC email"));
    expect(await screen.findByTestId("task-runner")).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
    expect(openDialer).not.toHaveBeenCalled(); // opening does not dial
    fireEvent.click(screen.getByRole("button", { name: "Call" }));
    expect(openDialer).toHaveBeenCalledWith(expect.objectContaining({ phone: "+14035550101", contactId: "c1" }));
    fireEvent.click(screen.getByRole("button", { name: "Text" }));
    // BF_PORTAL_TASK_TEXT_POPUP_v1 - the real text popup opens with the contact's number (the old composer crashed)
    expect(await screen.findByDisplayValue("+14035550101")).toBeTruthy();
    expect(screen.getByPlaceholderText("Message…")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Email" })).toBeTruthy();
  });

  it("says plainly when a task has no contact", async () => {
    render(<MemoryRouter><CalendarTasksPanel currentUserId="u1" /></MemoryRouter>);
    fireEvent.click(await screen.findByText("Call Edward More"));
    await waitFor(() => expect(screen.getByText(/not linked to a contact/)).toBeTruthy());
  });
});
