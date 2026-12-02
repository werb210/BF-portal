// BF_PORTAL_LENDER_DIRECTORY_v1 - reads one sheet of an .xlsx into objects keyed by the header row. Written here
// because read-excel-file refuses the empty inline-string cells the research workbooks contain ("Unsupported inline
// string cell value structure"). Handles shared strings, inline strings, numbers, booleans and blanks.
import { unzipSync, strFromU8 } from "fflate";

type Row = Record<string, unknown>;

const colIndex = (ref: string) => {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};
const text = (el: Element | null | undefined) => (el ? Array.from(el.getElementsByTagName("t")).map((t) => t.textContent ?? "").join("") : "");

export function sheetNames(files: Record<string, Uint8Array>): Array<{ name: string; path: string }> {
  const parse = (p: string) => new DOMParser().parseFromString(strFromU8(files[p] ?? new Uint8Array()), "application/xml");
  const wb = parse("xl/workbook.xml");
  const rels = parse("xl/_rels/workbook.xml.rels");
  const target = new Map(Array.from(rels.getElementsByTagName("Relationship")).map((r) => [r.getAttribute("Id"), r.getAttribute("Target") ?? ""]));
  return Array.from(wb.getElementsByTagName("sheet")).map((s) => {
    const t = target.get(s.getAttribute("r:id") ?? s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id")) ?? "";
    return { name: s.getAttribute("name") ?? "", path: t.startsWith("/") ? t.slice(1) : `xl/${t.replace(/^\.\//, "")}` };
  });
}

/** Rows of `sheet` as objects; throws when the sheet is not in the workbook. */
export function readSheetRows(data: Uint8Array, sheet: string): Row[] {
  const files = unzipSync(data);
  const entry = sheetNames(files).find((s) => s.name === sheet);
  if (!entry || !files[entry.path]) throw new Error(`The workbook has no "${sheet}" sheet.`);
  const shared = files["xl/sharedStrings.xml"]
    ? Array.from(new DOMParser().parseFromString(strFromU8(files["xl/sharedStrings.xml"]!), "application/xml").getElementsByTagName("si")).map((si) => text(si))
    : [];
  const doc = new DOMParser().parseFromString(strFromU8(files[entry.path]!), "application/xml");
  const grid: unknown[][] = [];
  for (const row of Array.from(doc.getElementsByTagName("row"))) {
    const cells: unknown[] = [];
    for (const c of Array.from(row.getElementsByTagName("c"))) {
      const t = c.getAttribute("t");
      const v = c.getElementsByTagName("v")[0]?.textContent ?? null;
      let value: unknown = null;
      if (t === "s") value = v === null ? null : shared[Number(v)] ?? null;
      else if (t === "inlineStr") value = text(c.getElementsByTagName("is")[0]) || null;
      else if (t === "str") value = v;
      else if (t === "b") value = v === "1";
      else if (v !== null && v !== "") value = Number.isFinite(Number(v)) ? Number(v) : v;
      if (value === "") value = null;
      cells[colIndex(c.getAttribute("r") ?? "A1")] = value;
    }
    grid.push(cells);
  }
  const head = (grid[0] ?? []).map((h) => String(h ?? "").trim());
  return grid.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? null]).filter(([h]) => h)));
}
