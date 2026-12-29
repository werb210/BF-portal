// BF_PORTAL_HEY_MAYA_v1 - off by default, only with an on-device engine, never on a call, 30-minute idle pause.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

const h = vi.hoisted(() => ({ cb: null as null | { onWake: () => void; onCommand: (t: string) => void }, start: vi.fn(), stop: vi.fn(), engine: true as boolean, status: "idle" }));
vi.mock("@/native/mayaWakeWord", async () => {
  const actual = await vi.importActual<typeof import("@/native/mayaWakeWord")>("@/native/mayaWakeWord");
  return {
    ...actual,
    wakeEngine: async () => (h.engine ? { kind: "web", start: async (cb: any) => { h.cb = cb; h.start(); return { ok: true }; }, stop: async () => { h.stop(); } } : null),
  };
});
vi.mock("@/dialer/store", () => ({ useDialer: (sel: (s: { status: string }) => unknown) => sel({ status: h.status }) }));
vi.mock("@/native/portalVoip", () => ({ portalVoip: { onCallStateChanged: () => () => {} } }));

import HeyMayaControl from "../HeyMaya";
import { commandAfterWake } from "@/native/mayaWakeWord";

beforeEach(() => { h.start.mockReset(); h.stop.mockReset(); h.engine = true; h.status = "idle"; h.cb = null; window.localStorage.clear(); });
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe("BF_PORTAL_HEY_MAYA_v1", () => {
  it("takes the words after the wake phrase", () => {
    expect(commandAfterWake("ok hey Maya, open the Rivera file")).toBe("open the Rivera file");
    expect(commandAfterWake("maya open it")).toBeNull();
  });

  it("is off by default and never starts listening on its own", async () => {
    render(<HeyMayaControl userId="u1" onCommand={() => {}} />);
    await flush();
    expect(screen.getByText("Hey Maya is off")).toBeTruthy();
    expect(h.start).not.toHaveBeenCalled();
  });

  it("listens once turned on, shows the light, and hands over the command", async () => {
    const onCommand = vi.fn();
    render(<HeyMayaControl userId="u1" onCommand={onCommand} />);
    await flush();
    fireEvent.click(screen.getByLabelText("Hey Maya"));
    await flush();
    expect(h.start).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("hey-maya-live")).toBeTruthy();
    expect(window.localStorage.getItem("maya.heyMaya.u1")).toBe("on");
    act(() => { h.cb!.onCommand("open the Rivera file"); });
    expect(onCommand).toHaveBeenCalledWith("open the Rivera file");
  });

  it("does not listen during a call", async () => {
    h.status = "connected";
    window.localStorage.setItem("maya.heyMaya.u1", "on");
    render(<HeyMayaControl userId="u1" onCommand={() => {}} />);
    await flush();
    expect(h.start).not.toHaveBeenCalled();
    expect(screen.getByText("Muted during the call")).toBeTruthy();
  });

  it("says so where it can't run on the device", async () => {
    h.engine = false;
    window.localStorage.setItem("maya.heyMaya.u1", "on");
    render(<HeyMayaControl userId="u1" onCommand={() => {}} />);
    await flush();
    expect(screen.getByText("Not available on this device")).toBeTruthy();
    expect(h.start).not.toHaveBeenCalled();
  });
});
