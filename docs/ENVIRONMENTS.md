# Environments

Secrets are not committed. Copy the example files and fill in local values.

## Backend

`backend/wrangler.toml` holds non-secret configuration:

| Setting | Local value | Production (`[env.production]`) |
| --- | --- | --- |
| Worker name | `erms-api-local` | `erms-api-production` |
| `ENVIRONMENT` | `development` | `production` |
| `ALLOWED_ORIGINS` | localhost admin/web origins | empty until approved |
| D1 binding | `DB` → `erms-local-db` | `DB` → `erms-production-db` |
| R2 binding | `EVIDENCE_BUCKET` → `erms-local-evidence` | `EVIDENCE_BUCKET` → `erms-production-evidence` |

`SESSION_SECRET` is read from `backend/.dev.vars` locally and must be at least 32 characters. In production, set it with `npx wrangler secret put SESSION_SECRET --env production` from `backend`. Do not put it in `wrangler.toml`.

See `docs/PRODUCTION_ENVIRONMENT.md` for account inventory and deploy restrictions. Local scripts never use `--remote` or `--env production`.

## Super Admin

`apps/super-admin/.env.local`:

```env
API_BASE_URL=http://localhost:8787
NEXT_PUBLIC_API_BASE_URL=http://localhost:8787
```

`API_BASE_URL` is what the Next.js server uses when it calls the API. The browser posts to the Next.js `/api/session` route, not directly to the Worker.

## Public website

`apps/public-web/.env.local`:

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:8787
```

The landing page calls `/api/v1/health` and shows available or unavailable. A failed call does not invent a status.

## Mobile

| Define | Development | Production |
| --- | --- | --- |
| `APP_ENV` | `development` (default) | `production` |
| `API_BASE_URL` | Optional. Default `http://10.0.2.2:8787` | Required |

```bash
flutter run --dart-define=APP_ENV=development --dart-define=API_BASE_URL=http://10.0.2.2:8787
```

Android debug builds allow cleartext HTTP so the emulator can reach the local API. Production builds should use HTTPS.

## Production hosting

- API: Cloudflare Workers (`wrangler deploy` from `backend`), only when authorized.
- Super Admin and public website: separate Vercel projects, one per app, with the production API URL in the environment variables above.
- Do not point production applications at the placeholder database id.
