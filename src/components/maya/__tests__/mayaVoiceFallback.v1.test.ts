// MAYA_VOICE_FALLBACK_v1 - the browser's voice speaks when the server can't.
import { describe, expect, it, vi } from "vitest";
import { speakInBrowser } from "../MayaCommandBar";

describe("speakInBrowser", () => {
  it("speaks through the browser's speech synthesis", () => {
    const speak = vi.fn(); const cancel = vi.fn();
    (window as any).speechSynthesis = { speak, cancel };
    (globalThis as any).SpeechSynthesisUtterance = class { constructor(public text: string) {} };
    speakInBrowser("Hello Todd");
    expect(cancel).toHaveBeenCalled();
    expect((speak.mock.calls[0] as any[])[0].text).toBe("Hello Todd");
  });
  it("does nothing without a browser voice", () => {
    delete (window as any).speechSynthesis;
    expect(() => speakInBrowser("Hi")).not.toThrow();
  });
});
