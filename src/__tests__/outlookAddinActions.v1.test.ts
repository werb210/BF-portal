// @vitest-environment jsdom
// BF_PORTAL_OUTLOOK_ADDIN_ACTIONS_v1 - the Outlook sidebar: Reply, Log this email and the PGI outreach status.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

const script = readFileSync(join(process.cwd(), "public", "outlook", "taskpane.js"), "utf8");
const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(item: any) {
  document.body.innerHTML = '<div id="app"></div>';
  localStorage.setItem("boreal.outlook.auth", JSON.stringify({ token: "t.t.t" }));
  const calls: any[] = [];
  (globalThis as any).fetch = vi.fn(async (url: string, init: any) => {
    calls.push([url, init]);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (url.includes("/api/crm/outlook-card")) return json({ contacts: [{ id: "c1", silo: "BI", name: "Sam Lee", path: "/silo/bi/crm/contacts/c1" }] });
    if (url.includes("/api/v1/bi/engagement/contacts/c1") && !url.endsWith("/action")) return json({ contact: { stage: "replied", flow_name: "Lenders - United States", follow_up_due_at: "2026-01-01T00:00:00Z", follow_up_reason: "replied" } });
    return json({ ok: true });
  });
  const reply = vi.fn();
  (globalThis as any).Office = {
    onReady: (fn: () => void) => fn(), EventType: { ItemChanged: "x" }, CoercionType: { Text: "text" },
    context: { mailbox: { addHandlerAsync: vi.fn(), item: { ...item, displayReplyForm: reply, body: { getAsync: (_t: string, cb: any) => cb({ status: "succeeded", value: "Yes, send the summary." }) } } } },
  };
  new Function(script)();
  return { calls, reply };
}

describe("Outlook sidebar actions", () => {
  it("shows the PGI outreach status, replies in Outlook, logs the email and marks it followed up", async () => {
    const { calls, reply } = setup({ from: { emailAddress: "sam@bank.test", displayName: "Sam Lee" }, subject: "Re: PGI" });
    for (let i = 0; i < 6; i++) await flush();
    expect(document.body.textContent).toContain("Replied");
    expect(document.body.textContent).toContain("Follow-up overdue");
    (document.querySelector('[data-reply="0"]') as HTMLButtonElement).click();
    expect(reply).toHaveBeenCalled();
    (document.querySelector('[data-log="0"]') as HTMLButtonElement).click();
    for (let i = 0; i < 6; i++) await flush();
    const log = calls.find(([u]) => String(u).endsWith("/api/v1/bi/crm/outreach/contacts/c1/activity"));
    expect(JSON.parse(log[1].body)).toMatchObject({ event_type: "email", body: "Yes, send the summary.", meta: { direction: "inbound", subject: "Re: PGI" } });
    (document.querySelector("[data-fu]") as HTMLButtonElement).click();
    for (let i = 0; i < 6; i++) await flush();
    const fu = calls.find(([u]) => String(u).endsWith("/api/v1/bi/engagement/contacts/c1/action"));
    expect(JSON.parse(fu[1].body)).toEqual({ action: "followed_up" });
  });

  it("on an email we sent, looks up who it went to and logs it as sent", async () => {
    const { calls } = setup({ from: { emailAddress: "andrew.p@boreal.financial" }, to: [{ emailAddress: "sam@bank.test", displayName: "Sam Lee" }], subject: "PGI summary" });
    for (let i = 0; i < 6; i++) await flush();
    expect(calls.some(([u]) => String(u).includes("outlook-card?email=sam%40bank.test"))).toBe(true);
    (document.querySelector('[data-log="0"]') as HTMLButtonElement).click();
    for (let i = 0; i < 6; i++) await flush();
    const log = calls.find(([u]) => String(u).endsWith("/activity"));
    expect(JSON.parse(log[1].body).meta.direction).toBe("outbound");
  });
});
