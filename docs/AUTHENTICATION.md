# Authentication and authorization (Phase 1)

## Password hashing

Algorithm: **PBKDF2-SHA256**, 100,000 iterations, 16-byte random salt, 256-bit derived key (Web Crypto).

Argon2id is preferred cryptographically but is not available in the Workers Web Crypto API without shipping WASM and raising CPU limits. Existing `pbkdf2-sha256$...` hashes verify unchanged. Upgrade path: introduce a new algorithm prefix and rehash on successful login.

Password policy: 4–8 characters, any mix of letters, numbers, or symbols (no complexity rules). Generated temporary passwords are exactly 8 characters.

## Sessions

Opaque high-entropy tokens. D1 stores **SHA-256 hashes** of `SESSION_SECRET` + raw token — never the raw token.

| Token | Lifetime |
| --- | --- |
| Access | 15 minutes |
| Refresh | 14 days |

Refresh rotates both hashes (previous access token stops working). Logout sets `revoked_at`. Logout-all revokes every non-revoked session for the user. Password change and password reset revoke all sessions.

## Account status

| Status | Login | Existing sessions |
| --- | --- | --- |
| `active` | Allowed | Allowed |
| `inactive` | Rejected (enumeration-safe) | Rejected |
| `suspended` | Rejected (enumeration-safe) | Rejected immediately |
| `deleted` | Rejected (enumeration-safe) | Rejected; historical attribution retained |

Incorrect credentials, unknown accounts, non-active statuses, and expired temporary passwords all return `INVALID_CREDENTIALS` on login.

If `temporary_password_expires_at` is set and in the past, login is rejected even when the password hash still matches.

## Roles

Only: `SUPER_ADMIN`, `STATE_ADMIN`, `LGA_ADMIN`, `WARD_SUPERVISOR`, `POLLING_UNIT_OFFICER`.

Multiple roles are still stored (legacy compatibility). Jurisdiction checks resolve an operational role: `SUPER_ADMIN` wins; a single non-super role is used; conflicting non-super roles fail closed.

Geography is stored on `users` (`state_id`, `lga_id`, `ward_id`, `polling_unit_id`) — not a separate assignments table.

## Endpoints

| Method | Path | Access |
| --- | --- | --- |
| POST | `/api/v1/auth/login` | Public |
| POST | `/api/v1/auth/refresh` | Public (valid refresh token) |
| POST | `/api/v1/auth/logout` | Bearer |
| POST | `/api/v1/auth/logout-all` | Bearer |
| GET | `/api/v1/auth/me` | Bearer |
| POST | `/api/v1/auth/change-password` | Bearer |
| POST | `/api/v1/auth/forgot-password` | Public (enumeration-safe) |
| POST | `/api/v1/auth/reset-password` | Public |

First-login (`mustChangePassword`): only `/change-password`, `/logout`, `/logout-all`, and `/me` are allowed until the password is changed.

## Password reset delivery

Reset tokens are hashed before persistence, expire in one hour, and are single-use. **No email/SMS provider is connected.** Forgot-password acknowledges the request without claiming delivery. Wire a `ResetDelivery` implementation when a provider is approved.

## Rate limiting

D1-backed `auth_login_attempts` (not in-memory). Progressive rejection with HTTP 429 after bounded failures for login, reset request/complete, and refresh.

## CSRF / CORS

Bearer requests skip cookie CSRF checks. Cookie-authenticated state changes without Bearer must present an Origin/Referer in `ALLOWED_ORIGINS`. Super Admin uses a Next.js BFF with HttpOnly cookies server-side and Bearer calls to the Worker.

## Authorization helpers

- `authentication` — Bearer session + account status + first-login gate
- `requireRoles(...)` — role check from server-side context
- `requireJurisdiction(resolver)` — geographic scope from trusted DB assignment vs request target

## User administration

Hierarchical create/list/update/lifecycle and admin password reset live under `/api/v1/users` (Phase 5). See `docs/USERS.md`. Self-service password change and forgot/reset remain under `/api/v1/auth`.

## Clients

- **Super Admin:** HttpOnly cookies `erms_access` / `erms_refresh` on the Next.js host; Worker calls use Bearer.
- **Flutter:** Bearer tokens in secure platform storage; same login/refresh/logout contracts.
- **Public web:** no credentials.
