// BF_PORTAL_PGI_PACK_v1 (Todd 2026-12-29) - the files in our tracked PGI pack (boreal.insure/pack). Each person gets a
// personal link ({pack_link} in LinkedIn steps, {{pack_link}} in flow emails, or "Copy PGI pack link" on a contact);
// opening it puts their firm on the PGI register and a minute or more sends a "Call now" task.
import { useEffect, useState } from "react";
import { api } from "@/api";

type Item = { id: string; title: string; kind: "video" | "pdf"; size_bytes: number; sort: number; active: boolean };
const MAX_MB = 40;
const TYPES = ["video/mp4", "video/quicktime", "video/webm", "application/pdf"];

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

export default function PgiPackTab() {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = async () => {
    try { const r: any = await api<any>("/api/v1/bi/pgi-pack/items"); setItems(Array.isArray(r?.items) ? r.items : []); }
    catch { setMsg("Could not load the pack."); }
  };
  useEffect(() => { void load(); }, []);

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true); setMsg(null);
    try {
      for (const f of Array.from(files)) {
        if (!TYPES.includes(f.type)) { setMsg(`${f.name}: only MP4, MOV, WebM video or PDF.`); continue; }
        if (f.size > MAX_MB * 1024 * 1024) { setMsg(`${f.name} is over ${MAX_MB} MB.`); continue; }
        const data = await toBase64(f);
        await api<any>("/api/v1/bi/pgi-pack/items", { method: "POST", body: JSON.stringify({ title: f.name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " "), content_type: f.type, data, sort: (items.length + 1) * 10 }) });
      }
      await load();
    } catch { setMsg("Upload failed."); }
    finally { setBusy(false); }
  };
  const update = async (id: string, patch: Partial<Item>) => {
    try { await api<any>(`/api/v1/bi/pgi-pack/items/${id}`, { method: "PUT", body: JSON.stringify(patch) }); await load(); }
    catch { setMsg("Could not save."); }
  };
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    const a = items[i], b = items[j];
    if (!a || !b) return;
    void update(a.id, { sort: b.sort }).then(() => update(b.id, { sort: a.sort }));
  };

  return (
    <div className="space-y-4 text-white" data-testid="pgi-pack-tab">
      <div>
        <h2 className="text-lg font-semibold">PGI pack</h2>
        <p className="text-sm text-white/70 max-w-3xl">
          The files lenders see at boreal.insure/pack. Put <code>{"{pack_link}"}</code> in a LinkedIn step or <code>{"{{pack_link}}"}</code> in a flow email and each person gets their own link.
          Opening it puts their bank on the PGI register, and a minute or more sends you a "Call now" task.
        </p>
      </div>
      <label className="inline-flex items-center gap-2 rounded-md bg-white/10 px-4 py-2 text-sm cursor-pointer min-h-[44px]">
        <input type="file" accept={TYPES.join(",")} multiple className="hidden" disabled={busy} onChange={(e) => void upload(e.target.files)} />
        {busy ? "Uploading…" : "Add video or PDF"}
      </label>
      {msg && <div className="text-sm text-amber-300">{msg}</div>}
      <ul className="divide-y divide-white/10 rounded-md border border-white/10">
        {items.map((it, i) => (
          <li key={it.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="text-xs uppercase text-white/50 w-12">{it.kind}</span>
            <input defaultValue={it.title} aria-label="Title" onBlur={(e) => e.target.value.trim() && e.target.value !== it.title && void update(it.id, { title: e.target.value.trim() })}
              className="flex-1 min-w-[200px] rounded bg-white/5 px-2 py-1 text-sm" />
            <span className="text-xs text-white/50">{(it.size_bytes / 1024 / 1024).toFixed(1)} MB</span>
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="px-2 py-1 text-sm min-h-[36px]" aria-label="Move up">↑</button>
            <button type="button" onClick={() => move(i, 1)} disabled={i === items.length - 1} className="px-2 py-1 text-sm min-h-[36px]" aria-label="Move down">↓</button>
            <button type="button" onClick={() => void update(it.id, { active: !it.active })} className="rounded bg-white/10 px-3 py-1 text-sm min-h-[36px]">{it.active ? "Shown" : "Hidden"}</button>
          </li>
        ))}
        {!items.length && <li className="px-4 py-6 text-sm text-white/60">No files yet. Add the same video and PDFs as your LinkedIn Smart Link.</li>}
      </ul>
    </div>
  );
}
