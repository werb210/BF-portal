// BF_PORTAL_IMPORT_REFERRAL_PARTNER_v1 - a contact list tagged, credited to a referral partner, and sent in pieces.
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AuthContext } from "@/auth/AuthContext";

const post = vi.fn(async (_url: string, body: any) => ({ created: body.rows.length, updated: 0, skipped: 0, total: body.rows.length, referred: body.referrerId ? body.rows.length : 0 }));
const get = vi.fn(async () => ({ referrers: [{ id: "p1", company_name: "Site Level Financial" }] }));
vi.mock("@/api", () => ({ api: { post: (...a: unknown[]) => (post as any)(...a), get: (...a: unknown[]) => (get as any)(...a) } }));

import ImportContactsModal from "../ImportContactsModal";

if (!(File.prototype as any).text) {
  (File.prototype as any).text = function (this: Blob) {
    return new Promise<string>((resolve) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.readAsText(this); });
  };
}

describe("contact import credited to a referral partner", () => {
  it("maps trade/city/state, tags every row, credits the partner, and sends 2,500 rows in three pieces", async () => {
    const { container } = render(
      <AuthContext.Provider value={{ user: { role: "Admin" } } as any}><ImportContactsModal onClose={() => undefined} onDone={() => undefined} /></AuthContext.Provider>,
    );
    const lines = Array.from({ length: 2500 }, (_, i) => `Co ${i},PERSON ${i},(941) 303-9178,p${i}@co.test,MIAMI,FL,ELECTRICAL`);
    const csv = "Company name,Contact Name,phone,email,city,state,Tags\n" + lines.join("\n") + "\n";
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [new File([csv], "leads.csv", { type: "text/csv" })] } });
    const city = (await screen.findByText("City")).parentElement!.querySelector("select") as HTMLSelectElement;
    expect(city.value).toBe("4");
    expect((screen.getByText("State / province").parentElement!.querySelector("select") as HTMLSelectElement).value).toBe("5");
    expect((screen.getByText("Tags (separate several with ;)").parentElement!.querySelector("select") as HTMLSelectElement).value).toBe("6");
    expect((screen.getByText("Full name (used if no first/last)").parentElement!.querySelector("select") as HTMLSelectElement).value).toBe("1");
    fireEvent.change(screen.getByLabelText("Tag every contact"), { target: { value: "Construction – SLF" } });
    await waitFor(() => expect(screen.getByRole("option", { name: "Site Level Financial" })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("Referred by"), { target: { value: "p1" } });
    fireEvent.click(screen.getByRole("button", { name: /^Import 2500/ }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(3));
    const bodies = post.mock.calls.map((c) => c[1] as any);
    expect(bodies.map((b) => b.rows.length)).toEqual([1000, 1000, 500]);
    expect(bodies[0]).toMatchObject({ referrerId: "p1", fileTags: ["Construction – SLF"] });
    expect(bodies[0].rows[0]).toMatchObject({ company_name: "Co 0", name: "PERSON 0", address_city: "MIAMI", address_state: "FL", tags: "ELECTRICAL" });
    expect(await screen.findByTestId("import-referred")).toHaveTextContent("2,500 credited");
  });
});
