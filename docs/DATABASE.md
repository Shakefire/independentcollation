# Database

ERMS uses one Cloudflare D1 database per environment.

| Environment | Wrangler DB name | Binding |
| --- | --- | --- |
| Local / Vitest | `erms-local-db` | `DB` |
| Production | `erms-production-db` | `DB` |

Drizzle models live in `backend/src/db/schema.ts`. Wrangler applies hand-authored SQL under `backend/migrations/`. Drizzle does not apply migrations by itself.

## Migrations

| File | Purpose |
| --- | --- |
| `0001_auth.sql` | users, user_roles, sessions |
| `0002_rename_polling_unit_officer.sql` | Role rename |
| `0003_geography_users_exports.sql` | Geography tables, expanded users, audit, user exports |
| `0004_auth_phase1.sql` | Password reset, login attempts, deleted status |
| `0005_clear_fixture_geography.sql` | Remove illustrative geography fixtures |
| `0006_political_parties.sql` | Central political party registry |
| `0007_elections.sql` | Elections, coverage items, contests, contest coverage, contest parties |
| `0008_user_admin.sql` | User list indexes + `login_id_counters` for generated login IDs |
| `0009_result_submissions.sql` | Result submissions, party votes, history, idempotency |
| `0010_evidence_media.sql` | Evidence completeness columns, `submission_evidence`, upload sessions, cleanup runs |
| `0011_evidence_presign_verify.sql` | Durable `evidence_verification_jobs` outbox for async integrity checks |

National geography rows are loaded with `pnpm db:import-geography`, not migration INSERTs. See `docs/GEOGRAPHY.md`.

## Core tables

### users / user_roles / sessions / login_id_counters

Authentication and authorization. Email or login-id login; PBKDF2-SHA256 password hashes; hashed session tokens only. Jurisdiction columns on `users`. `login_id_counters` allocates sequential login IDs for admin-created accounts. See `docs/USERS.md`.

Roles: `SUPER_ADMIN`, `STATE_ADMIN`, `LGA_ADMIN`, `WARD_SUPERVISOR`, `POLLING_UNIT_OFFICER`.

### Geography

`geo_states`, `geo_lgas`, `geo_wards`, `geo_polling_units` — INEC-coded hierarchy. See `docs/GEOGRAPHY.md`.

### audit_events

Append-only administrative and auth audit trail (`recordAuditEvent`).

### user_exports / user_export_secrets

Credential export jobs (Super Admin).

### political_parties

Central party registry. Stable UUID ids; case/whitespace-normalized unique name and acronym; optional logo metadata pointing at R2 keys under `party-logos/`. Status `ACTIVE` | `INACTIVE`. See `docs/POLITICAL_PARTIES.md`.

### elections / election_coverage_items / election_contests / contest_coverage_items / contest_parties

Election lifecycle (`DRAFT` | `OPEN` | `CLOSED`), hierarchical coverage, contests with explicit contest coverage, and party participation links. Constituency is text-only until a registry exists. Election-owned config cascades on draft delete; `contest_parties.party_id` does not cascade. See `docs/ELECTIONS.md`.

### result_submissions / result_party_votes / result_submission_history / result_submission_idempotency

Server-confirmed PUO results with EC8A-inspired voter statistics, party vote lines, correction history, and idempotency keys. `evidence_status` (`PENDING` | `COMPLETE`) tracks mandatory evidence without changing result `SUBMITTED` semantics. FKs to elections/contests/parties/geography use `ON DELETE RESTRICT`. See `docs/RESULT_SUBMISSIONS.md`.

### submission_evidence / evidence_upload_sessions / evidence_cleanup_runs / evidence_verification_jobs

Private R2 evidence metadata, upload authorization sessions, cleanup logs, and async verification outbox. Object bytes live in R2 under `evidence/…` via client→R2 presigned transfers. See `docs/EVIDENCE_MEDIA.md`.

## Local migration

```bash
cd backend
pnpm db:migrate:local
```

## Mobile local SQLite (Phase 8)

The Flutter field app uses a separate on-device SQLite database (`field.db`, schema version 2):

| Table | Purpose |
| --- | --- |
| `local_meta` | Schema version metadata |
| `local_submissions` | Offline result drafts, idempotency keys, server receipts |
| `local_evidence` | Evidence file metadata, multipart resume state (no media bytes) |
| `sync_operations` | Durable sync queue with retry scheduling |

Media files stay on disk. Auth/upload tokens stay in secure storage. See `docs/OFFLINE_SYNC.md`.

## Production

Do not run remote migrations until explicitly authorized:

```bash
# blocked by package script until approval
pnpm db:migrate:production
```
