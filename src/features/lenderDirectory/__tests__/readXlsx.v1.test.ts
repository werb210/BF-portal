// BF_PORTAL_LENDER_DIRECTORY_v1 - the research workbook has empty inline-string cells that read-excel-file rejected.
import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { readSheetRows } from "../readXlsx";

// Built with this realm's Uint8Array: jsdom's TextEncoder returns a different one and fflate would read it as a folder.
const strToU8 = (s: string) => Uint8Array.from(Buffer.from(s, "utf8"));
const workbook = () => zipSync({
  "xl/workbook.xml": strToU8(`<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Lenders" sheetId="1" r:id="rId1"/><sheet name="Products" sheetId="2" r:id="rId2"/></sheets></workbook>`),
  "xl/_rels/workbook.xml.rels": strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>`),
  "xl/sharedStrings.xml": strToU8(`<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>lender_id</t></si><si><t>company</t></si><si><r><t>Big Sky </t></r><r><t>Bank</t></r></si></sst>`),
  "xl/worksheets/sheet1.xml": strToU8(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
    <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>total_assets_musd</t></is></c><c r="D1" t="inlineStr"><is><t>website</t></is></c></row>
    <row r="2"><c r="A2" t="inlineStr"><is><t>US-1</t></is></c><c r="B2" t="s"><v>2</v></c><c r="C2"><v>12.5</v></c><c r="D2" t="inlineStr"></c></row>
    <row r="3"><c r="B3" t="inlineStr"><is><t>No id</t></is></c></row>
  </sheetData></worksheet>`),
  "xl/worksheets/sheet2.xml": strToU8(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>lender_id</t></is></c></row></sheetData></worksheet>`),
});

describe("readSheetRows", () => {
  it("reads shared, inline, numeric and empty inline-string cells", () => {
    const rows = readSheetRows(workbook(), "Lenders");
    expect(rows[0]).toEqual({ lender_id: "US-1", company: "Big Sky Bank", total_assets_musd: 12.5, website: null });
    expect(rows[1]).toMatchObject({ lender_id: null, company: "No id" });
    expect(readSheetRows(workbook(), "Products")).toEqual([]);
  });
  it("says when a sheet is missing", () => {
    expect(() => readSheetRows(workbook(), "Brokers")).toThrow(/no "Brokers" sheet/);
  });
});
