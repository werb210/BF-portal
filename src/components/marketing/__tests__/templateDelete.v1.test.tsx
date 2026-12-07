// BF_PORTAL_TEMPLATE_DELETE_v1
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => {
  const apiFn = vi.fn() as any;
  apiFn.get = vi.fn();
  apiFn.post = vi.fn();
  apiFn.put = vi.fn();
  apiFn.patch = vi.fn();
  apiFn.delete = vi.fn();
  return { apiFn };
});
vi.mock("@/api", () => ({ api: h.apiFn, default: h.apiFn, apiGetEnvelope: vi.fn(), rawApiFetch: vi.fn() }));

import BrandedEmailComposer from "../BrandedEmailComposer";

const BASE = "/api/marketing";
const templates = [
  { id: "t1", name: "Wk5 test template", subject: "Subject one", body: "Hello", html: null, landingUrl: null, fields: { headline: "One" } },
  { id: "t2", name: "Other template", subject: "Subject two", body: "Hi", html: null, landingUrl: null, fields: { headline: "Two" } },
];

beforeAll(() => {
  (globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});

beforeEach(() => {
  h.apiFn.get.mockReset();
  h.apiFn.post.mockReset();
  h.apiFn.delete.mockReset();
  h.apiFn.get.mockImplementation(async (url: string) => {
    if (url === `${BASE}/email/segments`) return { configured: true, all: 3, segments: [] };
    if (url === `${BASE}/templates?channel=email`) return { items: templates };
    return {};
  });
  h.apiFn.post.mockImplementation(async () => ({ html: "<p>preview</p>" }));
  h.apiFn.delete.mockResolvedValue({ deleted: true });
});

async function pick(id: string) {
  render(<BrandedEmailComposer apiBase={BASE} />);
  const picker = await screen.findByLabelText(/Load template/);
  fireEvent.change(picker, { target: { value: id } });
  return picker as HTMLSelectElement;
}

describe("deleting a saved email template", () => {
  it("hides the Delete button until a template is loaded", async () => {
    render(<BrandedEmailComposer apiBase={BASE} />);
    await screen.findByLabelText(/Load template/);
    expect(screen.queryByRole("button", { name: "Delete template" })).not.toBeInTheDocument();
  });

  it("asks first, and cancel deletes nothing", async () => {
    await pick("t1");
    fireEvent.click(screen.getByRole("button", { name: "Delete template" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Wk5 test template");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(h.apiFn.delete).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Delete template" })).toBeInTheDocument();
  });

  it("confirm deletes that one template and drops it from the picker", async () => {
    const picker = await pick("t1");
    fireEvent.click(screen.getByRole("button", { name: "Delete template" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    await waitFor(() => expect(h.apiFn.delete).toHaveBeenCalledTimes(1));
    expect(h.apiFn.delete).toHaveBeenCalledWith(`${BASE}/templates/t1`);
    expect(await screen.findByText("Template deleted.")).toBeInTheDocument();
    expect(picker.value).toBe("");
    expect(Array.from(picker.options).map((o) => o.value)).toEqual(["", "t2"]);
  });

  it("keeps the template and says so when the delete fails", async () => {
    h.apiFn.delete.mockRejectedValue(new Error("nope"));
    const picker = await pick("t1");
    fireEvent.click(screen.getByRole("button", { name: "Delete template" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(await screen.findByText("Delete failed.")).toBeInTheDocument();
    expect(Array.from(picker.options).map((o) => o.value)).toEqual(["", "t1", "t2"]);
  });
});
