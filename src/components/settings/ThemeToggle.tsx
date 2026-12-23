import { useState } from "react";
import { getTextSize, getThemeChoice, setTextSize, setThemeChoice, type TextSize, type ThemeChoice } from "@/theme/theme";

const OPTIONS: Array<{ value: ThemeChoice; label: string }> = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

// BF_PORTAL_TEXT_SIZE_v1 - text size beside the theme.
const SIZES: Array<{ value: TextSize; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: "compact", label: "Compact" },
  { value: "normal", label: "Normal" },
  { value: "large", label: "Large" },
];

export default function ThemeToggle() {
  const [choice, setChoice] = useState<ThemeChoice>(getThemeChoice());
  const pick = (v: ThemeChoice) => { setChoice(v); setThemeChoice(v); };
  const [size, setSize] = useState<TextSize>(getTextSize());
  const pickSize = (v: TextSize) => { setSize(v); setTextSize(v); };
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ui-text-muted)", marginBottom: 8 }}>Appearance</div>
      <div style={{ display: "inline-flex", border: "1px solid var(--ui-surface-muted)", borderRadius: 10, overflow: "hidden" }}>
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => pick(o.value)}
            style={{
              padding: "8px 16px",
              fontSize: 13,
              fontWeight: 600,
              border: "none",
              cursor: "pointer",
              background: choice === o.value ? "var(--ui-accent-blue)" : "transparent",
              color: choice === o.value ? "#fff" : "var(--ui-text)",
            }}
          >
            {o.label}
          </button>
        ))}
      </div>
      <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ui-text-muted)", margin: "16px 0 8px" }}>Text size</div>
      <div style={{ display: "inline-flex", border: "1px solid var(--ui-surface-muted)", borderRadius: 10, overflow: "hidden" }} data-testid="text-size">
        {SIZES.map((o) => (
          <button key={o.value} type="button" onClick={() => pickSize(o.value)}
            style={{ padding: "8px 16px", fontSize: 13, fontWeight: 600, border: "none", cursor: "pointer",
              background: size === o.value ? "var(--ui-accent-blue)" : "transparent", color: size === o.value ? "#fff" : "var(--ui-text)" }}>
            {o.label}
          </button>
        ))}
      </div>
      <div style={{ fontSize: 12, color: "var(--ui-text-muted)", marginTop: 6 }}>Auto makes everything larger on a wide screen, such as the app on a desktop monitor.</div>
    </div>
  );
}
