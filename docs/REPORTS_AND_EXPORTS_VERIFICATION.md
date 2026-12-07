# Reports and Exports Verification

Updated: 2026-12-07

## Findings

### Mobile

State/LGA/Ward reports now call `/api/v1/exports/results` via `LiveReportsPage` and write PDF/XLSX/CSV bytes to a temp path (`path_provider`). No fabricated client-side files.

### Backend exports

| Format | Implementation | Verification |
|---|---|---|
| CSV | UTF-8 with BOM (`toCsv`) | PASS — unit + HTTP |
| XLSX | OpenXML ZIP workbook (`toXlsx`) | PASS — `PK\x03\x04` signature, sheet parts, MIME, `.xlsx` disposition |
| PDF | Minimal PDF 1.4 (`toPdf`) | PASS — `%PDF-` + `%%EOF` |

SpreadsheetML has been retired (`toSpreadsheetMl` throws).

### Status

| Item | Status |
|---|---|
| Mobile exports | FIXED, VERIFICATION PENDING (device open/share not exercised) |
| Backend CSV | FIXED AND VERIFIED |
| True XLSX/PDF | FIXED AND VERIFIED |

See also `docs/REMAINING_MOBILE_INTEGRATION_COMPLETION_REPORT.md`.
