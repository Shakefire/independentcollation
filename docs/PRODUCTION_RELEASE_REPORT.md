# Production Release Report

**Date:** 2026-12-06  
**Repo:** https://github.com/Shakefire/independentcollation  
**Commit (frontends):** `df7ec16` (CORS + Vercel config on `main`)

## Deployed surfaces

| Surface | URL | Status |
| --- | --- | --- |
| API (Cloudflare Worker) | https://erms-api-production.hassankabeer8935.workers.dev | Live — `GET /api/v1/health` → 200 |
| Super Admin (Vercel) | https://erms-super-admin.vercel.app | Live — title `Election Management System` |
| Public Results (Vercel) | https://erms-public-web.vercel.app | Live — title `Election Results Portal` |
| Android release APK | `releases/android/` | In progress (file_picker / AGP 9 fix) |

## Vercel projects

- `erms-super-admin` — Root Directory `apps/super-admin`, filter `@election/super-admin`
- `erms-public-web` — Root Directory `apps/public-web`, filter `@election/public-web`
- Team aliases under `*-shakefires-projects.vercel.app` may show Vercel Deployment Protection login; use the `*.vercel.app` production aliases above.

## API CORS

Production `ALLOWED_ORIGINS` includes:

- `https://erms-super-admin.vercel.app`
- `https://erms-public-web.vercel.app`
- matching team aliases
- local dev origins

Verified: health response reflects `Access-Control-Allow-Origin: https://erms-super-admin.vercel.app`.

## Connectivity checks (2026-12-06)

- Worker root `/` now returns a service map (not a bare 404). Health: `GET /api/v1/health` → 200.
- CORS + `Cross-Origin-Resource-Policy: cross-origin` allow Vercel origins to call the API.
- Super Admin production login → dashboard with live geography (37 / 774 / 176,846).
- Public Results loads published elections list from the Worker (empty until publications exist).

## Notes

- Opening only `https://erms-api-production.hassankabeer8935.workers.dev/` used to show `NOT_FOUND`; use `/api/v1/health` or the updated root map.
- Direct `vercel --prod` from app folders failed for this monorepo (Root Directory / upload layout). Production deploys use GitHub-linked Vercel builds after CLI project link + env setup.
- Worker version after connectivity fix: `579bd4e8-fc76-4125-bc99-ef992abe76d8`
