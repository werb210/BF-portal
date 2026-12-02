// BF_PORTAL_LENDER_DIRECTORY_v1 - load a workbook from the lender research (sheets "Lenders" and "Products", columns as in
// the research spec). Default: compare with the directory and propose the differences for review. "Load straight in"
// is for the first load or a version already checked.
import { useState } from "react";
import { dirApi } from "./api";
import { btn, card } from "./shared";

type Row = Record<string, unknown>;
async function readSheet(file: File, sheet: string): Promise<Row[]> {
  const { default: readXlsxFile } = await import("read-excel-file");
  const rows = (await readXlsxFile(file, { sheet })) as unknown[][];
  const head = (rows[0] ?? []).map((h) => String(h ?? "").trim());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] instanceof Date ? (r[i] as Date).toISOString().slice(0, 10) : r[i] ?? null])))
    .filter((r) => r.lender_id);
}
const CHUNK = 1500;

export default function DirectoryImport({ onDone }: { onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<"propose" | "load">("propose");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const run = async () => {
    if (!file) return;
    setBusy(true); setProgress("Reading the workbook…");
    try {
      const lenders = await readSheet(file, "Lenders");
      let products: Row[] = [];
      try { products = await readSheet(file, "Products"); } catch { /* a workbook with lenders only */ }
      if (!lenders.length && !products.length) throw new Error('No rows found. The workbook needs a "Lenders" sheet with a lender_id column.');
      if (mode === "propose") {
        // One change set per call; lender rows first so their new products can be matched to them.
        let changes = 0, unchanged = 0;
        for (let i = 0; i < lenders.length; i += CHUNK) {
          setProgress(`Comparing lenders ${i + 1}–${Math.min(i + CHUNK, lenders.length)} of ${lenders.length}…`);
          const part = lenders.slice(i, i + CHUNK);
          const ids = new Set(part.map((l) => String(l.lender_id)));
          const r = await dirApi.propose({ title: `${file.name} (lenders ${i + 1}–${i + part.length})`, source: "import", lenders: part, products: products.filter((p) => ids.has(String(p.lender_id))) });
          changes += r.changes; unchanged += r.unchanged;
        }
        setProgress(`Done: ${changes.toLocaleString()} proposed change${changes === 1 ? "" : "s"} to review, ${unchanged.toLocaleString()} rows already the same. See "Proposed changes".`);
      } else {
        for (let i = 0; i < lenders.length; i += CHUNK) {
          setProgress(`Loading lenders ${i + 1}–${Math.min(i + CHUNK, lenders.length)} of ${lenders.length}…`);
          await dirApi.importRows({ lenders: lenders.slice(i, i + CHUNK), products: [] });
        }
        for (let i = 0; i < products.length; i += CHUNK) {
          setProgress(`Loading products ${i + 1}–${Math.min(i + CHUNK, products.length)} of ${products.length}…`);
          await dirApi.importRows({ lenders: [], products: products.slice(i, i + CHUNK), final: i + CHUNK >= products.length, file_name: file.name });
        }
        if (!products.length) await dirApi.importRows({ lenders: [], products: [], final: true, file_name: file.name });
        setProgress(`Loaded ${lenders.length.toLocaleString()} lenders and ${products.length.toLocaleString()} products.`);
      }
      onDone();
    } catch (e) { setProgress(e instanceof Error ? e.message : "The import failed."); }
    finally { setBusy(false); }
  };
  return (
    <div style={{ ...card, display: "grid", gap: 10, maxWidth: 640 }} data-testid="dir-import">
      <div>Choose the lender directory workbook (.xlsx with "Lenders" and "Products" sheets). Lenders are matched by lender_id, so a new version updates rows instead of duplicating them.</div>
      <input type="file" accept=".xlsx" aria-label="Lender directory workbook" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <label style={{ fontSize: 14 }}><input type="radio" checked={mode === "propose"} onChange={() => setMode("propose")} /> Propose the differences for review (recommended)</label>
      <label style={{ fontSize: 14 }}><input type="radio" checked={mode === "load"} onChange={() => setMode("load")} /> Load straight in, no review</label>
      <div><button type="button" style={btn(true)} disabled={!file || busy} onClick={run}>{busy ? "Working…" : mode === "propose" ? "Compare and propose" : "Load"}</button></div>
      {progress ? <div role="status" style={{ fontSize: 13 }}>{progress}</div> : null}
    </div>
  );
}
