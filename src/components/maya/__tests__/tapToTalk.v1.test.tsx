// BF_PORTAL_MAYA_TAP_TO_TALK_v1
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const send = vi.fn(async () => ({ reply: "Done." }));
vi.mock("@/api/maya", async (orig) => ({ ...(await orig<any>()), sendMayaMessage: (...a: unknown[]) => (send as any)(...a) }));
import MayaCommandBar from "../MayaCommandBar";

class FakeRecognition {
  static last: FakeRecognition | null = null;
  continuous = false; interimResults = false; lang = "";
  onresult: ((e: any) => void) | null = null; onerror: (() => void) | null = null; onend: (() => void) | null = null;
  start = vi.fn(() => { FakeRecognition.last = this; });
  stop = vi.fn();
}
afterEach(() => { delete (window as any).webkitSpeechRecognition; send.mockClear(); });

describe("Go listens when nothing is typed", () => {
  it("tap Go, speak, and Maya gets what you said", async () => {
    (window as any).webkitSpeechRecognition = FakeRecognition;
    render(<MemoryRouter><MayaCommandBar /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Go (speak)" }));
    expect(screen.getByRole("button", { name: "Listening… tap to stop" })).toBeTruthy();
    FakeRecognition.last!.onresult!({ results: [[{ transcript: "open the newest application" }]] });
    await waitFor(() => expect(send).toHaveBeenCalledWith("open the newest application", expect.anything()));
  });
  it("opening Maya starts listening straight away", () => {
    (window as any).webkitSpeechRecognition = FakeRecognition;
    render(<MemoryRouter><MayaCommandBar autoListen /></MemoryRouter>);
    expect(FakeRecognition.last?.start).toHaveBeenCalled();
  });
  it("typed text still goes with Go", async () => {
    render(<MemoryRouter><MayaCommandBar /></MemoryRouter>);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "call this client" } });
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    await waitFor(() => expect(send).toHaveBeenCalledWith("call this client", expect.anything()));
  });
});
