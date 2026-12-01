// BF_PORTAL_REPORT_PDF_v1 (Todd 2026-12-01, HubSpot parity) - "Download PDF" on the Dashboard and on every Reports tab.
// The PDF is a picture of the cards exactly as they are on screen (same numbers, charts and layout), with a title and
// the date on top, split across as many landscape pages as it needs. The libraries load only when someone presses the
// button. Web fonts are not embedded (the portal CSP blocks fetching them), so text uses the system font.
export async function exportElementToPdf(el: HTMLElement, title: string): Promise<void> {
  const [{ toPng }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
  const bg = getComputedStyle(document.body).backgroundColor || "#ffffff";
  const width = el.scrollWidth;
  const height = el.scrollHeight;
  const png = await toPng(el, { pixelRatio: 2, backgroundColor: bg, width, height, cacheBust: true, skipFonts: true });

  const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: "letter" });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 28;
  const header = 34;
  const imgW = pageW - margin * 2;
  const imgH = (height / width) * imgW;
  const usable = pageH - margin * 2 - header;
  const stamp = new Date().toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  let offset = 0;
  let page = 1;
  const pages = Math.max(1, Math.ceil(imgH / usable));
  while (offset < imgH || page === 1) {
    if (page > 1) pdf.addPage();
    // Draw the whole picture shifted up by what earlier pages showed; a white band clips it at the page bottom.
    pdf.addImage(png, "PNG", margin, margin + header - offset, imgW, imgH, undefined, "FAST");
    pdf.setFillColor(255, 255, 255);
    pdf.rect(0, 0, pageW, margin + header - 4, "F");
    pdf.rect(0, pageH - margin, pageW, margin, "F");
    pdf.setTextColor(17, 24, 39);
    pdf.setFontSize(14);
    pdf.text(title, margin, margin + 12);
    pdf.setFontSize(9);
    pdf.text(`${stamp}  ·  page ${page} of ${pages}`, pageW - margin, margin + 12, { align: "right" });
    offset += usable;
    page += 1;
    if (page > 40) break;
  }
  const safe = title.replace(/[^\w -]+/g, "").trim().replace(/\s+/g, "-") || "report";
  pdf.save(`${safe}-${new Date().toISOString().slice(0, 10)}.pdf`);
}
