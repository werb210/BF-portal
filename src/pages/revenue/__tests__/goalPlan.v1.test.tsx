// BF_PORTAL_GOAL_PLAN_v1
import { describe, expect, it } from "vitest";
import { quarterNeedingGoals } from "../GoalPlan";

const plan = (fund: number | null) => ({ year: 2027, canEdit: true, people: [{ userId: "u", name: "Todd", months: Array.from({ length: 12 }, (_, i) => ({ month: `2027-${String(i + 1).padStart(2, "0")}`, fundingTarget: i < 3 ? fund : 1, commissionTarget: null, funded: 0, commission: 0 })) }] });

describe("goal plan", () => {
  it("flags next quarter when a month has no funding goal", () => {
    expect(quarterNeedingGoals(plan(null), new Date("2026-12-20T00:00:00Z"))).toBe("Q1 2027");
    expect(quarterNeedingGoals(plan(5), new Date("2026-12-20T00:00:00Z"))).toBeNull();
  });
});
