# Master gap register (living)

Generated during master completion. Status updates as gaps close.

| ID | Area | Gap | Status | Notes |
| --- | --- | --- | --- | --- |
| G01 | Auth | Self-service forgot/reset password + email delivery | **CLOSED** | Routes/UI removed; admin reset retained |
| G02 | Auth | Admin password reset | **CLOSED** (pre-existing) | `POST /users/:id/reset-password` |
| G03 | Notifications | No in-app notification system | **CLOSED** | D1 `notifications` + `/api/v1/notifications/*`; SA bell + notifications page; Flutter `AdminNotificationsRepository` + shells. Sample/demo stores may still back some SA dashboard widgets—not notification delivery |
| G04 | Notifications | External email/SMS/push | **CLOSED** | Not introduced; removed recovery email path |
| G05 | Collation | No collation APIs / SA unavailable | **CLOSED** | `/collation/summary`, `/outstanding` + Super Admin Collation page (live API) |
| G06 | Exports | Geography/parties/results/audit exports | **PARTIAL / CLOSED** | Super Admin exports: `/exports/parties`, `/audit`, `/results`, `/elections`, `/contests` + `geography/export` (csv/xlsx). User-export module unchanged. No PDF export suite |
| G07 | Mobile | Sample stores for State/LGA/Ward / monitoring | **PARTIAL** | Users + in-app notifications wired to live API (`AdminUsersRepository`, `AdminNotificationsRepository`). State/LGA/Ward monitoring, results, and reports still use in-memory demo stores (`*_store.dart`) |
| G08 | Mobile | Report export disabled | **OPEN** | Collation/report APIs remain Super Admin–oriented; mobile report export not enabled |
| G09 | Geography | Write/import HTTP APIs | **CLOSED** | POST/PATCH per level, `GET /geography/export`, Super Admin create + CSV export UI; national import via `apply-geography-remote.mjs` (separate from HTTP) |
| G10 | Production | Worker/queues/secrets | **CLOSED** | `erms-api-production` on workers.dev |
| G11 | Production | D1 migrations | **CLOSED** | Through `0013_notifications.sql` on production D1 (`notifications` table; `password_reset_tokens` dropped) |
| G12 | Production | Super Admin seed + geography import | **CLOSED** | SA login verified; 22 parties; national geo complete (37/774/8809/176846) |
| G13 | Production | Frontend origins + deploy | **PARTIAL** | `ALLOWED_ORIGINS` includes localhost + `https://erms-api-production.hassankabeer8935.workers.dev`; `.env.production.example` for SA + public-web. Custom-domain frontend deploy not done |
| G14 | Performance | 30k load proof | **OPEN** | Capacity not demonstrated on production or isolated soak |
| G15 | Settings | Settings APIs | **PARTIAL** | No settings CRUD API; Super Admin Settings page includes own-account `POST /auth/change-password` via `ChangePasswordForm` |