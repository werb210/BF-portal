// BF_PORTAL_FLOATING_MEETING_v1 (Todd 2026-11-30) - the in-portal Teams meeting lives at the app level, not inside the
// contact page that started it, so moving around the portal (to demo, take notes, open a deal) no longer hangs up.
import { create } from "zustand";
import type { MeetingTicket } from "./teamsMeetingApi";

export type MeetingStage =
  | { kind: "closed" }
  | { kind: "loading"; title: string | null }
  | { kind: "call"; ticket: MeetingTicket; title: string | null }
  | { kind: "error"; message: string; joinUrl: string; title: string | null };

type MeetingState = {
  stage: MeetingStage;
  minimized: boolean;
  setStage: (s: MeetingStage) => void;
  setMinimized: (m: boolean) => void;
  close: () => void;
};

export const useMeeting = create<MeetingState>((set) => ({
  stage: { kind: "closed" },
  minimized: false,
  setStage: (stage) => set({ stage, minimized: false }),
  setMinimized: (minimized) => set({ minimized }),
  close: () => set({ stage: { kind: "closed" }, minimized: false }),
}));
