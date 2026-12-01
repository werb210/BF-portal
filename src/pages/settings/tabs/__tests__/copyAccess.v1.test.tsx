// BF_PORTAL_COPY_ACCESS_v1 - copy one person's access onto another from the Edit user dialog.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import UserManagement from "../UserManagement";

const fetchUsers = vi.fn().mockResolvedValue(undefined);
const users = [
  { id: "u1", first_name: "Andrew", last_name: "P", email: "a@x.com", role: "Staff", silos: ["BF"] },
  { id: "u2", first_name: "Nina", last_name: "Q", email: "n@x.com", role: "Marketing", silos: ["BF", "BI"] },
];
vi.mock("@/state/settings.store", () => ({
  useSettingsStore: () => ({ users, updateUserRole: vi.fn(), setUserDisabled: vi.fn(), statusMessage: "", fetchUsers, isLoadingUsers: false }),
}));
const apiMock = vi.hoisted(() => Object.assign(vi.fn(), { get: vi.fn(async () => ({})), post: vi.fn(async () => ({ ok: true })), patch: vi.fn(), delete: vi.fn() }));
vi.mock("@/api", () => ({ api: apiMock }));
vi.mock("@/lib/confirmAction", () => ({ confirmAction: vi.fn(async () => true) }));

describe("Copy access", () => {
  it("posts the person to copy from", async () => {
    render(<UserManagement />);
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]!);
    const box = await screen.findByTestId("copy-access");
    fireEvent.change(within(box).getByLabelText("Copy access from another person"), { target: { value: "u2" } });
    fireEvent.click(within(box).getByRole("button", { name: "Copy access" }));
    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith("/api/users/u1/copy-access", { from_user_id: "u2" }));
  });
});
