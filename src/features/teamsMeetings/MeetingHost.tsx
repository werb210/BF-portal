// BF_PORTAL_FLOATING_MEETING_v1 - the one place the in-portal Teams meeting is drawn. Full screen, or shrunk to a small
// window in the corner that stays connected while staff use the rest of the portal (or share their screen to demo).
import { Suspense, useEffect, type CSSProperties } from "react";
import { lazyWithRetry } from "@/lib/lazyWithRetry"; // BF_PORTAL_LAZY_RETRY_v784 - every lazy chunk retries a stale deploy
import { createPortal } from "react-dom";
import { useMeeting } from "./meetingStore";

const TeamsMeetingCall = lazyWithRetry(() => import("./TeamsMeetingCall"));

const btn: CSSProperties = { background: "transparent", color: "#fff", border: "1px solid #666", borderRadius: 8, padding: "6px 12px", cursor: "pointer", fontSize: 13 };
const openTeams: CSSProperties = { display: "inline-flex", background: "#5b5fc7", color: "#fff", padding: "8px 14px", borderRadius: 8, fontWeight: 600, textDecoration: "none" };

export default function MeetingHost(): JSX.Element | null {
  const stage = useMeeting((s) => s.stage);
  const minimized = useMeeting((s) => s.minimized);
  const setMinimized = useMeeting((s) => s.setMinimized);
  const close = useMeeting((s) => s.close);
  const open = stage.kind !== "closed";

  useEffect(() => {
    if (!open || minimized) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open, minimized]);

  if (!open) return null;
  const title = stage.title;
  const panel: CSSProperties = minimized
    ? { position: "fixed", right: 16, bottom: 96, width: 360, height: 260, zIndex: 10000, background: "#11100f", display: "flex", flexDirection: "column",
        borderRadius: 12, overflow: "hidden", boxShadow: "0 10px 30px rgba(0,0,0,0.45)" }
    : { position: "fixed", inset: 0, zIndex: 10000, background: "#11100f", display: "flex", flexDirection: "column",
        paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" };

  return createPortal(
    <div role="dialog" aria-modal={!minimized} aria-label={title ? "Teams meeting: " + title : "Teams meeting"} style={panel}
      data-testid="teams-meeting-overlay" data-minimized={minimized ? "true" : "false"}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: minimized ? "6px 10px" : "10px 16px", color: "#fff" }}>
        <strong style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: minimized ? 13 : 15 }}>{title || "Teams meeting"}</strong>
        <button type="button" style={btn} onClick={() => setMinimized(!minimized)} data-testid="teams-meeting-minimize">
          {minimized ? "Expand" : "Shrink to corner"}
        </button>
        <button type="button" style={btn} onClick={close}>Close</button>
      </div>
      <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
        {stage.kind === "loading" ? <p style={{ color: "#fff", padding: 24 }}>Getting the meeting ready...</p> : null}
        {stage.kind === "error" ? (
          <div style={{ color: "#fff", padding: 24, maxWidth: 520 }} data-testid="teams-meeting-error">
            <p style={{ marginTop: 0 }}>{stage.message}</p>
            <a href={stage.joinUrl} target="_blank" rel="noopener noreferrer" style={openTeams}>Open in Teams</a>
          </div>
        ) : null}
        {stage.kind === "call" ? (
          <Suspense fallback={<p style={{ color: "#fff", padding: 24 }}>Loading video...</p>}>
            <TeamsMeetingCall ticket={stage.ticket} onEnded={close} />
          </Suspense>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
