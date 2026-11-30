// BF_PORTAL_v888_TEAMS_IN_APP - "Join in portal" for a Boreal Teams meeting, with "Open in Teams" next to
// it. Staff join as themselves (their name, marked Boreal Financial) through Azure Communication
// Services, in the browser or the iPad app, without installing Teams. If in-app joining is not switched
// on (or the server refuses), the person is told why and can still open the meeting in Teams.
import { useCallback, useEffect, type CSSProperties } from "react";
import { requestMeetingTicket, isTeamsJoinUrl, inAppVideoSupported, readPendingJoin, clearPendingJoin, type MeetingRef } from "./teamsMeetingApi";
import { useMeeting } from "./meetingStore";

const joinStyle: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 8, background: "#5b5fc7", color: "#fff", padding: "8px 14px", borderRadius: 8, fontWeight: 600, border: 0, cursor: "pointer", fontSize: 14 };
const teamsLinkStyle: CSSProperties = { marginLeft: 10, fontSize: 13, color: "var(--ui-accent-blue, #2563eb)", textDecoration: "underline" };

export function JoinTeamsButton({ joinUrl, meetingId, calendarEventId, title, compact }: MeetingRef & { title?: string | null; compact?: boolean }): JSX.Element | null {
  // BF_PORTAL_FLOATING_MEETING_v1 - the meeting is held by the app-level MeetingHost, so leaving this page keeps it going.
  const setStage = useMeeting((s) => s.setStage);
  const start = useCallback(async () => {
    // BF_PORTAL_TEAMS_MAC_v1 - where in-app video cannot run at all (the iPad app on a Mac), go straight to Teams
    // instead of opening a screen that can only say so.
    if (!inAppVideoSupported()) { window.open(joinUrl, "_blank", "noopener,noreferrer"); return; }
    const t = title ?? null;
    setStage({ kind: "loading", title: t });
    const r = await requestMeetingTicket({ joinUrl, meetingId, calendarEventId });
    setStage(r.ok ? { kind: "call", ticket: r.ticket, title: t } : { kind: "error", message: r.message, joinUrl: r.joinUrl, title: t });
  }, [joinUrl, meetingId, calendarEventId, title, setStage]);

  // BF_PORTAL_TEAMS_IPAD_SIGNIN_v1 - back from Microsoft's sign-in: reopen the meeting that was being joined.
  useEffect(() => {
    const pending = readPendingJoin();
    if (!pending || pending.joinUrl !== joinUrl) return;
    const t = setTimeout(() => { void start().finally(clearPendingJoin); }, 300);
    return () => clearTimeout(t);
  }, [joinUrl, start]);

  if (!isTeamsJoinUrl(joinUrl)) return null;

  return (
    <span data-testid="join-teams">
      <button type="button" data-testid="join-teams-in-app" onClick={() => void start()}
        style={compact ? { ...joinStyle, padding: "6px 12px", fontSize: 13 } : joinStyle}>
        Join meeting
      </button>
      <a href={joinUrl} target="_blank" rel="noopener noreferrer" style={teamsLinkStyle} data-testid="join-teams-open-teams">Open in Teams</a>
    </span>
  );
}

export default JoinTeamsButton;
