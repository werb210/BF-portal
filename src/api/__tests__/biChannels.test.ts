import { expect, it } from "vitest";
import { guardBiChannels } from "@/api";

it.each([
  "/api/maya/message",
  "/api/maya/pending-actions/id/approve",
  "/api/ai/ai/start",
  "/api/social/drafts",
  "/api/v1/maya-chat",
  "/api/v1/bi/maya-chat",
  "/api/v1/maya-voice",
  "/api/v1/bi/maya/email",
  "/api/settings/maya-tts",
])("blocks %s for BI only", (path) => {
  expect(() => guardBiChannels(path, "BI")).toThrow();
  for (const silo of ["BF", "SLF"]) expect(() => guardBiChannels(path, silo)).not.toThrow();
});
it.each([
  "/api/v1/bi/flows",
  "/api/booking",
  "/api/v1/bi/field-reps",
  "/api/v1/bi/pgi-register",
  "/api/v1/bi/linkedin-connect/enrollments/id/replied",
])("retains human and deterministic routes %s", (path) => {
  expect(() => guardBiChannels(path, "BI")).not.toThrow();
});

it("blocks direct BI kit activation and preserves tracking", () => {
  const path = "/api/website-kit/settings";
  expect(() => guardBiChannels(path, "BI", JSON.stringify({ chat_enabled: true }))).toThrow();
  expect(() => guardBiChannels(path, "BI", { chat_enabled: false, tracking_enabled: true })).not.toThrow();
});
