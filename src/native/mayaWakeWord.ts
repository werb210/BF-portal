// BF_PORTAL_HEY_MAYA_v1 (Todd 2026-12-29) - the "Hey Maya" listener. Two engines, both on the device:
//  - the iPad / Mac app: the MayaWakeWord native plugin (Apple speech recognition with requiresOnDeviceRecognition);
//  - a browser: the Web Speech API only where it can run on the device (processLocally, Chrome). A browser that
//    would send the audio to a server is treated as unsupported, so nothing is heard off the device until
//    "Hey Maya" - and then only the command that follows is sent, to Maya.
import { Capacitor, registerPlugin } from "@capacitor/core";

type Handle = { remove: () => Promise<void> };
interface MayaWakeWordNative {
  status(): Promise<{ available: boolean; running: boolean }>;
  start(): Promise<{ ok: boolean; error?: string }>;
  stop(): Promise<{ ok: boolean }>;
  addListener(event: "wake", cb: () => void): Promise<Handle>;
  addListener(event: "command", cb: (d: { text: string }) => void): Promise<Handle>;
  addListener(event: "state", cb: (d: { running: boolean; reason?: string }) => void): Promise<Handle>;
}
const MayaWakeWord = registerPlugin<MayaWakeWordNative>("MayaWakeWord");

export type WakeCallbacks = { onWake: () => void; onCommand: (text: string) => void; onStopped: (reason: string) => void };
export type WakeEngine = { kind: "native" | "web"; start(cb: WakeCallbacks): Promise<{ ok: boolean; error?: string }>; stop(): Promise<void> };

const WAKE = /\bhey,?\s+(maya|myah|maia|mya)\b[\s,.!?]*/gi;

/** The words after the last "hey Maya", or null when it wasn't said. */
export function commandAfterWake(text: string): string | null {
  let last: RegExpExecArray | null = null;
  let m: RegExpExecArray | null;
  WAKE.lastIndex = 0;
  while ((m = WAKE.exec(text))) last = m;
  if (!last) return null;
  return text.slice(last.index + last[0].length).trim();
}

function nativeEngine(): WakeEngine {
  let handles: Handle[] = [];
  return {
    kind: "native",
    async start(cb) {
      for (const h of handles) void h.remove();
      handles = [
        await MayaWakeWord.addListener("wake", () => cb.onWake()),
        await MayaWakeWord.addListener("command", (d) => cb.onCommand(String(d?.text ?? ""))),
        await MayaWakeWord.addListener("state", (d) => { if (!d?.running) cb.onStopped(String(d?.reason ?? "stopped")); }),
      ];
      return MayaWakeWord.start();
    },
    async stop() {
      try { await MayaWakeWord.stop(); } catch { /* not running */ }
      for (const h of handles) void h.remove();
      handles = [];
    },
  };
}

type Rec = {
  continuous: boolean; interimResults: boolean; lang: string; processLocally?: boolean;
  start(): void; stop(): void; abort?: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error?: string }) => void) | null;
};
type RecCtor = (new () => Rec) & { available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string> };
function recCtor(): RecCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function webEngine(Ctor: RecCtor): WakeEngine {
  let rec: Rec | null = null;
  let on = false;
  return {
    kind: "web",
    async start(cb) {
      on = true;
      let awake = false;
      const run = () => {
        if (!on) return;
        const r = new Ctor();
        r.continuous = true; r.interimResults = true; r.lang = "en-US"; r.processLocally = true;
        r.onresult = (e) => {
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const res = e.results[i];
            if (!res) continue;
            const cmd = commandAfterWake(res[0]?.transcript ?? "");
            if (cmd === null) continue;
            if (!awake) { awake = true; cb.onWake(); }
            if (res.isFinal) { awake = false; cb.onCommand(cmd); }
          }
        };
        r.onerror = (e) => { if (e?.error === "not-allowed" || e?.error === "language-not-supported") { on = false; cb.onStopped(e.error); } };
        r.onend = () => { if (on) setTimeout(run, 250); };
        rec = r;
        try { r.start(); } catch { on = false; cb.onStopped("start_failed"); }
      };
      run();
      return on ? { ok: true } : { ok: false, error: "start_failed" };
    },
    async stop() {
      on = false;
      try { rec?.abort ? rec.abort() : rec?.stop(); } catch { /* already stopped */ }
      rec = null;
    },
  };
}

/** An on-device engine for this device, or null when "Hey Maya" can't run here without sending audio away. */
export async function wakeEngine(): Promise<WakeEngine | null> {
  try {
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("MayaWakeWord")) {
      const s = await MayaWakeWord.status();
      return s.available ? nativeEngine() : null;
    }
  } catch { return null; }
  const Ctor = recCtor();
  if (!Ctor || typeof Ctor.available !== "function") return null;
  try {
    const a = await Ctor.available({ langs: ["en-US"], processLocally: true });
    return a === "available" ? webEngine(Ctor) : null;
  } catch {
    return null;
  }
}
