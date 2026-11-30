// BF_PORTAL_LINE_LABELS_v1 - incoming calls name the line that was called; "Calling from" overrides the top bar.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { useDialer } from "../store";

const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("line labels", () => {
  it("keeps the chosen calling-from line in the store", () => {
    useDialer.getState().setFromSilo("BI");
    expect(useDialer.getState().fromSilo).toBe("BI");
    useDialer.getState().setFromSilo(null);
    expect(useDialer.getState().fromSilo).toBeNull();
  });
  it("reads the line parameter on incoming calls and shows it", () => {
    expect(src("../DialerProvider.tsx")).toMatch(/params\.get\?\.\("line"\)/);
    expect(src("../components/IncomingCallToast.tsx")).toMatch(/incoming\.line \|\| "Boreal Financial"/);
    expect(src("../components/DialerPanel.tsx")).toMatch(/<CallingFrom \/>/);
  });
  it("the picked line wins over the top bar", () => {
    expect(src("../actions.ts")).toMatch(/silo:useDialer\.getState\(\)\.fromSilo\?\?opts\?\.silo\?\?ksCrmSilo\(\)\?\?getActiveBusinessUnit\(\)/);
  });
});
