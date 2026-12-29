import { describe, it, expect, vi } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";

const h = vi.hoisted(() => ({ handler: null as null | ((e: string, d: unknown) => void) }));
vi.mock("@/dialer/sse", () => ({ onSse: (fn: (e: string, d: unknown) => void) => { h.handler = fn; return () => {}; } }));
import LiveCallPrompts, { promptsFromEvent } from "../LiveCallPrompts";

describe("BF_PORTAL_LIVE_CALL_PROMPTS_v1", () => {
  it("ignores malformed events", () => {
    expect(promptsFromEvent(null)).toEqual([]);
    expect(promptsFromEvent({ prompts: [{ text: "" }] })).toEqual([]);
  });
  it("shows a prompt during the call and can be dismissed", () => {
    render(<LiveCallPrompts />);
    expect(screen.queryByTestId("live-call-prompts")).toBeNull();
    act(() => { h.handler!("transcript.live", { text: "hi" }); });
    expect(screen.queryByTestId("live-call-prompts")).toBeNull();
    act(() => { h.handler!("call.prompt", { prompts: [{ text: 'They said "five years" - the application says 2 years.', topic: "Time in business", severity: "major" }] }); });
    expect(screen.getByText(/five years/)).toBeTruthy();
    expect(screen.getByText(/TIME IN BUSINESS/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Dismiss"));
    expect(screen.queryByTestId("live-call-prompts")).toBeNull();
  });
});
