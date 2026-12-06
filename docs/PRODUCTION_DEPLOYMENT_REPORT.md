# Production deployment report

**Updated:** 2026-12-06  
**Worker:** `erms-api-production`  
**URL:** `https://erms-api-production.hassankabeer8935.workers.dev`

Status of production backend deployment and one-time / ongoing data activation. Does **not** assert frontend deploy or load-test success.

---

## Worker and bindings

| Item | Value |
| --- | --- |
| Account / D1 id | See `backend/wrangler.toml` `[env.production]` |
| Database | `erms-production-db` |
| R2 | `erms-production-evidence` |
| Queue | `erms-production-evidence-verify` (producer + consumer) |
| Migrations | Through `0013_notifications.sql` |

Deploy command (from `backend/`): `wrangler deploy --env production` (requires appropriate Cloudflare credentials).

---

## CORS / origins

Production `ALLOWED_ORIGINS` (`backend/wrangler.toml`):

- Local Super Admin / Public dev hosts (`localhost` / `127.0.0.1` on ports 3000, 3001)
- `https://erms-api-production.hassankabeer8935.workers.dev`

**Not yet:** dedicated HTTPS origins for deployed Super Admin or Public Web custom domains. When frontends go live, add those origins and redeploy the Worker.

Frontend templates:

- `apps/super-admin/.env.production.example`
- `apps/public-web/.env.production.example`

Both point `API_BASE_URL` / `NEXT_PUBLIC_API_BASE_URL` at the production Worker URL.

---

## Super Admin seed

1. Run `node scripts/seed-prod-super-admin.mjs` from `backend/`.
2. Output: SQL statements + **`tmp-prod-sa-seed.json`** with email and **one-time password** (local only; listed in `.gitignore`—never commit).
3. Default email: **`superadmin@erms.local`**
4. Apply `statements` to production D1 (Wrangler or Cloudflare API).

**Login:** Verified against production API on **2026-12-06**. Password is not stored in repository documentation.

---

## Political parties (22)

1. `node scripts/seed-inec-parties-sql.mjs` → `tmp-parties.sql`
2. Single multi-row insert of **22** INEC-registered parties; `created_by_user_id` matches production Super Admin user id from seed.
3. Applied to production D1 (same session as SA seed).

---

## Geography import (complete)

| Metric | Value |
| --- | --- |
| Tool | `node scripts/apply-geography-remote.mjs` (Cloudflare REST; resumable) |
| Final D1 counts | **37** states, **774** LGAs, **8,809** wards, **176,846** polling units |
| Verified | 2026-12-06 via production D1 query |

---

## Smoke checks (2026-12-06)

| Endpoint | Expected |
| --- | --- |
| `GET /api/v1/health` | `success: true`, `status: ok` |
| `POST /api/v1/auth/forgot-password` | **404** (removed) |

---

## Frontends

Super Admin and Public Web are **not** documented as deployed to production custom domains in this pass. Local/staging use `.env.production.example` against the live Worker API.

---

## Related docs

- `docs/MASTER_COMPLETION_REPORT.md`
- `docs/MASTER_GAP_REGISTER.md` (G10–G13)
- `docs/PRODUCTION_ENVIRONMENT.md` / `docs/PRODUCTION_ACTIVATION.md` (operational detail)