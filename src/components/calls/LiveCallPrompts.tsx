// BF_PORTAL_LIVE_CALL_PROMPTS_v1 (Todd 2026-12-29) - while a client is on a call, Maya compares what they say with
// their file and anything that doesn't match pops up here for the staff member on the call (any device: a call on the
// iPhone dialer shows on the portal too). Staff only; each topic once per call; nothing here is saved - the after-call
// check on the application's Fraud tab is the record.
import { useEffect, useState } from "react";
import { onSse } from "@/dialer/sse";

export type LivePrompt = { id: string; text: string; topic: string; severity: "check" | "major"; at: number };
const KEEP_MS = 3 * 60 * 1000;
const MAX = 5;

export function promptsFromEvent(data: unknown, now = Date.now()): LivePrompt[] {
  const list = (data as { prompts?: unknown })?.prompts;
  if (!Array.isArray(list)) return [];
  return list.flatMap((p: any, i) => {
    const text = typeof p?.text === "string" ? p.text.trim().slice(0, 400) : "";
    if (!text) return [];
    return [{ id: `${now}-${i}`, text, topic: String(p?.topic ?? "").slice(0, 60), severity: p?.severity === "major" ? "major" : "check", at: now }];
  });
}

export default function LiveCallPrompts() {
  const [items, setItems] = useState<LivePrompt[]>([]);
  useEffect(() => onSse((event, data) => {
    if (event !== "call.prompt") return;
    const fresh = promptsFromEvent(data);
    if (fresh.length) setItems((cur) => [...fresh, ...cur].slice(0, MAX));
  }), []);
  useEffect(() => {
    if (!items.length) return;
    const t = window.setInterval(() => setItems((cur) => cur.filter((p) => Date.now() - p.at < KEEP_MS)), 15_000);
    return () => window.clearInterval(t);
  }, [items.length]);
  if (!items.length) return null;
  return (
    <div role="status" aria-live="polite" data-testid="live-call-prompts"
      style={{ position: "fixed", right: 16, bottom: 16, zIndex: 1200, width: "min(380px, calc(100vw - 32px))", display: "flex", flexDirection: "column", gap: 8 }}>
      {items.map((p) => (
        <div key={p.id} style={{
          background: "var(--ui-surface-strong, #fff)", color: "var(--ui-text, #111)", borderRadius: 12, padding: "12px 14px",
          boxShadow: "0 8px 24px rgba(0,0,0,0.18)", border: `1px solid ${p.severity === "major" ? "#dc2626" : "#f59e0b"}`,
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", color: p.severity === "major" ? "#dc2626" : "#b45309" }}>
              ASK ABOUT THIS{p.topic ? ` · ${p.topic.toUpperCase()}` : ""}
            </span>
            <button type="button" aria-label="Dismiss" onClick={() => setItems((cur) => cur.filter((x) => x.id !== p.id))}
              style={{ background: "none", border: "none", fontSize: 18, lineHeight: 1, cursor: "pointer", color: "var(--ui-text-muted, #666)", minWidth: 32, minHeight: 32 }}>×</button>
          </div>
          <div style={{ fontSize: 14, lineHeight: 1.45 }}>{p.text}</div>
        </div>
      ))}
    </div>
  );
}
