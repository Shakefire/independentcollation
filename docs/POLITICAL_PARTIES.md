# Political parties management

Central party registry for ERMS. Parties are reusable across elections and contests. Results and contest assignments must store the stable party `id` (UUID), never the display name or acronym.

## Status

Backend Phase 3 implemented locally. Frontend wiring remains out of scope. Election Management (Phase 4) populates participation history from contest assignments.

## Data model

Table: `political_parties` (migration `0006_political_parties.sql`)

| Column | Notes |
| --- | --- |
| `id` | UUID primary key (stable) |
| `name` / `name_normalized` | Display name; uniqueness on normalized (trim, collapse whitespace, lower-case) |
| `acronym` / `acronym_normalized` | Display acronym; uniqueness on normalized (trim, strip spaces, lower-case) |
| `description` | Optional |
| `status` | `ACTIVE` or `INACTIVE` |
| `logo_*` | R2 object key + content type, byte size, etag, uploaded_at |
| `created_by_user_id` / `updated_by_user_id` | Admin actors |
| `created_at` / `updated_at` | ISO timestamps |

Hard delete is not supported. Deactivate instead so historical result rows that reference the party id remain valid.

## Authorization

| Action | Who |
| --- | --- |
| List, search, detail, logo download, participation history | Any authenticated role |
| Create, update, activate, deactivate, logo upload | `SUPER_ADMIN` only |

Enforced server-side via `authentication` + `requireRoles("SUPER_ADMIN")` on mutation routes.

## API (`/api/v1/parties`)

Envelope: `{ success, data|error, meta.requestId }`.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/parties` | Paginated list (`search`, `status=ACTIVE\|INACTIVE\|all`, `page`, `pageSize` ≤ 100) |
| `GET` | `/parties/:id` | Detail |
| `GET` | `/parties/:id/participations` | Contest assignments via `contest_parties` (`available: true`) |
| `GET` | `/parties/:id/logo` | Authenticated logo bytes from R2 |
| `POST` | `/parties` | Create (default status `ACTIVE`) |
| `PATCH` | `/parties/:id` | Update name / acronym / description |
| `POST` | `/parties/:id/activate` | Set `ACTIVE` |
| `POST` | `/parties/:id/deactivate` | Set `INACTIVE` |
| `POST` | `/parties/:id/logo` | Multipart field `logo` |
| `DELETE` | `/parties/:id` | Always `405 METHOD_NOT_ALLOWED` |

### Error codes (parties)

| Code | Status | Meaning |
| --- | --- | --- |
| `DUPLICATE_PARTY_NAME` | 409 | Normalized name collision |
| `DUPLICATE_PARTY_ACRONYM` | 409 | Normalized acronym collision |
| `DUPLICATE_PARTY` | 409 | Generic unique conflict |
| `PARTY_INACTIVE` | 409 | Assignment blocked (`assertPartyAssignable`) |
| `INVALID_LOGO` | 400 | Not JPEG/PNG/WebP by magic bytes |
| `LOGO_TOO_LARGE` | 400 | Exceeds 2 MiB |
| `LOGO_UPLOAD_FAILED` | 500 | R2 put failure |
| `METHOD_NOT_ALLOWED` | 405 | Hard delete refused |
| `VALIDATION_ERROR` | 400 | Zod / request shape |
| `FORBIDDEN` / `UNAUTHORIZED` | 403 / 401 | Authz |

## Logo upload

- Binding: `EVIDENCE_BUCKET` (same R2 bucket; keys under `party-logos/{partyId}/{token}.{ext}`).
- Content sniffed from bytes (JPEG / PNG / WebP). Client MIME and filename are not trusted.
- Max size: 2 MiB (`PARTY_LOGO_POLICY`).
- Upload new object first → update DB → delete previous object. Failed DB update deletes the new object so the row never points at a missing file.
- Bucket is not publicly writable; download goes through the authenticated API.

There was no prior signed-upload helper in the codebase; direct Worker multipart upload was implemented so magic-byte validation stays server-side.

## Business rules

1. Register a party once (normalized uniqueness).
2. Reuse the same party id across future elections/contests.
3. Inactive parties cannot be newly assigned (`assertPartyAssignable`).
4. Deactivation preserves the row and any future historical FKs.
5. No hard delete when historical references exist (and none is offered at all).
6. Updating name/acronym does not rewrite historical result payloads that stored the party id.
7. No candidate management in this phase.
8. No fabricated seed parties are inserted by migrations.

## Audit actions

Written via `recordAuditEvent`:

- `party.created`
- `party.updated` (previous/next name, acronym, description)
- `party.activated` / `party.deactivated`
- `party.logo_replaced` / `party.logo_upload_failed`

## Local migrate

```bash
cd backend
pnpm db:migrate:local
```

Production remote migrate remains blocked until explicitly authorized.
