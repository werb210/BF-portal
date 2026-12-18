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

// BF_PORTAL_SALESNAV_CAPTURE_v1 (Todd 2026-12-13) - a Sales Navigator results page: the people on it, all saved at once.
type Person = { sales_url: string; name: string; title: string; company: string; location: string; headline: string };
export function readCaptureList(hash: string): Person[] | null {
  try {
    const d = JSON.parse(decodeURIComponent(hash.replace(/^#/, "")));
    if (!Array.isArray(d?.list)) return null;
    const s = (v: unknown) => String(v ?? "").slice(0, 300);
    return d.list.slice(0, 100).map((p: any) => ({ sales_url: s(p.sales_url), name: s(p.name), title: s(p.title), company: s(p.company), location: s(p.location), headline: s(p.headline) }));
  } catch { return null; }
}
type ListResult = { saved: number; added: number; companies_added: number; moved: number; skipped: number; contact_ids: string[]; enrolled?: number; sequence_id?: string | null };
/** BF_PORTAL_LI_IF_THEN_v1 - the Sales Navigator page the people came from, so they go into the sequence with that search. */
export function readCapturePage(hash: string): string | null {
  try { const d = JSON.parse(decodeURIComponent(hash.replace(/^#/, ""))); return typeof d?.page === "string" ? d.page.slice(0, 1500) : null; } catch { return null; }
}

function ListCapture({ people }: { people: Person[] }): JSX.Element {
  const [res, setRes] = useState<ListResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [seqs, setSeqs] = useState<Array<{ id: string; name: string }>>([]);
  const [seq, setSeq] = useState("");
  const [enrolled, setEnrolled] = useState<string | null>(null);
  const [auto, setAuto] = useState<number | null>(null);
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return; once.current = true;
    const page = readCapturePage(window.location.hash);
    api.post<any>("/api/v1/bi/linkedin-connect/capture-list", page ? { people, page_url: page } : { people })
      .then((r: any) => { const d = (r?.data?.data ?? r?.data ?? r) as ListResult; setRes(d); if (d?.sequence_id) setAuto(d.enrolled ?? 0); })
      .catch((e: any) => setErr(e?.details?.message || e?.message || "Could not save."));
    Promise.resolve(api.get<any>("/api/v1/bi/linkedin-connect/sequences")).then((r: any) => { const l = r?.data?.data ?? r?.data ?? r; if (Array.isArray(l)) { setSeqs(l); if (l[0]) setSeq(l[0].id); } }).catch(() => undefined);
  }, [people]);
  async function addToSequence() {
    if (!res || !seq) return;
    try {
      const r: any = await api.post<any>(`/api/v1/bi/linkedin-connect/sequences/${seq}/enroll`, { contact_ids: res.contact_ids, limit: res.contact_ids.length });
      const n = (r?.data?.data ?? r?.data ?? r)?.added ?? 0;
      setEnrolled(`Added ${n} to ${seqs.find((x) => x.id === seq)?.name ?? "the sequence"}${n < res.contact_ids.length ? " (the rest were already in a sequence or already invited)" : ""}.`);
    } catch (e: any) { setEnrolled(e?.details?.message || e?.message || "Could not add them."); }
  }
  return (
    <div style={{ padding: 16, fontSize: 14 }} data-testid="linkedin-capture-list">
      <h1 style={{ fontSize: 18, margin: "0 0 8px" }}>Save to Boreal CRM: {people.length} people from Sales Navigator</h1>
      {!res && !err && <div role="status">Saving…</div>}
      {err && <div role="alert" style={{ color: "#b91c1c" }}>{err}</div>}
      {res && (
        <div role="status" style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: 8, padding: 10, marginBottom: 12 }}>
          Saved {res.saved}: {res.added} new contacts, {res.companies_added} new companies{res.moved ? `, ${res.moved} job moves noted` : ""}{res.skipped ? `. ${res.skipped} could not be read and were skipped` : ""}.
          {auto !== null && <div style={{ marginTop: 6 }} data-testid="auto-enrolled">Added {auto} to {seqs.find((x) => x.id === res.sequence_id)?.name ?? "the sequence for this search"}{auto < res.contact_ids.length ? " (the rest were already in a sequence or already invited)" : ""}.</div>}
          {auto === null && seqs.length > 0 && res.contact_ids.length > 0 && (
            <div style={{ marginTop: 8, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <select aria-label="Sequence" value={seq} onChange={(e) => setSeq(e.target.value)} style={box as any}>{seqs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              <button type="button" onClick={() => void addToSequence()} style={{ padding: "6px 12px", borderRadius: 6, background: "#2563eb", color: "#fff", border: 0, whiteSpace: "nowrap" }}>Add them to this LinkedIn sequence</button>
            </div>
          )}
          {enrolled && <div style={{ marginTop: 6 }}>{enrolled}</div>}
        </div>
      )}
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead><tr style={{ textAlign: "left" }}><th>Name</th><th>Title</th><th>Company</th><th>Location</th></tr></thead>
        <tbody>{people.map((p, i) => <tr key={i} style={{ borderTop: "1px solid #e5e7eb" }}><td>{p.name}</td><td>{p.title}</td><td>{p.company}</td><td>{p.location}</td></tr>)}</tbody>
      </table>
      <p style={{ fontSize: 12, color: "#666" }}>Sales Navigator does not show email addresses, so these are saved without one. Go to the next results page and click the bookmark again for more.</p>
      <button type="button" onClick={() => window.close()} style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid #ccc", background: "transparent" }}>Close</button>
    </div>
  );
}

const box: React.CSSProperties = { width: "100%", padding: "6px 8px", border: "1px solid var(--ui-border, #ccc)", borderRadius: 6, fontSize: 14 };

export default function LinkedInCapturePage(): JSX.Element {
  const [list] = useState<Person[] | null>(() => readCaptureList(window.location.hash));
  return list ? <ListCapture people={list} /> : <ProfileCapture />;
}

function ProfileCapture(): JSX.Element {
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
