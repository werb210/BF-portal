// BF_PORTAL_REPORT_PDF_v1 (Todd 2026-12-01, HubSpot parity) - "Download PDF" on the Dashboard and on every Reports tab.
// The PDF is a picture of the cards exactly as they are on screen (same numbers, charts and layout), with a title, the
// date and page numbers on top, split across as many landscape Letter pages as it needs. The picture library loads only
// when someone presses the button. Web fonts are not embedded (the portal CSP blocks fetching them), so text in the
// picture uses the system font. The PDF itself is written here (JPEG pages + a Helvetica header): a PDF library made
// the iOS build run out of memory.

const PAGE_W = 792; // Letter landscape, points
const PAGE_H = 612;
const MARGIN = 28;
const HEADER = 34;

/** Text for a PDF string: Latin-1 only, with ( ) \ escaped. */
export function pdfText(s: string): string {
  return s.replace(/[^\x20-\x7e\xa0-\xff]/g, "-").replace(/[\\()]/g, (c) => `\\${c}`);
}

export type PageImage = { jpeg: Uint8Array; width: number; height: number; drawW: number; drawH: number };

const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);

/** A PDF with one JPEG per page and a header line. Exported for the test. */
export function buildPdf(pages: PageImage[], title: string, stamp: string): Uint8Array {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const push = (b: Uint8Array | string) => { const u = typeof b === "string" ? latin1(b) : b; chunks.push(u); size += u.length; };
  const obj = (n: number, body: string | (() => void)) => {
    offsets[n] = size;
    push(`${n} 0 obj\n`);
    if (typeof body === "string") push(body); else body();
    push("\nendobj\n");
  };
  push("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  const n = pages.length;
  // 1 catalog, 2 page tree, 3 font, then per page: page, content, image.
  const pageIds = pages.map((_, i) => 4 + i * 3);
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>`);
  obj(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  pages.forEach((p, i) => {
    const pid = pageIds[i]!;
    const top = PAGE_H - MARGIN - HEADER;
    const content = latin1(
      `q ${p.drawW.toFixed(2)} 0 0 ${p.drawH.toFixed(2)} ${MARGIN} ${(top - p.drawH).toFixed(2)} cm /Im${i} Do Q\n` +
      `BT /F1 14 Tf 0.07 0.09 0.15 rg ${MARGIN} ${PAGE_H - MARGIN - 12} Td (${pdfText(title)}) Tj ET\n` +
      `BT /F1 9 Tf 0.42 0.45 0.5 rg ${PAGE_W - MARGIN - 200} ${PAGE_H - MARGIN - 12} Td (${pdfText(`${stamp} - page ${i + 1} of ${n}`)}) Tj ET\n`,
    );
    obj(pid, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R >> /XObject << /Im${i} ${pid + 2} 0 R >> >> /Contents ${pid + 1} 0 R >>`);
    obj(pid + 1, () => { push(`<< /Length ${content.length} >>\nstream\n`); push(content); push("\nendstream"); });
    obj(pid + 2, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      push(p.jpeg);
      push("\nendstream");
    });
  });
  const total = 4 + n * 3;
  const xref = size;
  let table = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let k = 1; k < total; k++) table += `${String(offsets[k] ?? 0).padStart(10, "0")} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

async function canvasJpeg(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) throw new Error("jpeg_failed");
  return new Uint8Array(await blob.arrayBuffer());
}

/** Where to end each page: the lowest point at or above the page's limit that cuts through no card, so a card is never
 * split unless it is taller than a page. Exported for the test. */
export function pageCuts(total: number, perPage: number, cards: Array<{ top: number; bottom: number }>): number[] {
  const cuts: number[] = [];
  let y = 0;
  while (y < total && cuts.length < 40) {
    const limit = Math.min(total, y + perPage);
    let cut = limit;
    if (limit < total) {
      const safe = (c: number) => !cards.some((k) => k.top < c && k.bottom > c);
      const candidates = [limit, ...cards.map((k) => k.top), ...cards.map((k) => k.bottom)]
        .filter((c) => c > y + perPage * 0.25 && c <= limit && safe(c))
        .sort((a, b) => b - a);
      cut = candidates[0] ?? limit;
    }
    cuts.push(cut);
    y = cut;
  }
  return cuts;
}

export async function exportElementToPdf(el: HTMLElement, title: string): Promise<void> {
  const { toCanvas } = await import("html-to-image");
  // White paper whatever the screen theme: the space between cards would otherwise print as the page background.
  const bg = "#ffffff";
  const ratio = 2;
  const full = await toCanvas(el, { pixelRatio: ratio, backgroundColor: bg, width: el.scrollWidth, height: el.scrollHeight, cacheBust: true, skipFonts: true });
  const drawW = PAGE_W - MARGIN * 2;
  const usableH = PAGE_H - MARGIN * 2 - HEADER;
  const scale = drawW / full.width; // points per canvas pixel
  const perPage = Math.max(1, Math.floor(usableH / scale));
  const box = el.getBoundingClientRect();
  const cards = Array.from(el.children).map((c) => {
    const r = (c as HTMLElement).getBoundingClientRect();
    return { top: Math.round((r.top - box.top) * ratio), bottom: Math.round((r.bottom - box.top) * ratio) };
  });
  const pages: PageImage[] = [];
  let y = 0;
  for (const cut of pageCuts(full.height, perPage, cards)) {
    const h = Math.max(1, cut - y);
    const c = document.createElement("canvas");
    c.width = full.width; c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("canvas_unavailable");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(full, 0, y, full.width, h, 0, 0, full.width, h);
    pages.push({ jpeg: await canvasJpeg(c), width: c.width, height: h, drawW, drawH: h * scale });
    y = cut;
  }
  const stamp = new Date().toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const bytes = buildPdf(pages, title, stamp);
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" }));
  const a = document.createElement("a");
  const safe = title.replace(/[^\w -]+/g, "").trim().replace(/\s+/g, "-") || "report";
  a.href = url; a.download = `${safe}-${new Date().toISOString().slice(0, 10)}.pdf`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
