# Evidence & media (Phase 7)

Private R2 evidence storage for result submissions. Mobile UI and Super Admin UI are out of scope.

## Architecture (control plane vs data plane)

```text
Flutter / clients
  │  auth + session APIs only
  ▼
Cloudflare Worker (control plane)
  authorization · jurisdiction · quotas · upload sessions
  presigned URLs · multipart finalize · audit · enqueue verify
  │
  ├── D1  (sessions, evidence metadata, verification outbox, audit)
  ├── Queue EVIDENCE_VERIFY_QUEUE  → verification consumers
  └── signs short-lived URLs for ──┐
                                   ▼
                         Private R2 bucket
                    (client uploads bytes directly)
```

**File bytes never pass through the API Worker.** Clients upload directly to R2 with short-lived, object-scoped presigned URLs generated from an R2 S3 API token stored only as Worker secrets.

## Categories

| Type | Required | Formats | Max size | Transfer |
| --- | --- | --- | --- | --- |
| `EC8A_IMAGE` | Yes | JPEG, PNG, WebP | 8 MiB | Presigned single PUT |
| `DECLARATION_VIDEO` | Yes | MP4, MOV | 300 MiB | Presigned multipart |
| `SUPPORTING_DOCUMENT` | No | PDF, JPEG, PNG | 10 MiB | Presigned single PUT |

Magic-byte sniffing gates completion. Full SHA-256 runs asynchronously in a verification Worker/queue consumer. Client checksums are optional transfer hints, never sole proof. Video **duration is not enforced**.

### Suggested client settings

| Setting | Initial value |
| --- | --- |
| Video part size | 8 MiB |
| Concurrent parts per video | 3 |
| Concurrent files per officer | 2 |
| Upload retry | Exponential backoff with jitter |
| Resume | Persist multipart upload id, part numbers, ETags locally |

## Upload lifecycle

1. PUO submits result (Phase 6) → `evidence_status = PENDING`.
2. `POST /api/v1/evidence/uploads` → evidence row + session; returns `presignedPutUrl` (DIRECT) or multipart id.
3. For videos: `POST /uploads/:id/parts` with `{ partNumbers }` → batch of signed part URLs (no D1 write per part).
4. Client uploads bytes **directly to R2**.
5. `POST /uploads/:id/complete` → Worker finalizes multipart (if needed), checks object existence/size/signature, sets `VERIFYING`, writes durable verification job, enqueues queue.
6. Verification consumer streams object, computes SHA-256, sets `VERIFIED` or `FAILED`.
7. When both mandatory types are verified → submission `evidence_status = COMPLETE`.

## Secrets / bindings

| Name | Purpose |
| --- | --- |
| `EVIDENCE_BUCKET` | R2 binding (finalize, head, verify stream, cleanup) |
| `EVIDENCE_VERIFY_QUEUE` | Queue producer/consumer for async verification |
| `R2_ACCOUNT_ID` | Account id for S3 endpoint |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | S3 API token (bucket-scoped) |
| `R2_BUCKET_NAME` | Evidence bucket name |
| `R2_S3_ENDPOINT` | Optional local S3 endpoint override |

`ENVIRONMENT=test` always uses binding simulation (`PUT /uploads/:id/simulate-binding`) so Vitest stays off remote R2 even when `.dev.vars` has S3 credentials. Local (non-prod) without credentials also simulates; with credentials, clients use real presigned URLs.

## Access control

| Actor | Upload | View / download authz | Reject / delete verified |
| --- | --- | --- | --- |
| PUO (own submission) | Yes | Yes | No |
| Other PUO | No | No | No |
| STATE / LGA / WARD admin | No | Yes (jurisdiction) | No |
| Super Admin | No | Yes | Yes (soft delete; R2 retained) |

Downloads: prefer short-lived presigned GET URLs. No public bucket.

## API (`/api/v1/evidence`)

| Method | Path | Who |
| --- | --- | --- |
| GET | `/requirements` | Authenticated |
| POST | `/uploads` | PUO |
| POST | `/uploads/:id/parts` | PUO + upload token |
| POST | `/uploads/:id/complete` | PUO + upload token |
| POST | `/uploads/:id/abort` | PUO + upload token |
| GET | `/submissions/:submissionId` | Authorized |
| GET | `/:evidenceId` | Authorized |
| GET | `/:evidenceId/download` | Authorized → presigned GET (or local stream) |
| POST | `/:evidenceId/reject` | Super Admin |
| POST | `/:evidenceId/delete` | Super Admin |
| POST | `/ops/cleanup` | Super Admin |

Removed: Worker-proxied `PUT …/content` and `PUT …/parts/:n` body uploads.

## Concurrency design notes

- Upload traffic scales with R2 + client networks, not Worker request body limits.
- D1 holds session/metadata only — no per-part DB writes.
- Verification bursts absorb into Cloudflare Queues (plan around consumer concurrency limits).
- Cleanup/sweeper requeues durable `PENDING` verification jobs if a queue send failed.

## Load-test acceptance targets

These are **engineering load-test goals**, not Cloudflare platform guarantees.

| Metric | Target (`full`) | Smoke default |
| --- | --- | --- |
| Simultaneous active upload sessions | 10,000 | 100 |
| Concurrent officers | 10,000 | 100 |
| Concurrent file transfers | 30,000 | 300 |
| Maximum video size | 300 MiB | Authorize rejects `300 MiB + 1` |
| Accepted corrupted files | ≤ 2 | Inject ≥20 checksum-mismatched completes |

Scenario shape (matches client hints): each officer ≈ 1 image DIRECT PUT + ~2 concurrent video/supporting transfers → ~3 transfers/officer.

Profiles:

| Profile | Command | Notes |
| --- | --- | --- |
| `smoke` | `pnpm test:load-evidence` | Dev dry-run only (100/100/300) |
| `full` | `LOAD_CONFIRM=YES pnpm test:load-evidence:full` | **Acceptance:** 10k sessions, 10k officers, 30k transfers, exact 300 MiB PUT proof, ≤2 corrupted accepts |

Local note: set `R2_FORCE_BINDING_SIMULATION=1` in `.dev.vars` so Worker authorize/complete stay on the Miniflare R2 binding (remote bucket binding needs `wrangler` API login). The harness still measures real concurrent PUTs to `erms-local-evidence` via S3 credentials.

Reports land in `backend/.load-reports/` (gitignored).

## Production actions (approval required)

- Create bucket-scoped R2 API token; set secrets on the Worker.
- Create `erms-production-evidence-verify` queue; uncomment production queue bindings; deploy.
- Enable cleanup cron only with approval.
- Run `full` load profile before go-live (costly; explicit confirm required).

## Known limitations

- Video duration not verified.
- Mobile UI not wired.
- Production queue/cron/secrets not activated in this phase.
- Smoke uses small stub objects for transfer concurrency; 300 MiB is enforced at authorize time.
