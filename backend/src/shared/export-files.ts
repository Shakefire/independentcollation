/** Minimal CSV and XLSX (SpreadsheetML) builders — no external dependencies. */

export function toCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const lines = [headers.map(escapeCsv).join(",")];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsv(cell ?? "")).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

function escapeCsv(value: string | number): string {
  const text = String(value);
  if (/[",\r\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

/** Excel-compatible SpreadsheetML XML (opens in Excel as a workbook). */
export function toSpreadsheetMl(
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): Uint8Array {
  const escapeXml = (value: string) =>
    value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");

  const headerCells = headers
    .map((header) => `<Cell><Data ss:Type="String">${escapeXml(header)}</Data></Cell>`)
    .join("");
  const body = rows
    .map((row) => {
      const cells = row
        .map((cell) => {
          const text = cell == null ? "" : String(cell);
          const isNumber = typeof cell === "number" || (/^-?\d+$/.test(text) && text !== "");
          return `<Cell><Data ss:Type="${isNumber ? "Number" : "String"}">${escapeXml(text)}</Data></Cell>`;
        })
        .join("");
      return `<Row>${cells}</Row>`;
    })
    .join("");

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:html="http://www.w3.org/TR/REC-html40">
 <Worksheet ss:Name="${escapeXml(sheetName)}">
  <Table>
   <Row>${headerCells}</Row>
   ${body}
  </Table>
 </Worksheet>
</Workbook>`;

  return new TextEncoder().encode(xml);
}

export function bytesToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
