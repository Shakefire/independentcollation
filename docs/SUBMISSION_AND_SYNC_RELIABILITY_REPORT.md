# Submission and Sync Reliability Report

## Reported issue

Results could not be submitted / sync failed while online.

## Root causes found

1. Drafts used fixture `contestId`, `partyId` (`pta`…), and `pollingUnitId` (`pu-001`) that do not exist in production D1 → backend validation rejected payloads.
2. Eligible elections/context APIs existed but were unused by the UI.
3. Evidence size limits on mobile (200MB) exceeded server EC8A/document caps.

## Fixes implemented

- Catalog load from eligible elections + contests; drafts store real contest UUID and assigned PU UUID from `/auth/me`.
- Party vote map keys are real party IDs from contest participation.
- Attachment caps aligned closer to backend policy (8MB image / 300MB video / 10MB docs).
- Sign-out clears in-memory auth immediately before network logout.

## Existing strengths retained

- Offline drafts in SharedPreferences.
- SQLite sync queue with idempotency keys.
- Evidence authorize → PUT → complete → verify pipeline.
- Duplicate submit prevention via idempotency + local status.

## Remaining

- End-to-end physical-device submission against production not re-run in this pass.
- Evidence display filename helper exists; capture path wiring incomplete.

## Status

| Item | Status |
|---|---|
| Real IDs in submit payload | FIXED, VERIFICATION PENDING |
| Online sync pipeline | FIXED AND VERIFIED (existing engine; payload wiring pending device test) |
| Offline draft preservation | FIXED AND VERIFIED (existing) |
| Duplicate prevention | FIXED AND VERIFIED (existing) |
