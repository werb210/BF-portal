// BF_PORTAL_OUTLOOK_ADDIN_v1 - the Outlook add-in files ship and its page may load Office.js and be framed by Outlook.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");
describe("Outlook add-in", () => {
  it("ships the manifest pointing at the task pane", () => {
    const xml = readFileSync(resolve(root, "public/outlook/manifest.xml"), "utf8");
    expect(xml).toContain("https://staff.boreal.financial/outlook/taskpane.html");
    expect(xml).toContain('xsi:type="MailApp"');
  });
  it("task pane loads Office.js and calls the outlook-card endpoint", () => {
    expect(readFileSync(resolve(root, "public/outlook/taskpane.html"), "utf8")).toContain("appsforoffice.microsoft.com/lib/1/hosted/office.js");
    expect(readFileSync(resolve(root, "public/outlook/taskpane.js"), "utf8")).toContain("/api/crm/outlook-card");
  });
  for (const f of ["staticwebapp.config.json", "public/staticwebapp.config.json"]) {
    it(`${f} lets the add-in page load Office.js and be framed by Outlook`, () => {
      const cfg = JSON.parse(readFileSync(resolve(root, f), "utf8"));
      const route = cfg.routes.find((r: any) => r.route === "/outlook/*");
      expect(route.headers["Content-Security-Policy"]).toContain("https://appsforoffice.microsoft.com");
      expect(route.headers["Content-Security-Policy"]).toContain("frame-ancestors");
    });
  }
});
