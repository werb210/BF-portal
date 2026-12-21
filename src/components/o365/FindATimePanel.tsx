// BF_PORTAL_O365_UI_v1 - find-a-time free/busy grid (GET /api/calendar/schedule).
// BF_PORTAL_FINDTIME_AUTOCOMPLETE_v1 - type a teammate's name or email to add them
// (suggestions from /api/tasks/staff) instead of typing full addresses by hand.
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/api";

// BF_PORTAL_FINDTIME_GRID_v1 - Graph returns a per-entry `error` when a mailbox
// cannot be resolved; surface it instead of rendering a blank row.
type ScheduleEntry = {
  scheduleId?: string;
  availabilityView?: string;
  error?: { message?: string; responseCode?: string } | null;
};

// The grid is a local-day view: slot i covers 30 minutes from local midnight.
// Only working hours are drawn, so the row is readable rather than 48 anonymous ticks.
const SLOT_MINUTES = 30;
const GRID_START_HOUR = 7;
const GRID_END_HOUR = 19;
const SLOTS_PER_HOUR = 60 / SLOT_MINUTES;
const FIRST_SLOT = GRID_START_HOUR * SLOTS_PER_HOUR;
const LAST_SLOT = GRID_END_HOUR * SLOTS_PER_HOUR;
const SLOT_LABEL: Record<string, string> = { "0": "Free", "1": "Tentative", "2": "Busy", "3": "Out of office", "4": "Working elsewhere" };

function dateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseDateInput(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Number(y), Number(m) - 1, Number(d), 0, 0, 0, 0);
  if (date.getFullYear() !== Number(y) || date.getMonth() !== Number(m) - 1 || date.getDate() !== Number(d)) return null;
  return date;
}

function addLocalDays(value: string, days: number): string {
  const base = parseDateInput(value) ?? new Date();
  return dateInputValue(new Date(base.getFullYear(), base.getMonth(), base.getDate() + days, 0, 0, 0, 0));
}

function localDayWindow(dateValue: string): { start: string; end: string } {
  const selected = parseDateInput(dateValue) ?? new Date();
  const startD = new Date(selected.getFullYear(), selected.getMonth(), selected.getDate(), 0, 0, 0, 0);
  const endD = new Date(startD.getFullYear(), startD.getMonth(), startD.getDate() + 1, 0, 0, 0, 0);
  return { start: startD.toISOString(), end: endD.toISOString() };
}

function displayDay(value: string): string {
  const parsed = parseDateInput(value) ?? new Date();
  return parsed.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

function slotTimeLabel(slotIndex: number): string {
  const totalMinutes = slotIndex * SLOT_MINUTES;
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}
type StaffMember = { id: string; name: string; email: string };

const SLOT_COLORS: Record<string, string> = {
  "0": "#22c55e",
  "1": "#fbbf24",
  "2": "#ef4444",
  "3": "#a855f7",
  "4": "#38bdf8",
};

// BF_PORTAL_FINDTIME_RULER_ALIGN_v1
// The hour ruler and the availability blocks are separate flex rows that have
// to line up at every panel width. Keep the label gutter shared, then let the
// ruler labels and half-hour blocks divide the remaining width with flex tracks
// instead of a fixed pixel grid that requires horizontal scrolling.
//
// Compact single-character meridiem plus nowrap keeps labels readable in narrow
// columns without the labels wrapping into stray AM/PM rows.
const LABEL_GUTTER_PX = 116;

function hourRulerLabel(hour24: number): string {
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${h12}${hour24 >= 12 ? "p" : "a"}`;
}

export default function FindATimePanel() {
  // BF_PORTAL_FINDTIME_CHECKBOX_v1 - pick teammates from a checkbox list of
  // staff instead of typing comma-separated addresses. Typing invited typos
  // (andrew@ vs andrew.p@) that Graph then failed to resolve.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rows, setRows] = useState<ScheduleEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [selectedDate, setSelectedDate] = useState(() => dateInputValue(new Date()));
  // BF_PORTAL_v864_FINDTIME_AUTO - the grid label shows the day the rows were fetched for, not the
  // day the picker moved to, so a stale grid can never be read as the new day's free/busy.
  const [rowsDate, setRowsDate] = useState<string | null>(null);
  const selectedDayLabel = useMemo(() => displayDay(rowsDate ?? selectedDate), [rowsDate, selectedDate]);
  const requestSeq = useRef(0);

  useEffect(() => {
    let alive = true;
    api
      .get<unknown>("/api/tasks/staff")
      .then((r) => {
        if (!alive) return;
        const body = ((r as { data?: unknown })?.data ?? r) as { staff?: Array<{ id: string; name: string; email?: string }> };
        setStaff(
          (body?.staff ?? [])
            .filter((s) => !!s.email)
            .map((s) => ({ id: s.id, name: s.name, email: s.email as string }))
        );
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const toggle = (email: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email); else next.add(email);
      return next;
    });
  };

  // BF_PORTAL_v864_FINDTIME_AUTO - run() takes the list and day explicitly and ignores any answer
  // that arrives after a newer check started (clicking Next twice quickly must show the last day).
  const run = async (list: string[] = Array.from(selected), day: string = selectedDate) => {
    if (!list.length) { setNote("Select at least one teammate."); return; }
    const seq = ++requestSeq.current;
    setLoading(true);
    setNote(null);
    try {
      // BF_PORTAL_FINDTIME_SHOW_ERR_v1 - show the real reason (Graph error) instead of a blank "no availability".
      // BF_PORTAL_FINDTIME_UNWRAP_v1 - api.get() already unwraps the server's
      // {status,data} envelope (parsePayload returns json.data), so reading
      // r.data here was always undefined and every check reported "no
      // availability" even when Graph returned schedules. Accept both shapes.
      type SchedulePayload = { schedules?: ScheduleEntry[]; connected?: boolean; error?: string };
      // BF_PORTAL_FINDTIME_GRID_v1 - the server defaults to a UTC day, which in
      // western timezones starts the evening before. Send the viewer's own day.
      const win = localDayWindow(day);
      const r = await api.get<SchedulePayload & { data?: SchedulePayload }>(
        `/api/calendar/schedule?emails=${encodeURIComponent(list.join(","))}`
          + `&start=${encodeURIComponent(win.start)}&end=${encodeURIComponent(win.end)}`
      );
      if (seq !== requestSeq.current) return;
      const data: SchedulePayload = (r && typeof r === "object" && r.data ? r.data : r) ?? {};
      const schedules = Array.isArray(data.schedules) ? data.schedules : [];
      setRows(schedules);
      setRowsDate(day);
      if (data.connected === false) setNote("Connect Microsoft 365 in Settings to check availability.");
      else if (data.error) setNote(`Availability check failed - ${data.error}`);
      else if (schedules.length === 0) setNote("No availability returned for those addresses.");
    } catch {
      if (seq !== requestSeq.current) return;
      setRows([]);
      setRowsDate(null);
      setNote("Could not fetch availability.");
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  };

  // BF_PORTAL_v864_FINDTIME_AUTO - re-check automatically whenever the day changes (Prev / Next /
  // Today / the date picker) or a teammate is ticked or unticked. A short debounce folds quick clicks
  // into one request. With nobody ticked the grid clears instead of showing the old answer.
  const selectedKey = useMemo(() => Array.from(selected).sort().join(","), [selected]);
  useEffect(() => {
    if (!selectedKey) {
      requestSeq.current += 1;
      setRows([]);
      setRowsDate(null);
      setNote(null);
      setLoading(false);
      return;
    }
    if (!parseDateInput(selectedDate)) return;
    const handle = setTimeout(() => { void run(selectedKey.split(","), selectedDate); }, 250);
    return () => clearTimeout(handle);
    // run is re-created each render; the inputs it needs are passed explicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey, selectedDate]);

  return (
    <div style={{ marginTop: 16, padding: 16, border: "1px solid var(--ui-border, #eaf0f6)", borderRadius: 8 }}>
      <h3 style={{ marginTop: 0, fontSize: 15 }}>Find a time</h3>
      <p style={{ color: "var(--ui-text-muted)", fontSize: 12, marginTop: 0 }}>Select teammates and a date to see free/busy.</p>
      {/* BF_PORTAL_FINDTIME_CHECKBOX_v1 - staff checkbox list (Admin/Marketing/Staff only, server-filtered). */}
      <div style={{ maxHeight: 180, overflowY: "auto", border: "1px solid var(--ui-border, #eaf0f6)", borderRadius: 6, padding: 8, marginBottom: 10 }}>
        {staff.length === 0 ? (
          <div style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>No staff found.</div>
        ) : (
          staff.map((m) => (
            <label
              key={m.id}
              style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 2px", fontSize: 13, cursor: "pointer" }}
              title={m.email}
            >
              <input type="checkbox" checked={selected.has(m.email)} onChange={() => toggle(m.email)} />
              <span style={{ color: "var(--ui-text)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.name && m.name.trim() ? m.name : m.email}</span>
            </label>
          ))
        )}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <button type="button" onClick={() => setSelectedDate((value) => addLocalDays(value, -1))} style={{ padding: "6px 10px", background: "transparent", color: "var(--ui-text-muted)", border: "1px solid var(--ui-border, #cbd6e2)", borderRadius: 4, cursor: "pointer", fontSize: 12 }}>
          Prev
        </button>
        <input aria-label="Find a time date" type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} style={{ padding: "5px 8px", border: "1px solid var(--ui-border, #cbd6e2)", borderRadius: 4, fontSize: 12, color: "var(--ui-text)", background: "var(--ui-surface-strong)" }} />
        <button type="button" onClick={() => setSelectedDate((value) => addLocalDays(value, 1))} style={{ padding: "6px 10px", background: "transparent", color: "var(--ui-text-muted)", border: "1px solid var(--ui-border, #cbd6e2)", borderRadius: 4, cursor: "pointer", fontSize: 12 }}>
          Next
        </button>
        <button type="button" onClick={() => setSelectedDate(dateInputValue(new Date()))} style={{ padding: "6px 10px", background: "transparent", color: "var(--ui-text-muted)", border: "1px solid var(--ui-border, #cbd6e2)", borderRadius: 4, cursor: "pointer", fontSize: 12 }}>
          Today
        </button>
        <button type="button" onClick={() => void run()} disabled={loading || selected.size === 0} style={{ padding: "6px 14px", background: selected.size === 0 ? "var(--ui-surface-muted)" : "var(--ui-accent-blue)", color: selected.size === 0 ? "var(--ui-text-muted)" : "#fff", border: "none", borderRadius: 4, cursor: selected.size === 0 ? "default" : "pointer" }}>
          {loading ? "Checking..." : "Refresh"}
        </button>
        {selected.size > 0 && (
          <button type="button" onClick={() => { setSelected(new Set()); setRows([]); setNote(null); }} style={{ padding: "6px 10px", background: "transparent", color: "var(--ui-text-muted)", border: "1px solid var(--ui-border, #cbd6e2)", borderRadius: 4, cursor: "pointer", fontSize: 12 }}>
            Clear
          </button>
        )}
        <span style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>{selected.size} selected</span>
      </div>
      {note && <p style={{ color: "var(--ui-text-muted)", fontSize: 12 }}>{note}</p>}
      {rows.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingBottom: 4 }}>
          {/* BF_PORTAL_FINDTIME_RULER_ALIGN_v1 - hour ruler, sharing the same gutter
              as the block rows below so the two can never drift. boxSizing is
              set explicitly rather than inherited: each flex track must measure
              INCLUDING its divider line, or every label creeps right. */}
          <div style={{ display: "flex", alignItems: "flex-end", gap: 0 }}>
            <div style={{ flex: `0 0 ${LABEL_GUTTER_PX}px`, minWidth: 0, boxSizing: "border-box" }} />
            <div style={{ display: "flex", flex: "1 1 0", minWidth: 0 }}>
            {Array.from({ length: GRID_END_HOUR - GRID_START_HOUR }, (_, h) => (
              <div
                key={`hr-${h}`}
                style={{
                  boxSizing: "border-box",
                  flex: "1 1 0",
                  minWidth: 0,
                  fontSize: 10,
                  lineHeight: "12px",
                  color: "var(--ui-text-muted)",
                  borderLeft: "1px solid var(--ui-border, #eaf0f6)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textAlign: "left",
                  paddingLeft: 2,
                }}
                title={slotTimeLabel((GRID_START_HOUR + h) * SLOTS_PER_HOUR)}
              >
                {hourRulerLabel(GRID_START_HOUR + h)}
              </div>
            ))}
            </div>
          </div>
          {rows.map((row, idx) => {
            const view = row.availabilityView ?? "";
            const slots = Array.from(view);
            const address = row.scheduleId && row.scheduleId.trim() ? row.scheduleId : "Unknown mailbox";
            const teammate = staff.find((member) => member.email.toLowerCase() === address.toLowerCase());
            const label = teammate?.name.trim() || address;
            const errMsg = row.error?.message ?? null;
            return (
              <div key={row.scheduleId ?? `row-${idx}`} style={{ display: "flex", alignItems: "center", gap: 0 }}>
                {/* BF_PORTAL_FINDTIME_ROW_LABEL_v1 - do not inherit the panel's
                    colour: an inherited white value made this occupied gutter
                    look blank. Prefer the staff name while retaining the
                    mailbox address in the tooltip. */}
                <div style={{ flex: `0 0 ${LABEL_GUTTER_PX}px`, minWidth: 0, boxSizing: "border-box", color: "var(--ui-text)", fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={address}>{label}</div>
                {errMsg || slots.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--ui-text-muted)" }}>
                    {errMsg ? `Could not read this calendar - ${errMsg}` : "No free/busy published for this mailbox."}
                  </div>
                ) : (
                  <div style={{ display: "flex", flex: "1 1 0", minWidth: 0, gap: 0 }}>
                    {slots.slice(FIRST_SLOT, LAST_SLOT).map((ch, i) => {
                      const slotIndex = FIRST_SLOT + i;
                      const code = ch ?? "0";
                      return (
                        <span
                          key={`${idx}-${slotIndex}`}
                          title={`${slotTimeLabel(slotIndex)} - ${SLOT_LABEL[code] ?? "Unknown"}`}
                          style={{
                            boxSizing: "border-box",
                            flex: "1 1 0",
                            minWidth: 0,
                            height: 22,
                            background: SLOT_COLORS[code] ?? "#e2e8f0",
                            borderLeft: slotIndex % SLOTS_PER_HOUR === 0 ? "1px solid var(--ui-border, #cbd6e2)" : "none"
                          }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          <div style={{ display: "flex", gap: 12, fontSize: 11, color: "var(--ui-text-muted)", marginTop: 4 }}>
            <span><span style={{ display: "inline-block", width: 8, height: 8, background: "#22c55e", marginRight: 3 }} />Free</span>
            <span><span style={{ display: "inline-block", width: 8, height: 8, background: "#fbbf24", marginRight: 3 }} />Tentative</span>
            <span><span style={{ display: "inline-block", width: 8, height: 8, background: "#ef4444", marginRight: 3 }} />Busy</span>
            <span><span style={{ display: "inline-block", width: 8, height: 8, background: "#a855f7", marginRight: 3 }} />Out of office</span>
            {/* BF_PORTAL_FINDTIME_RULER_ALIGN_v1 - SLOT_COLORS renders five states
                but the legend only explained four, so a "working elsewhere" block
                appeared as an unexplained colour. */}
            <span><span style={{ display: "inline-block", width: 8, height: 8, background: "#38bdf8", marginRight: 3 }} />Working elsewhere</span>
            <span style={{ marginLeft: "auto" }}>{selectedDayLabel}, {GRID_START_HOUR}:00 - {GRID_END_HOUR}:00 local</span>
          </div>
        </div>
      )}
    </div>
  );
}
