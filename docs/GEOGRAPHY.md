# Geography data

National electoral geography is sourced from INEC CVR polling-unit data, not from the small fixture rows that shipped in migration `0003`.

## Source

| Item | Value |
| --- | --- |
| Dataset | [saidiadegoke/nigeria-inec-geo](https://github.com/saidiadegoke/nigeria-inec-geo) |
| Upstream | https://cvr.inecnigeria.org/pu |
| Scraped at | 2026-08-10 |
| Counts | 37 states, 774 LGAs, 8,809 wards, 176,846 polling units |
| Local copy | `backend/data/geography/source/` |

Bauchi state cross-check against `BAUCHI edit_091236.xlsx` (ALL PUs sheet): **5,423 / 5,423** DELIM codes match the INEC dataset exactly (20 LGAs, 212 wards). Excel PU names often prepend the location (`UNGUWAR AJIYA I - …`); INEC names are the shorter official PU name. Codes are the source of truth.

## ID and code scheme

INEC full code `SS/LL/WW/PPP` (also written `SS-LL-WW-PPP`):

| Level | Row id | `code` column |
| --- | --- | --- |
| State | `st-{SS}` | `{SS}` (e.g. `05`) |
| LGA | `lga-{SS}-{LL}` | `{LL}` |
| Ward | `ward-{SS}-{LL}-{WW}` | `{WW}` |
| Polling unit | `pu-{SS}-{LL}-{WW}-{PPP}` | `{PPP}` |

Examples: Bauchi `st-05`, Katagum `lga-05-12`, Madara ward `ward-05-12-04`, first PU `pu-05-12-04-001`.

`region_id` on states uses geopolitical zones: `north-central`, `north-east`, `north-west`, `south-east`, `south-south`, `south-west`.

## Local load

Do **not** put the full register in SQL migrations (Vitest applies every migration). Clear fixtures, then import:

```bash
cd backend
pnpm db:migrate:local          # applies 0005 clear + prior migrations
pnpm db:import-geography       # generates SQL + writes into local D1 sqlite
```

Dry-run SQL generation only:

```bash
pnpm db:generate-geography-sql
```

Output lands in `backend/data/geography/generated/` (gitignored).

Remote / production import is refused by the script until explicitly approved later.

## Super Admin edits

Schema and read APIs already support geography. Super Admin add/edit of geography is deferred; seed the complete national set first, then add write endpoints.

## Tests

Isolated Vitest D1 runs migrations only (empty geography after `0005`). Tests that need hierarchy insert their own INEC-shaped rows (see `user-exports.test.ts`, `phase1-authz.test.ts`).
