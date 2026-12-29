// BF_PORTAL_HEY_MAYA_v1 (Todd 2026-12-29) - "Hey Maya" without a button.
//  - Off by default; each person turns it on (remembered on this device for their login).
//  - Only while the portal is open and in front. Never while a call is ringing or live.
//  - Switches off after 30 minutes with no use; one tap resumes.
//  - A "Maya is listening" light shows whenever the microphone is live.
import { useCallback, useEffect, useRef, useState } from "react";
import { useDialer } from "@/dialer/store";
import { portalVoip } from "@/native/portalVoip";
import { wakeEngine, type WakeEngine } from "@/native/mayaWakeWord";

export const HEY_MAYA_IDLE_MS = 30 * 60 * 1000;
const key = (userId: string | null | undefined) => `maya.heyMaya.${userId || "anon"}`;

function readEnabled(userId: string | null | undefined): boolean {
  try { return window.localStorage.getItem(key(userId)) === "on"; } catch { return false; }
}
function writeEnabled(userId: string | null | undefined, on: boolean): void {
  try { window.localStorage.setItem(key(userId), on ? "on" : "off"); } catch { /* private mode */ }
}

export function useHeyMaya(opts: { userId?: string | null; onCommand: (text: string) => void }) {
  const [enabled, setEnabledState] = useState(() => readEnabled(opts.userId));
  const [supported, setSupported] = useState<boolean | null>(null);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState(false);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(() => typeof document === "undefined" || document.visibilityState === "visible");
  const [nativeCall, setNativeCall] = useState(false);
  const dialerStatus = useDialer((s) => s.status);
  const lastUse = useRef(Date.now());
  const engineRef = useRef<WakeEngine | null>(null);
  const onCommandRef = useRef(opts.onCommand);
  onCommandRef.current = opts.onCommand;

  useEffect(() => { setEnabledState(readEnabled(opts.userId)); }, [opts.userId]);
  useEffect(() => {
    let live = true;
    void wakeEngine().then((e) => { if (live) { engineRef.current = e; setSupported(Boolean(e)); } });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    const onVis = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  useEffect(() => {
    try {
      return portalVoip.onCallStateChanged((e) => setNativeCall(e.state !== "ended"));
    } catch { return undefined; }
  }, []);
  // 30 minutes without a command: stop listening until a tap.
  useEffect(() => {
    if (!enabled || paused) return;
    const t = window.setInterval(() => { if (Date.now() - lastUse.current > HEY_MAYA_IDLE_MS) setPaused(true); }, 30_000);
    return () => window.clearInterval(t);
  }, [enabled, paused]);

  const onCall = dialerStatus !== "idle" || nativeCall;
  const shouldListen = Boolean(enabled && supported && visible && !paused && !onCall);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !shouldListen) return;
    let stopped = false;
    void engine.start({
      onWake: () => setHeard(true),
      onCommand: (text) => {
        setHeard(false);
        lastUse.current = Date.now();
        onCommandRef.current(text);
      },
      onStopped: () => { if (!stopped) setListening(false); },
    }).then((r) => { if (!stopped) setListening(r.ok); });
    return () => {
      stopped = true;
      setListening(false);
      setHeard(false);
      void engine.stop();
    };
  }, [shouldListen]);

  const setEnabled = useCallback((on: boolean) => {
    writeEnabled(opts.userId, on);
    setEnabledState(on);
    if (on) { lastUse.current = Date.now(); setPaused(false); }
  }, [opts.userId]);
  const resume = useCallback(() => { lastUse.current = Date.now(); setPaused(false); }, []);

  return { enabled, setEnabled, supported, listening, heard, paused, resume, onCall };
}

export default function HeyMayaControl(props: { userId?: string | null; onCommand: (text: string) => void }) {
  const h = useHeyMaya(props);
  const status = !h.enabled ? null
    : h.supported === false ? "Not available on this device"
    : h.paused ? "Paused after 30 minutes - tap to resume"
    : h.onCall ? "Muted during the call"
    : h.heard ? "Listening for your command…"
    : h.listening ? "Maya is listening" : "Starting…";
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "2px 4px 6px", fontSize: 11, color: "var(--ui-text-muted)" }}>
      <button
        type="button"
        onClick={() => (h.paused ? h.resume() : undefined)}
        aria-live="polite"
        style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", padding: 0, color: "inherit", fontSize: 11, cursor: h.paused ? "pointer" : "default", textAlign: "left" }}
      >
        {h.enabled && h.listening && (
          <span data-testid="hey-maya-live" aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: h.heard ? "#f59e0b" : "#22c55e", boxShadow: "0 0 0 3px rgba(34,197,94,0.2)" }} />
        )}
        <span>{status ?? "Hey Maya is off"}</span>
      </button>
      <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }} title="Say “Hey Maya” and a command while the portal is open">
        <input type="checkbox" checked={h.enabled} onChange={(e) => h.setEnabled(e.target.checked)} aria-label="Hey Maya" />
        <span>Hey Maya</span>
      </label>
    </div>
  );
}
