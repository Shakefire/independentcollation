# User and jurisdiction management

Backend Phase 5: hierarchical user administration with server-enforced roles, geography, account lifecycle, temporary credentials, and audit. Super Admin UI wiring and privilege editors remain out of scope.

## Roles

Only: `SUPER_ADMIN`, `STATE_ADMIN`, `LGA_ADMIN`, `WARD_SUPERVISOR`, `POLLING_UNIT_OFFICER`.

The admin API **cannot create or assign `SUPER_ADMIN`**. Bootstrap remains `pnpm db:create-super-admin`. Managed users carry exactly one operational role.

## Permission matrix

| Actor | May manage |
| --- | --- |
| SUPER_ADMIN | STATE_ADMIN, LGA_ADMIN, WARD_SUPERVISOR, POLLING_UNIT_OFFICER (any geography) |
| STATE_ADMIN | LGA_ADMIN, WARD_SUPERVISOR, POLLING_UNIT_OFFICER in own state |
| LGA_ADMIN | WARD_SUPERVISOR, POLLING_UNIT_OFFICER in own LGA |
| WARD_SUPERVISOR | POLLING_UNIT_OFFICER in own ward |
| POLLING_UNIT_OFFICER | none |

List/search query parameters cannot escape the actor’s jurisdiction (server clamps filters). Self role-change, self-delete, and self status demotion are forbidden.

## Jurisdiction

Geography uses existing `geo_*` tables and stable ids stored on `users` (`state_id`, `lga_id`, `ward_id`, `polling_unit_id`).

| Role | Required assignment |
| --- | --- |
| STATE_ADMIN | state |
| LGA_ADMIN | LGA (state filled from ancestry) |
| WARD_SUPERVISOR | ward (+ LGA/state ancestry) |
| POLLING_UNIT_OFFICER | polling unit (+ full ancestry) |

Parent–child consistency is validated; contradictory client-supplied ancestors are rejected.

## Login IDs

Server-generated, unique, concurrent-safe via `login_id_counters`:

- `STA-{stateCode}-{NNNN}`
- `LGA-{stateCode}-{lgaCode}-{NNNN}`
- `WRD-{stateCode}-{lgaCode}-{wardCode}-{NNNN}`
- `PUO-{stateCode}-{lgaCode}-{wardCode}-{puCode}-{NNNN}`

Stable internal UUID `users.id` remains separate from the human-readable `login_id`. Login accepts email or login ID case-insensitively (IDs are stored display-cased).

## Credentials

Create and admin password reset always issue a **one-time temporary password** (returned once in the response). Only the hash is stored. Expiry is 7 days; `must_change_password` is set. Existing auth gates reject expired temporary passwords and force first-login change. Sessions are revoked on password reset, deactivate, suspend, delete, and role/jurisdiction changes.

Never export plaintext passwords or hashes through ordinary user APIs. Bulk credential issuance remains the separately audited user-export flow.

## Account lifecycle

Statuses: `active` | `inactive` | `suspended` | `deleted` (soft delete preserves id for historical attribution).

| Action | Transition |
| --- | --- |
| activate | inactive → active |
| deactivate | active → inactive (+ revoke sessions) |
| suspend | active/inactive → suspended (+ revoke sessions) |
| restore | suspended → active |
| delete | active/inactive/suspended → deleted (+ revoke sessions) |
| undelete | deleted → active |

## API (`/api/v1/users`)

All routes require authentication. Authorization is enforced in the service layer (not only middleware role lists).

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/users` | search, role, status, geo filters, pagination (≤100) |
| GET | `/users/stats` | counts by role/status in actor scope |
| GET | `/users/:id` | detail; 404 outside scope |
| POST | `/users` | create + loginId + one-time temp password |
| PATCH | `/users/:id` | profile / role / jurisdiction |
| POST | `/users/:id/activate` | |
| POST | `/users/:id/deactivate` | |
| POST | `/users/:id/suspend` | |
| POST | `/users/:id/restore` | |
| POST | `/users/:id/delete` | soft delete |
| POST | `/users/:id/undelete` | |
| POST | `/users/:id/reset-password` | one-time temp password |

## Audit

`user.created`, `user.updated`, `user.role_changed`, `user.jurisdiction_changed`, `user.password_reset`, `user.activated`, `user.deactivated`, `user.suspended`, `user.restored`, `user.deleted`, `user.undeleted`.

Audit detail never includes plaintext passwords, hashes, or session tokens.

## Module layout

`backend/src/modules/users/`: `permissions.ts`, `jurisdiction.ts`, `login-ids.ts`, `credentials.ts`, `validation.ts`, `service.ts`, `routes.ts`, `query.ts` (exports)  
Migration: `0008_user_admin.sql`

See also `docs/AUTHENTICATION.md` for login/session behavior.
