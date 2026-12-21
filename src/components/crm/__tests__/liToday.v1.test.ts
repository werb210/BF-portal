// BF_PORTAL_LI_TODAY_v1
import { describe, expect, it } from "vitest";
import { todayText } from "../LinkedInSequences";

describe("todayText", () => {
  it("says what the autopilot did today", () => {
    expect(todayText({ done_today: 38, daily_limit: 40, invites_today: 0, invites_daily_limit: 20, kinds: { visit: 38 }, lined_up_for_invite: 38 }))
      .toBe("Today: 38 of 40 steps done (38 profile visits) · 0 of 20 invitations · 38 people visited and waiting for their invitation");
  });
});
