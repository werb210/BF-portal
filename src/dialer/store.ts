// BF_PORTAL_BLOCK_v600_DIALER_PROVIDER_v1
import { create } from "zustand";
import type { Call, Device } from "@twilio/voice-sdk";
import type { DialerState, DialerCtx, Conference, Participant, TranscriptSegment, NativeCall } from "./types";
import { ringPush } from "./debugRing";

type Actions = {
  setDevice(d: Device | null): void;
  setStatus(s: DialerState["status"], error?: string | null): void;
  setCall(c: Call | null): void;
  setConference(c: Conference | null, participants?: Participant[]): void;
  patchParticipants(participants: Participant[]): void;
  setIncoming(v: DialerState["incoming"]): void;
  open(ctx?: DialerCtx): void;
  close(): void;
  minimize(v: boolean): void;
  setCtx(ctx: DialerCtx): void;
  appendTranscript(seg: TranscriptSegment): void;
  clearTranscript(): void;
  setMicPermission(p: DialerState["micPermission"]): void;
  setInputDevice(id: string | null): void;
  setOutputDevice(id: string | null): void;
  setNativeVoice(on: boolean): void; // BF_PORTAL_v817_IPAD_VOIP
  setNativeCall(call: NativeCall | null): void; // BF_PORTAL_v817_IPAD_VOIP
  setFromSilo(s: string | null): void; // BF_PORTAL_LINE_LABELS_v1
  reset(): void;
};

const initial: DialerState = {
  status: "idle",
  error: null,
  device: null,
  call: null,
  conference: null,
  participants: [],
  transcript: [],
  incoming: null,
  fromSilo: null,
  isOpen: false,
  isMinimized: false,
  ctx: {},
  inputDeviceId: null,
  outputDeviceId: null,
  micPermission: "unknown",
  callStartedAt: null,
  nativeVoice: false, // BF_PORTAL_v817_IPAD_VOIP
  nativeCall: null,
};

export const useDialer = create<DialerState & Actions>((set, get) => ({
  ...initial,
  setDevice: (device) => {
    ringPush("store.device", !!device);
    set({ device });
  },
  setStatus: (status, error = null) => {
    ringPush("store.status", { status, error });
    if (status === "connected") {
      set((s) => ({ status, error, callStartedAt: s.callStartedAt ?? new Date().toISOString() }));
    } else if (status === "ready" || status === "idle" || status === "error") {
      set({ status, error, callStartedAt: null });
    } else {
      set({ status, error });
    }
  },
  setCall: (call) => {
    ringPush("store.call", !!call);
    set({ call });
  },
  setConference: (conference, participants) => set({ conference, participants: participants ?? get().participants }),
  patchParticipants: (participants) => set({ participants }),
  setIncoming: (incoming) => {
    ringPush("store.incoming", incoming);
    set({ incoming });
  },
  open: (ctx) => set({ isOpen: true, isMinimized: false, ctx: ctx ?? get().ctx }),
  close: () => set({ isOpen: false, isMinimized: false }),
  minimize: (v) => set({ isMinimized: v }),
  setCtx: (ctx) => set({ ctx }),
  setFromSilo: (fromSilo) => set({ fromSilo }),
  appendTranscript: (seg) => {
    const t = get().transcript;
    const last = t[t.length - 1];
    if (last && !last.final && last.pid === seg.pid) {
      const copy = t.slice(0, -1);
      copy.push(seg);
      set({ transcript: copy });
      return;
    }
    set({ transcript: [...t, seg].slice(-500) });
  },
  clearTranscript: () => set({ transcript: [] }),
  setMicPermission: (micPermission) => set({ micPermission }),
  setInputDevice: (inputDeviceId) => set({ inputDeviceId }),
  setOutputDevice: (outputDeviceId) => set({ outputDeviceId }),
  setNativeVoice: (nativeVoice) => {
    ringPush("store.nativeVoice", nativeVoice);
    set({ nativeVoice });
  },
  setNativeCall: (nativeCall) => {
    ringPush("store.nativeCall", nativeCall);
    set({ nativeCall });
  },
  reset: () => set({ ...initial }),
}));

export function openDialer(ctx?: DialerCtx) {
  useDialer.getState().open(ctx);
}
