// BF_PORTAL_OFFER_LENDER_SEARCH_v1
import { describe, expect, it } from "vitest";
import { lenderOptionLabel } from "../IssueTermSheet";
describe("lender picker labels", () => {
  it("does not repeat the lender's name", () => {
    expect(lenderOptionLabel("Equipment Leasing Finance Company (ELFC)", "Equipment Leasing Finance Company (ELFC) - EQUIPMENT")).toBe("Equipment Leasing Finance Company (ELFC) - Equipment");
    expect(lenderOptionLabel("Accord Financial Corp. - Use", "Equipment Financing")).toBe("Accord Financial Corp. - Equipment Financing");
    expect(lenderOptionLabel("Kingsmen Capital", "Equipment Financing")).toBe("Kingsmen Capital - Equipment Financing");
    expect(lenderOptionLabel("LeaseLine", null)).toBe("LeaseLine");
  });
});
