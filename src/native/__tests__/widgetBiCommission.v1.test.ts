// BF_PORTAL_WIDGET_BI_MARKETING_v1 - the Risk Management commission tile.
import { describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios" }, registerPlugin: () => ({}) }));
vi.mock("@/api", () => ({ api: (...a: unknown[]) => h.api(...a) }));
import { liveBiCommission } from "../widgetSnapshot";

describe("Risk Management commission on the widget", () => {
  it("CAD plus USD at the day's rate", async () => {
    h.api.mockImplementation((path: string) => Promise.resolve(path.includes("commissions/summary")
      ? { totals: { CAD: { commission: 1000 }, USD: { commission: 500 } } } : { fx: { usdToCad: 1.4 } }));
    expect(await liveBiCommission()).toBe(1700);
  });
  it("no USD rate: cannot say, so the old figure stays", async () => {
    h.api.mockImplementation((path: string) => Promise.resolve(path.includes("commissions/summary")
      ? { totals: { USD: { commission: 500 } } } : {}));
    expect(await liveBiCommission()).toBeNull();
  });
  it("server unavailable: null", async () => {
    h.api.mockRejectedValue(new Error("offline"));
    expect(await liveBiCommission()).toBeNull();
  });
});
