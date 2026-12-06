# Security completion report (master pass)

**Updated:** 2026-12-06  
Brief account of security-relevant changes in the master completion pass. Not a full penetration test or compliance audit.

---

## Authentication and password recovery

| Topic | Status |
| --- | --- |
| Self-service forgot-password / reset-password | **Removed** — no `forgot-password` routes in `backend/src/modules/auth`; production `POST /api/v1/auth/forgot-password` returns **404** |
| Email-based recovery | **Removed** with forgot-password (G04: no external notification channel) |
| Admin reset | **Retained** — `POST /users/:id/reset-password`; issues temporary password and in-app `PASSWORD_RESET` notification |
| User change password | **Retained** — `POST /auth/change-password` (session required); exposed on Super Admin Settings page |
| `password_reset_tokens` table | **Dropped** in migration `0013_notifications.sql` |

---

## CORS and HTTP methods

- Allowed origins from `ALLOWED_ORIGINS` env (comma-separated); production includes localhost tooling and workers.dev API origin (`backend/wrangler.toml`).
- CORS config in `backend/src/app.ts` allows **`PATCH`** (required for geography update routes) alongside GET, POST, PUT, OPTIONS.

---

## Geography access control

- Authenticated reads on `/geography/*` lists enforce **jurisdiction** in `geography/service.ts` (e.g. non–Super Admin users limited to assigned state/LGA/ward; polling units require `wardId`).
- Writes (POST/PATCH) and export require **SUPER_ADMIN**.
- Polling-unit listing rejects national dumps without `wardId`.

---

## Secrets and credentials

- Production Super Admin password: generated once via `seed-prod-super-admin.mjs`, stored only in local `tmp-prod-sa-seed.json` — **not** in repo docs or commits.
- `SESSION_SECRET` and Cloudflare tokens remain Wrangler secrets / env (see `docs/PRODUCTION_ENVIRONMENT.md`).

---

## Not claimed

- Production frontends on hardening-reviewed custom domains
- 30k-user load or abuse-rate validation (G14 open)
- WAF / Turnstile / bot mitigation beyond existing Worker defaults

See also: `docs/AUTHENTICATION.md`, `docs/MASTER_GAP_REGISTER.md` (G01, G04).