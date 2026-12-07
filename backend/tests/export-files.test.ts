import { describe, expect, it } from "vitest";
import {
  buildExportBytes,
  toCsv,
  toPdf,
  toXlsx,
} from "../src/shared/export-files";

const headers = ["id", "name", "votes"];
const rows = [
  ["a1", "Alpha", 10],
  ["b2", 'Quote "mark"', 20],
  ["c3", "Comma, value", null],
];

describe("export-files", () => {
  it("builds UTF-8 CSV with BOM and escaping", () => {
    const csv = toCsv(headers, rows);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("id,name,votes");
    expect(csv).toContain('"Quote ""mark"""');
    expect(csv).toContain('"Comma, value"');
  });

  it("builds OOXML xlsx with ZIP local-file signature and worksheet parts", async () => {
    const bytes = await toXlsx("Results", headers, rows);
    expect(bytes[0]).toBe(0x50); // P
    expect(bytes[1]).toBe(0x4b); // K
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);
    const latin1 = new TextDecoder("latin1").decode(bytes);
    expect(latin1).toContain("xl/worksheets/sheet1.xml");
    expect(latin1).toContain("[Content_Types].xml");
    expect(latin1).not.toContain("urn:schemas-microsoft-com:office:spreadsheet");
  });

  it("builds a PDF with %PDF header and EOF marker", () => {
    const bytes = toPdf("Results Export", headers, rows);
    const text = new TextDecoder().decode(bytes);
    expect(text.startsWith("%PDF-1.")).toBe(true);
    expect(text).toContain("%%EOF");
    expect(text).toContain("Results Export");
    expect(text).toContain("Alpha");
  });

  it("handles empty tables for all formats", async () => {
    const csv = await buildExportBytes("csv", "Empty", headers, []);
    expect(csv.extension).toBe("csv");
    expect(new TextDecoder().decode(csv.bytes)).toContain("id,name,votes");

    const xlsx = await buildExportBytes("xlsx", "Empty", headers, []);
    expect(xlsx.extension).toBe("xlsx");
    expect(xlsx.bytes[0]).toBe(0x50);

    const pdf = await buildExportBytes("pdf", "Empty", headers, []);
    expect(pdf.extension).toBe("pdf");
    const pdfText = new TextDecoder().decode(pdf.bytes);
    expect(pdfText.startsWith("%PDF-")).toBe(true);
    expect(pdfText).toContain("no rows");
  });

  it("keeps equivalent row content across CSV, XLSX and PDF", async () => {
    const csvText = toCsv(headers, rows);
    const csvLines = csvText.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
    expect(csvLines).toHaveLength(1 + rows.length);
    expect(csvLines[0]).toBe("id,name,votes");
    expect(csvLines[1]).toContain("Alpha");
    expect(csvLines[1]).toContain("10");

    const xlsx = await toXlsx("Results", headers, rows);
    const latin1 = new TextDecoder("latin1").decode(xlsx);
    expect(latin1).toContain("xl/workbook.xml");
    expect(latin1).toContain("xl/_rels/workbook.xml.rels");
    expect(latin1).toContain("xl/styles.xml");
    expect(latin1).toContain("xl/worksheets/sheet1.xml");
    expect(latin1).toContain("Alpha");
    expect(latin1).toContain("Quote");
    expect(latin1).toContain("Comma");
    // numeric cells are written as inline numbers in sheet XML
    expect(latin1).toMatch(/<v>10<\/v>/);
    expect(latin1).toMatch(/<v>20<\/v>/);

    const pdfText = new TextDecoder().decode(toPdf("Results Export", headers, rows));
    expect(pdfText).toContain("id | name | votes");
    expect(pdfText).toContain("Alpha");
    expect(pdfText).toContain("10");
    expect(pdfText).toContain('Quote "mark"');
    expect(pdfText).toContain("Comma, value");
    expect(pdfText).toMatch(/\/Type\s*\/Page/);
    expect(pdfText).toContain("/MediaBox");
  });
});
