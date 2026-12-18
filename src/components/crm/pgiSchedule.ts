// Intended manual window only. The server may return a narrower session.
export const invitationPlan = {
  users: ["Todd", "Andrew"],
  timeZone: "America/Edmonton",
  start: 8,
  end: 16,
  max: 20,
} as const;

const clock = new Intl.DateTimeFormat("en-CA", {
  timeZone: invitationPlan.timeZone,
  weekday: "short",
  hour: "2-digit",
  hourCycle: "h23",
});

export function invitationWindow(used: number, limit: number, now = new Date()) {
  const parts = clock.formatToParts(now);
  const weekday = parts.find((x) => x.type === "weekday")?.value ?? "";
  const hour = Number(parts.find((x) => x.type === "hour")?.value);
  return (
    ["Mon", "Tue", "Wed", "Thu", "Fri"].includes(weekday) &&
    hour >= invitationPlan.start &&
    hour < invitationPlan.end &&
    used >= 0 &&
    used < Math.min(limit, invitationPlan.max)
  );
}
