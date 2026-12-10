// BF_PORTAL_LINKEDIN_CAPTURE_v1 (Todd 2026-12-10) - the small window the "Save to Boreal CRM" bookmark opens.
// It saves what the bookmark read from the LinkedIn profile straight away (contact, company, job move, PGI register)
// into Boreal Risk Management's CRM, then shows the fields so anything misread can be fixed and saved again.
import { useEffect, useRef, useState } from "react";
import { api } from "@/api";

type Fields = { url: string; name: string; headline: string; title: string; company: string; location: string };
type Result = { contact_id: string; summary: string; contact_added: boolean; company_added: boolean; registered: boolean; moved: { from: string | null; to: string } | null };

export function readCaptureHash(hash: string): Fields | null {
  try {
    const d = JSON.parse(decodeURIComponent(hash.replace(/^#/, "")));
    const s = (v: unknown) => String(v ?? "").slice(0, 300);
    return { url: s(d.url), name: s(d.name), headline: s(d.headline), title: s(d.title), company: s(d.company), location: s(d.location) };
  } catch { return null; }
}

const box: React.CSSProperties = { width: "100%", padding: "6px 8px", border: "1px solid var(--ui-border, #ccc)", borderRadius: 6, fontSize: 14 };

export default function LinkedInCapturePage(): JSX.Element {
  const [f, setF] = useState<Fields | null>(() => readCaptureHash(window.location.hash));
  const [result, setResult] = useState<Result | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const once = useRef(false);

  async function save(fields: Fields): Promise<void> {
    setSaving(true); setErr(null);
    try {
      const r = await api.post<{ ok: boolean; data: Result }>("/api/v1/bi/linkedin-connect/capture", fields);
      const data = (r as any)?.data?.data ?? (r as any)?.data ?? r;
      setResult(data as Result);
    } catch (e) {
      const d = (e as { details?: { message?: string } })?.details;
      setErr(d?.message || (e as Error)?.message || "Could not save.");
    } finally { setSaving(false); }
  }

  useEffect(() => { if (f && !once.current) { once.current = true; void save(f); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!f) return <div style={{ padding: 16 }}>Nothing to save. Open a LinkedIn profile and click <b>Save to Boreal CRM</b> in your bookmarks bar.</div>;
  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div style={{ padding: 16, maxWidth: 520, fontSize: 14 }} data-testid="linkedin-capture">
      <h1 style={{ fontSize: 18, margin: "0 0 8px" }}>Save to Boreal CRM</h1>
      <div style={{ color: "var(--ui-text-muted, #666)", marginBottom: 12 }}>Boreal Risk Management contacts</div>
      {saving && <div role="status">Saving…</div>}
      {err && <div role="alert" style={{ color: "#b91c1c", marginBottom: 8 }}>{err}</div>}
      {result && (
        <div role="status" style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: 8, padding: 10, marginBottom: 12 }}>
          <div style={{ fontWeight: 600 }}>{f.name}: {result.contact_added ? "added" : "saved"}</div>
          <div>{result.summary}</div>
          {result.company_added && <div>Company added: {f.company}</div>}
          {result.registered && <div>{f.company} is now on the PGI register.</div>}
          <a href={`/silo/bi/crm/contacts/${result.contact_id}`} target="_blank" rel="noopener noreferrer">Open contact</a>
        </div>
      )}
      <div style={{ display: "grid", gap: 8 }}>
        <label>Name<input style={box} value={f.name} onChange={set("name")} /></label>
        <label>Job title<input style={box} value={f.title} onChange={set("title")} /></label>
        <label>Current company<input style={box} value={f.company} onChange={set("company")} /></label>
        <label>Location<input style={box} value={f.location} onChange={set("location")} /></label>
        <label>Headline<input style={box} value={f.headline} onChange={set("headline")} /></label>
        <div style={{ fontSize: 12, color: "var(--ui-text-muted, #666)" }}>{f.url}</div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" disabled={saving} onClick={() => void save(f)} style={{ padding: "6px 12px", borderRadius: 6, background: "#2563eb", color: "#fff", border: 0 }}>Fix and save again</button>
          <button type="button" onClick={() => window.close()} style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid #ccc", background: "transparent" }}>Close</button>
        </div>
      </div>
    </div>
  );
}
