# Super Admin Phase 9 — Audit inventory & integration status

Existing UI preserved. Fixtures replaced with live APIs where backends exist. Unavailable modules stay honest.

## Screens

| Route | Status | Data source |
| --- | --- | --- |
| `/login` | LIVE | Auth BFF + refresh cookies |
| `/forgot-password`, `/reset-password` | LIVE | Auth reset APIs |
| `/dashboard/change-password` | LIVE | First-login enforcement + change-password |
| `/dashboard` | LIVE | `GET /dashboard/overview` (coverage-aware) |
| `/dashboard/users*` | LIVE | Users admin APIs; exports already live |
| `/dashboard/geography` | LIVE browse | Geography GET hierarchy (write/import unavailable) |
| `/dashboard/elections*` | LIVE | Elections APIs (create/list/detail/lifecycle) |
| `/dashboard/parties*` | LIVE | Parties APIs + participation + logo upload |
| `/dashboard/results*` | LIVE | Admin list, detail, correct, delete, history, evidence |
| `/dashboard/collation` | UNAVAILABLE | No collation/report APIs |
| `/dashboard/publication*` | UNAVAILABLE | No publication APIs |
| `/dashboard/audit*` | LIVE | Audit list/detail (read-only) |
| `/dashboard/settings` | UNAVAILABLE | No settings APIs (password change elsewhere) |

## Backend additions in Phase 9

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/results/admin` | Paginated Super Admin submission directory |
| `GET /api/v1/results/:id/history` | Correction/delete history |
| `GET /api/v1/audit` / `GET /api/v1/audit/:id` | Read-only audit browsing |
| `GET /api/v1/dashboard/overview` | Authoritative dashboard metrics |
| Geography child GETs | Require parent IDs (no national PU dump) |

## Explicit gaps (do not invent)

- Geography write / CSV-Excel import APIs
- Collation / reporting / export job APIs
- Publication publish / withdraw / history APIs
- System settings / notification policy APIs
- Frontend privilege matrix (non-authoritative; removed from create/detail flows)

## Security notes

- Session access/refresh tokens stay httpOnly cookies; BFF proxy refreshes on 401.
- Evidence viewing uses authorized short-lived download access via backend.
- Temporary passwords shown only from create/reset API responses.
- Administrative authorization remains backend-enforced (`SUPER_ADMIN` where required).
