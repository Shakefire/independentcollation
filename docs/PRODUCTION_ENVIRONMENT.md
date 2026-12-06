# ERMS production environment (Phase 0)

This document describes the Cloudflare production resources and local/production configuration for the ERMS API. Secret values are never stored here.

## Account

| Field | Value |
| --- | --- |
| Cloudflare login | `hassankabeer8935@gmail.com` |
| Account id | `47716e9c26df83f7d7669ff79d09608e` |

Leave existing `electoral-*` and `sykachup-*` resources untouched.

## Production resources (created, not deployed)

| Resource | Name | Id / notes | Status |
| --- | --- | --- | --- |
| D1 | `erms-production-db` | `436b75dc-2a3e-4c8b-9bee-a7b7e53c7453` | Created (empty schema) |
| R2 | `erms-production-evidence` | WEUR / Standard | Created |
| Worker | `erms-api-production` | Configured in `backend/wrangler.toml` `[env.production]` | **Not deployed** |

## Bindings

| Binding | Resource |
| --- | --- |
| `DB` | D1 `erms-production-db` |
| `EVIDENCE_BUCKET` | R2 `erms-production-evidence` |
| `ENVIRONMENT` | `production` (vars) |
| `ALLOWED_ORIGINS` | empty until frontend origins are approved |
| `SESSION_SECRET` | Cloudflare secret only (not in source) |

## Project structure (backend)

```
backend/
  src/
    app.ts                 # createApp() — testable Hono bootstrap
    index.ts               # Worker entry
    config/                # env + binding types
    middleware/            # request-id, security-headers, errors, auth
    routes/                # health, readiness (+ mounts for preserved modules)
    db/                    # Drizzle client + schema (historical migrations preserved)
    shared/                # errors, responses, validation, logging, types
  migrations/              # D1 SQL migrations (do not apply remotely without approval)
  tests/
  wrangler.toml            # local defaults + [env.production]
  drizzle.config.ts
```

Shared contracts: `packages/api-contracts`.

## Application entry points

- Worker: `backend/src/index.ts` → `createApp()` from `backend/src/app.ts`
- API prefix: `/api/v1`

## API conventions

Success:

```json
{ "success": true, "data": {}, "meta": { "requestId": "..." } }
```

Error:

```json
{
  "success": false,
  "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [] },
  "meta": { "requestId": "..." }
}
```

Phase 0 endpoints:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/v1/health` | Liveness only (no DB probe) |
| GET | `/api/v1/ready` | Readiness (bounded D1 `SELECT 1`) |

## Local development

```bash
pnpm install
cp backend/.dev.vars.example backend/.dev.vars
# set SESSION_SECRET (>= 32 chars)

pnpm db:migrate:local
pnpm dev                 # or pnpm dev:api
pnpm build               # wrangler dry-run only
pnpm typecheck
pnpm lint
pnpm test
pnpm db:generate
```

Local Wrangler uses:

- Worker name: `erms-api-local`
- D1: `erms-local-db` (placeholder id `00000000-0000-4000-8000-000000000001`)
- R2: `erms-local-evidence`
- Binding: `EVIDENCE_BUCKET`

Local scripts never pass `--remote` or `--env production`.

## Migration commands

| Command | Effect |
| --- | --- |
| `pnpm db:generate` | Drizzle Kit generate SQL into `backend/migrations` |
| `pnpm db:migrate:local` | Apply migrations to local D1 only |
| `pnpm --filter @election/backend db:migrate:production` | **Refuses** — prints required approval command |

Do not run remote migrations without explicit approval.

## Production deployment restrictions

Do **not** without approval:

- `wrangler deploy --env production`
- Remote D1 migrations
- DNS / route changes
- Deleting Cloudflare resources
- Enabling paid plan features
- Pointing live traffic at this Worker

When authorized, suggested sequence:

1. `npx wrangler secret put SESSION_SECRET --env production` (from `backend`)
2. Review `ALLOWED_ORIGINS`
3. Apply remote migrations (explicit approval)
4. `wrangler deploy --env production`

## Testing

```bash
pnpm --filter @election/backend test
```

Vitest uses `@cloudflare/vitest-pool-workers` with the local Wrangler config. Tests cannot target production bindings.

## Auth (Phase 1)

See `docs/AUTHENTICATION.md` for session hashing, password policy, rate limits, CSRF, and jurisdiction rules.

Production still needs (approval-gated):

- `SESSION_SECRET` via `wrangler secret put SESSION_SECRET --env production`
- Email/SMS provider for password-reset delivery (`ResetDelivery` interface is ready)
- Remote migration `0004_auth_phase1.sql`

## Evidence / R2 (Phase 7)

- Buckets (private): `erms-local-evidence`, `erms-production-evidence` (bound as `EVIDENCE_BUCKET`).
- Queues created: `erms-local-evidence-verify`, `erms-production-evidence-verify`.
- **Data path:** clients upload directly to R2 with short-lived presigned URLs.
- **Control path:** Worker authorizes sessions, finalizes multipart, enqueues verification.
- Local S3 API credentials live in `backend/.dev.vars` (never commit). Smoke: `pnpm test:r2-presign`.
- Production Worker secrets still approval-gated: `wrangler secret put` for `R2_*` before deploy.
- Hourly cleanup cron is **commented out** — do not enable without approval.
- See `docs/EVIDENCE_MEDIA.md`.

## Preserved modules

Geography and user-exports remain mounted under `/api/v1`. Auth was extended in Phase 1 (not replaced).
