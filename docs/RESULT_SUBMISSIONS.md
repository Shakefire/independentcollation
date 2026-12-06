# Result submissions (Phase 6)

Backend result submission engine for Polling Unit Officers. Mobile UI, Super Admin UI, evidence storage (Phase 7), and offline sync (Phase 8) are out of scope.

## Workflow

1. PUO authenticates (active account, role `POLLING_UNIT_OFFICER`, assigned polling unit).
2. Lists eligible `OPEN` elections / contests for that polling unit.
3. Loads submission context (parties from `contest_parties`, geography from DB).
4. Submits voter statistics + explicit party votes + idempotency key.
5. Server validates, calculates totals, persists atomically, returns receipt.

There is no approval queue. Successful submissions are immediately `SUBMITTED` but **not** published.

## EC8A-inspired fields

| Field | Notes |
| --- | --- |
| registeredVoters | Integer ≥ 0 |
| accreditedVoters | ≤ registeredVoters |
| ballotPapersIssued | ≤ registeredVoters |
| unusedBallotPapers | ≤ ballotPapersIssued |
| spoiltBallotPapers | ≤ ballotPapersIssued |
| rejectedBallots | ≤ ballotPapersIssued |
| partyVotes[] | Explicit integer per configured contest party (including zero) |

**Server totals (authoritative):**

- `totalValidVotes` = sum of party votes
- `totalVotesCast` = totalValidVotes + rejectedBallots

Client-supplied calculated totals are ignored. The equality `issued = unused + spoilt + valid + rejected` is **not** enforced as a hard rule (mobile treats it as a soft warning; official procedure is not invented here).

## Eligibility

- Election status must be `OPEN`.
- Contest must belong to the election.
- Polling unit must sit inside election coverage **and** contest coverage (empty contest coverage inherits election coverage).
- Participating parties come only from `contest_parties` (deactivated registry parties remain valid for historical participation).
- Polling unit is taken from the authenticated user — never from a client-supplied PU id.

## Immutability

After confirmation, the PUO cannot edit, delete, or overwrite the result. Duplicate active submissions for the same election + contest + polling unit are rejected (`RESULT_ALREADY_SUBMITTED`).

Super Admin may:

- `POST /results/:id/correct` — mandatory reason; history snapshot of previous/next values; status `CORRECTED`
- `POST /results/:id/delete` — soft delete to `DELETED` (frees the active unique slot); mandatory reason

## Idempotency

`idempotencyKey` (per actor) + request hash:

- Same key + same payload → original receipt (201)
- Same key + different payload → `IDEMPOTENCY_KEY_REUSED` (409)
- Concurrent duplicates protected by partial unique index on `(election_id, contest_id, polling_unit_id)` where status is `SUBMITTED`/`CORRECTED`

## Evidence integration (Phase 7)

Required evidence: EC8A sheet image + declaration video (supporting docs optional). Results may be **received** (`SUBMITTED`) before evidence is attached; `evidence_status` stays `PENDING` until both mandatory categories are verified. Receipts expose `evidenceRequired`, `evidenceVerified`, `evidenceStatus`, and `evidenceCompletedAt`. Client URLs are never accepted as proof. See `docs/EVIDENCE_MEDIA.md`.

## API (`/api/v1/results`)

| Method | Path | Who |
| --- | --- | --- |
| GET | `/eligible-elections` | PUO |
| GET | `/elections/:electionId/contests` | PUO |
| GET | `/elections/:electionId/contests/:contestId/context` | PUO |
| POST | `/` | PUO |
| GET | `/my-submissions` | PUO |
| GET | `/:submissionId` | PUO (own) or Super Admin |
| POST | `/:submissionId/correct` | Super Admin |
| POST | `/:submissionId/delete` | Super Admin |

## Error codes

| Code | Meaning |
| --- | --- |
| `ELECTION_NOT_OPEN` | Draft/closed election |
| `RESULT_VALIDATION_ERROR` | Stats/party validation |
| `RESULT_ALREADY_SUBMITTED` | Duplicate active submission |
| `IDEMPOTENCY_KEY_REUSED` | Key reused with different body |
| `FORBIDDEN` / `JURISDICTION_REQUIRED` | Role/PU scope |
| `WRITE_FAILED` | Atomic persist failure |

## Audit

`result.submitted`, `result.submission_conflict`, `result.corrected`, `result.deleted` via `recordAuditEvent`. Durable snapshots also live in `result_submission_history`.

## Migration

`0009_result_submissions.sql` — `result_submissions`, `result_party_votes`, `result_submission_history`, `result_submission_idempotency`. FKs to elections/contests/parties/geography/users use `ON DELETE RESTRICT` (except party vote rows cascade with submission delete of config children only via submission cascade of party vote lines).

## Known limitations

- Evidence not enforced server-side until Phase 7.
- No public publication or collation.
- No mobile UI wiring.
- Local drafts remain on-device only.
