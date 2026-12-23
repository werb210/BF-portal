export type ThemeChoice = "system" | "light" | "dark";

const KEY = "bf_theme";

export function getThemeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    /* ignore */
  }
  // BF_PORTAL_BLOCK_v_THEME_DIALER_v1 — default to the dialer dark look for users with no saved
  // preference. Light/System remain available via the Settings toggle
  // (persisted), so this is fully reversible.
  return "dark";
}

export function applyTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (choice === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
}

// BF_PORTAL_BLOCK_v_RESKIN_1_ACCENT_FOUNDATION_v1 — set data-silo on <html> so CSS
// resolves --accent (BF blue / BI green). Mirrors applyTheme.
export function applySilo(silo: string | null | undefined): void {
  const root = document.documentElement;
  const s = (silo ?? "BF").toUpperCase();
  root.setAttribute("data-silo", s === "BI" || s === "SLF" ? s : "BF");
}

export function setThemeChoice(choice: ThemeChoice): void {
  try { localStorage.setItem(KEY, choice); } catch { /* ignore */ }
  applyTheme(choice);
}

export function initTheme(): void {
  applyTheme(getThemeChoice());
}

// BF_PORTAL_TEXT_SIZE_v1 (Todd 2026-12-23: "the iPad app on the desktop", text too small on a big monitor).
// Auto makes everything a little larger once the window is wider than 1,700 px; Compact / Normal / Large are fixed.
export type TextSize = "auto" | "compact" | "normal" | "large";
const SIZE_KEY = "bf_text_size";
const ZOOM: Record<Exclude<TextSize, "auto">, number> = { compact: 0.92, normal: 1, large: 1.15 };
export function getTextSize(): TextSize {
  try {
    const v = localStorage.getItem(SIZE_KEY);
    if (v === "auto" || v === "compact" || v === "normal" || v === "large") return v;
  } catch { /* ignore */ }
  return "auto";
}
export function zoomFor(size: TextSize, width: number): number {
  if (size !== "auto") return ZOOM[size];
  return width >= 2400 ? 1.25 : width >= 1700 ? 1.12 : 1;
}
export function applyTextSize(size: TextSize = getTextSize()): void {
  const z = zoomFor(size, window.innerWidth);
  document.documentElement.style.setProperty("--bf-zoom", String(z));
  (document.documentElement.style as CSSStyleDeclaration & { zoom?: string }).zoom = z === 1 ? "" : String(z);
}
export function setTextSize(size: TextSize): void {
  try { localStorage.setItem(SIZE_KEY, size); } catch { /* ignore */ }
  applyTextSize(size);
}
let resizeBound = false;
export function initTextSize(): void {
  applyTextSize();
  if (resizeBound) return;
  resizeBound = true;
  let t: ReturnType<typeof setTimeout> | null = null;
  window.addEventListener("resize", () => { if (t) clearTimeout(t); t = setTimeout(() => { if (getTextSize() === "auto") applyTextSize("auto"); }, 200); });
}
