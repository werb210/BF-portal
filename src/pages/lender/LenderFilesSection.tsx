// BF_PORTAL_LENDER_FILE_STATUS_v1 - lender portal: every file Boreal sent this lender, where it is, and "Need more info"
// (documents go straight onto the client's upload list; a note goes to the Boreal advisor). BF-Server /api/lender-files.
import { useCallback, useEffect, useState } from "react";
import { api } from "@/api";

export type LenderFile = { applicationId: string; businessName: string | null; requestedAmount: number | null; productCategory: string | null; sentAt: string | null; stage: string; openRequests: number };
const money = (v: number | null) => (v == null ? "-" : "$" + v.toLocaleString("en-CA", { maximumFractionDigits: 0 }));
const muted: React.CSSProperties = { fontSize: 13, color: "var(--ui-text-muted)" };

export default function LenderFilesSection() {
  const [files, setFiles] = useState<LenderFile[] | null>(null);
  const [docs, setDocs] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    api.get<{ files?: LenderFile[]; documents?: Record<string, string> }>("/api/lender-files/mine")
      .then((r) => { setFiles(r?.files ?? []); setDocs(r?.documents ?? {}); }).catch(() => setFiles([]));
  }, []);
  useEffect(() => { load(); }, [load]);
  const send = async (id: string) => {
    setBusy(true); setMsg(null);
    try {
      const r = await api.post<{ clientTold?: boolean }>(`/api/lender-files/${encodeURIComponent(id)}/request-info`, { documents: picked, note });
      setMsg(picked.length ? (r?.clientTold ? "Sent. The client has been asked to upload them, and your Boreal advisor has your note." : "Sent to your Boreal advisor, who will ask the client.") : "Sent to your Boreal advisor.");
      setOpen(null); setPicked([]); setNote(""); load();
    } catch { setMsg("That did not go through. Please try again."); }
    finally { setBusy(false); }
  };
  if (files === null) return <div style={muted}>Loading...</div>;
  return (
    <section data-testid="lender-files">
      <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>Files we sent you</h2>
      {msg && <div role="status" style={{ ...muted, marginBottom: 8 }}>{msg}</div>}
      {!files.length && <div style={muted}>No files yet. When Boreal sends you a file it shows here.</div>}
      {files.map((f) => (
        <div key={f.applicationId} style={{ borderTop: "1px solid var(--ui-border)", padding: "10px 0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div><strong>{f.businessName || "Unnamed business"}</strong> <span style={muted}>· {f.productCategory ?? ""} · {money(f.requestedAmount)}</span>
              <div style={muted}>Sent {f.sentAt ? new Date(f.sentAt).toLocaleDateString() : "-"} · {f.stage}{f.openRequests ? ` · ${f.openRequests} request${f.openRequests === 1 ? "" : "s"} open` : ""}</div></div>
            <button type="button" className="ui-button ui-button--secondary" onClick={() => { setOpen(open === f.applicationId ? null : f.applicationId); setPicked([]); setNote(""); }}>Need more info</button>
          </div>
          {open === f.applicationId && (
            <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
              <div style={muted}>Pick what you need from the client, add a note for your Boreal advisor, or both.</div>
              {Object.entries(docs).map(([k, label]) => (
                <label key={k} style={{ fontSize: 14 }}><input type="checkbox" checked={picked.includes(k)} onChange={(e) => setPicked(e.target.checked ? [...picked, k] : picked.filter((x) => x !== k))} /> {label}</label>
              ))}
              <textarea aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything else?" style={{ minHeight: 70 }} />
              <div><button type="button" className="ui-button ui-button--primary" disabled={busy || (!picked.length && !note.trim())} onClick={() => void send(f.applicationId)}>Send</button></div>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
