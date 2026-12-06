# Project structure

| Path | Purpose |
| --- | --- |
| `apps/mobile` | Flutter field application. Feature code is under `lib/features`; configuration, networking, storage, and theme are under `lib/core`. |
| `apps/super-admin` | Next.js administration app. Login is public. `/dashboard` requires a super administrator session. |
| `apps/public-web` | Next.js public site. `/` and `/results` do not require authentication. |
| `backend` | Hono API, Drizzle schema, SQL migrations, and Wrangler configuration. |
| `packages/api-contracts` | Shared TypeScript request and response types. |
| `packages/typescript-config` | Shared TypeScript compiler settings. |
| `packages/eslint-config` | Shared ESLint settings used by the backend. |
| `docs` | Architecture and operations notes for this repository. |

The mobile app is not a pnpm package. The Node applications are listed in `pnpm-workspace.yaml`.
