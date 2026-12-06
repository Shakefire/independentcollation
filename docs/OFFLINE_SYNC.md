# Offline synchronization (Phase 8)

## Purpose

Polling Unit Officers can prepare results and evidence offline, then deliver them safely when connectivity returns. Delivery uses Phase 6 result submission (idempotent) and Phase 7 client→R2 evidence uploads. The application never invents server submission IDs or marks work complete before backend confirmation.

## Dependency assessment (pre-implementation)

| Dependency | Status |
|---|---|
| Phase 6 results API + idempotency | Present (`POST /api/v1/results`) |
| Phase 7 evidence control plane + R2 | Present (authorize / parts / complete / verify) |
| Flutter app shell | Present (`apps/mobile`) |
| Secure token storage | Present |
| Token refresh client | Added in Phase 8 |
| SQLite durable queue | Added in Phase 8 (schema v2) |
| Connectivity + lifecycle hooks | Added in Phase 8 |
| Competing upload/submission systems | Not introduced — integrates existing APIs only |

## Local data model (SQLite v2)

Tables:

- `local_submissions` — draft/confirmed work, payload hash, stable idempotency key, server receipt fields
- `local_evidence` — file path, size, checksum, upload session id, multipart upload id, completed parts/ETags (no media bytes, no signed URLs, no auth tokens)
- `sync_operations` — durable queue with attempt count, next retry, state

Upload tokens and session tokens are stored only in secure storage (`UploadTokenVault` / `SessionRepository`), never in SQLite.

Media files remain in application-managed filesystem paths referenced by SQLite.

## Synchronization workflow

1. Officer edits and validates a local draft.
2. Confirm generates/persists a stable UUID idempotency key **before** any network call.
3. Result payload + hash + evidence metadata are written transactionally.
4. Sync engine obtains a valid access token (serialized refresh).
5. Submits via Phase 6 with the same idempotency key on every retry.
6. Persists the server receipt (`server_submission_id`, reference).
7. Uploads evidence via Phase 7 (direct PUT or multipart) to R2 — not through the Worker.
8. Completes upload sessions and polls verification.
9. Marks **Submission complete** only when required evidence is verified / evidence-complete.

Result values are never rewritten during sync.

## Idempotency

- One idempotency key per confirmed local submission.
- Timeouts reuse the same key and payload hash.
- Same key + different payload → permanent conflict.
- HTTP 409 / existing submission → fetch authoritative context/receipt; never create a duplicate.

## Evidence resume

- Direct files: re-authorize when a presigned URL expires.
- Videos: persist multipart upload id + completed `{partNumber, etag}`; retry only missing parts with bounded concurrency.
- Local integrity: existence, size, and SHA-256 checked before upload.
- R2 PUT success ≠ verified. Completion requires backend verification status.

## Retry policy

- Transient (network, 408/429/5xx): exponential backoff with full jitter (base 2s, cap 5 minutes).
- Permanent (validation, election closed, idempotency conflict, rejected evidence): stop auto-retry; show Needs attention / Submission blocked.
- Auth failure: pause sync until the officer re-authenticates; not treated as a media failure.

## Concurrency

Conservative defaults:

- 1 concurrent result submission
- 2 concurrent evidence uploads
- 2 concurrent multipart parts

Single scheduler (`SyncEngine`) prevents duplicate foreground/background ticks via an in-flight guard. Connectivity and `AppLifecycleState.resumed` trigger `tick()` without unbounded fan-out.

## User-visible states

| Internal | Customer wording |
|---|---|
| draft | Saved on this device |
| waitingForInternet | Waiting for internet |
| sendingResult | Sending result |
| resultAccepted / uploadingEvidence | Result received by server / Uploading evidence |
| verifyingEvidence | Verifying evidence |
| complete | Submission complete |
| needsAttention | Needs attention |
| blocked | Submission blocked |
| failed | Synchronization failed |

Progress never shows 100% complete before verification confirms.

## Local retention

Local rows and files are retained until:

1. Backend confirmed the result,
2. Required evidence is verified,
3. Receipt/status persisted,
4. Retention policy allows cleanup (cleanup is conservative; pending ops block deletion).

Logout does not wipe drafts or media.

## Android background limits

The engine continues work while the app is foregrounded and recovers on next launch / resume. Uninterrupted background uploads are **not** guaranteed under OEM battery restrictions. No unnecessary permissions are requested for speculative background work.

## Operational monitoring

Track: pending operation counts, auth-pause events, verification timeouts, permanent failure codes, multipart resume rates, and generator/device resource pressure during large video uploads.

## Non-goals

No BVAS, no approval queue, no PUO edits to confirmed results, no public R2 objects, no Worker byte proxy, no Redis/Kafka, no production deploy/migrate/commit in this phase.
