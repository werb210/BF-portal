// BF_PORTAL_AUTOMATIONS_BI_v1
import { describe, expect, it } from "vitest";
import { searchActions } from "../actions";

describe("action panel per silo", () => {
  it("offers only what the silo's catalog lists, plus delays and branches", () => {
    const bi = searchActions("", ["create_task", "notify_staff", "bi_send_email", "bi_set_stage"]).map((a) => a.key);
    expect(bi).toEqual(expect.arrayContaining(["delay_duration", "branch", "create_task", "notify_staff_push", "bi_send_email", "bi_set_stage"]));
    expect(bi).not.toContain("send_email");
    expect(bi).not.toContain("set_application_stage");
  });
  it("with no catalog everything shows, and the search finds the PGI steps", () => {
    expect(searchActions("").map((a) => a.key)).toContain("send_simple_email");
    expect(searchActions("pgi").map((a) => a.key)).toEqual(expect.arrayContaining(["bi_send_email", "bi_stop_sequences"]));
  });
});
