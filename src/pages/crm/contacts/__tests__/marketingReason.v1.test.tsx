// BF_PORTAL_CRM_MARKETING_REASON_v1
import { describe, expect, it } from "vitest";
import { marketingLabel } from "../ContactsPage";

describe("marketing label", () => {
  it("names the reason", () => {
    expect(marketingLabel({ marketing_opt_out: true, marketing_block: "bounced" })).toBe("Bad email (bounced)");
    expect(marketingLabel({ marketing_opt_out: true, marketing_block: "unsubscribed" })).toBe("Unsubscribed");
    expect(marketingLabel({ marketing_opt_out: true })).toBe("Unsubscribed");
    expect(marketingLabel({ marketing_contact: false })).toBe("No");
  });
});
