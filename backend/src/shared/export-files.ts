/** CSV, OpenXML XLSX, and minimal PDF builders — no external dependencies. */

export type TableCell = string | number | null | undefined;
export type TableRows = Array<Array<TableCell>>;

export function toCsv(headers: string[], rows: TableRows): string {
  const lines = [headers.map(escapeCsv).join(",")];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsv(cell ?? "")).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

function escapeCsv(value: string | number): string {
  const text = String(value);
  if (/[",\r\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function bytesToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

const XLSX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const PDF_CONTENT_TYPE = "application/pdf";
const CSV_CONTENT_TYPE = "text/csv; charset=utf-8";

export const ExportMime = {
  csv: CSV_CONTENT_TYPE,
  xlsx: XLSX_CONTENT_TYPE,
  pdf: PDF_CONTENT_TYPE,
} as const;

export type ExportFormat = keyof typeof ExportMime;

/** Build a valid OOXML `.xlsx` workbook (ZIP + worksheet XML). */
export async function toXlsx(
  sheetName: string,
  headers: string[],
  rows: TableRows,
): Promise<Uint8Array> {
  const safeName = sanitizeSheetName(sheetName);
  const sheetXml = buildSheetXml(headers, rows);
  const shared: Record<string, Uint8Array> = {
    "[Content_Types].xml": encodeUtf8(CONTENT_TYPES_XML),
    "_rels/.rels": encodeUtf8(RELS_XML),
    "xl/workbook.xml": encodeUtf8(workbookXml(safeName)),
    "xl/_rels/workbook.xml.rels": encodeUtf8(WORKBOOK_RELS_XML),
    "xl/styles.xml": encodeUtf8(STYLES_XML),
    "xl/worksheets/sheet1.xml": encodeUtf8(sheetXml),
  };
  return zipStore(shared);
}

/** Minimal single-page PDF table report. */
export function toPdf(
  title: string,
  headers: string[],
  rows: TableRows,
): Uint8Array {
  const lines: string[] = [title, ""];
  lines.push(headers.join(" | "));
  lines.push("-".repeat(Math.min(100, headers.join(" | ").length)));
  if (rows.length === 0) {
    lines.push("(no rows)");
  } else {
    for (const row of rows.slice(0, 500)) {
      lines.push(row.map((c) => (c == null ? "" : String(c))).join(" | "));
    }
    if (rows.length > 500) {
      lines.push(`… ${rows.length - 500} additional rows omitted`);
    }
  }
  return buildSimplePdf(lines);
}

export async function buildExportBytes(
  format: ExportFormat,
  sheetOrTitle: string,
  headers: string[],
  rows: TableRows,
): Promise<{ bytes: Uint8Array; contentType: string; extension: string }> {
  if (format === "csv") {
    return {
      bytes: encodeUtf8(toCsv(headers, rows)),
      contentType: ExportMime.csv,
      extension: "csv",
    };
  }
  if (format === "pdf") {
    return {
      bytes: toPdf(sheetOrTitle, headers, rows),
      contentType: ExportMime.pdf,
      extension: "pdf",
    };
  }
  return {
    bytes: await toXlsx(sheetOrTitle, headers, rows),
    contentType: ExportMime.xlsx,
    extension: "xlsx",
  };
}

/** @deprecated SpreadsheetML is not a valid XLSX; kept only for emergency rollback. */
export function toSpreadsheetMl(
  sheetName: string,
  headers: string[],
  rows: TableRows,
): Uint8Array {
  throw new Error(
    "toSpreadsheetMl is retired. Use toXlsx() for OpenXML workbooks.",
  );
}

function sanitizeSheetName(name: string): string {
  const cleaned = name.replace(/[\\/*?:[\]]/g, "-").trim() || "Sheet1";
  return cleaned.length > 31 ? cleaned.slice(0, 31) : cleaned;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function colName(index: number): string {
  let n = index;
  let name = "";
  while (n >= 0) {
    name = String.fromCharCode((n % 26) + 65) + name;
    n = Math.floor(n / 26) - 1;
  }
  return name;
}

function cellXml(col: number, row: number, value: TableCell): string {
  const ref = `${colName(col)}${row}`;
  if (value == null || value === "") {
    return `<c r="${ref}"/>`;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return `<c r="${ref}" t="n"><v>${value}</v></c>`;
  }
  const text = String(value);
  if (/^-?\d+(\.\d+)?$/.test(text) && text.length < 16) {
    return `<c r="${ref}" t="n"><v>${text}</v></c>`;
  }
  return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(text)}</t></is></c>`;
}

function buildSheetXml(headers: string[], rows: TableRows): string {
  const sheetRows: string[] = [];
  sheetRows.push(
    `<row r="1">${headers.map((h, i) => cellXml(i, 1, h)).join("")}</row>`,
  );
  rows.forEach((row, idx) => {
    const r = idx + 2;
    sheetRows.push(
      `<row r="${r}">${row.map((cell, i) => cellXml(i, r, cell)).join("")}</row>`,
    );
  });
  const lastCol = colName(Math.max(headers.length, 1) - 1);
  const lastRow = Math.max(1, rows.length + 1);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <dimension ref="A1:${lastCol}${lastRow}"/>
  <sheetData>
    ${sheetRows.join("\n    ")}
  </sheetData>
</worksheet>`;
}

function workbookXml(sheetName: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
 xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;
}

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

const RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

const WORKBOOK_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>
  <fills count="1"><fill><patternFill patternType="none"/></fill></fills>
  <borders count="1"><border/></borders>
  <cellStyleXfs count="1"><xf/></cellStyleXfs>
  <cellXfs count="1"><xf/></cellXfs>
</styleSheet>`;

function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** Store-method ZIP (no compression) — valid for OOXML consumers. */
function zipStore(files: Record<string, Uint8Array>): Uint8Array {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const [name, data] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const crc = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    locals.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centrals.push(central);

    offset += local.length;
  }

  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, centrals.length, true);
  ev.setUint16(10, centrals.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const total =
    locals.reduce((sum, part) => sum + part.length, 0) + centralSize + end.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const part of locals) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centrals) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(end, cursor);
  return out;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildSimplePdf(lines: string[]): Uint8Array {
  const safeLines = lines.map((line) =>
    line.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)"),
  );
  const contentParts = ["BT", "/F1 10 Tf", "40 800 Td", "12 TL"];
  for (let i = 0; i < safeLines.length; i++) {
    if (i === 0) {
      contentParts.push(`(${safeLines[i]}) Tj`);
    } else {
      contentParts.push("T*");
      contentParts.push(`(${safeLines[i]}) Tj`);
    }
  }
  contentParts.push("ET");
  const stream = contentParts.join("\n");
  const objects: string[] = [];
  objects.push("1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n");
  objects.push("2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n");
  objects.push(
    "3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>endobj\n",
  );
  objects.push(
    `4 0 obj<< /Length ${stream.length} >>stream\n${stream}\nendstream\nendobj\n`,
  );
  objects.push("5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj\n");

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  pdf += `startxref\n${xrefStart}\n%%EOF\n`;
  return encodeUtf8(pdf);
}
