# In-app notification architecture

## Decision

Notifications are **in-app only**. There is no email, SMS, FCM, Web Push, or third-party delivery.

Password recovery is **administrator reset only** (temporary password shown once). Self-service forgot-password was removed.

## Data model

Table `notifications` (migration `0013_notifications.sql` on D1):

| Column | Purpose |
| --- | --- |
| `user_id` | Recipient |
| `type` | Event type (e.g. `PASSWORD_RESET`) |
| `title` / `body` | Display copy |
| `entity_type` / `entity_id` | Optional deep-link target |
| `read_at` | Null until read |
| `created_at` | Ordering |

Also drops unused `password_reset_tokens` from the self-service recovery design.

## API (`/api/v1/notifications`)

| Method | Path | Auth |
| --- | --- | --- |
| GET | `/notifications` | Authenticated (own rows) |
| GET | `/notifications/unread-count` | Authenticated |
| GET | `/notifications/:id` | Authenticated |
| POST | `/notifications/:id/read` | Authenticated |
| POST | `/notifications/read-all` | Authenticated |

Implementation: `backend/src/modules/notifications/` (`createNotification`, `createNotificationIfAbsent` in `service.ts`).

## Emitters (current)

| Event | Emitter |
| --- | --- |
| Admin password reset | `users/service.ts` → `PASSWORD_RESET` |

Additional types (submission, evidence, publication) can call the same helper without adding external channels.

## Super Admin UI

| Piece | Location |
| --- | --- |
| Header bell + unread badge | `apps/super-admin/src/components/layout/notification-bell.tsx` (polls `notifications/unread-count`) |
| Full list + mark read | `apps/super-admin/src/features/notifications/notifications-page.tsx` |
| Settings copy | `settings-page.tsx` — in-app only, no email/SMS prefs |

## Flutter (mobile admin roles)

| Piece | Location |
| --- | --- |
| HTTP client | `apps/mobile/lib/core/network/api_client.dart` (`listNotifications`, `notificationUnreadCount`, mark read/all) |
| Repository | `apps/mobile/lib/features/admin_shared/admin_notifications_repository.dart` |
| Shared list UI | `admin_notifications_page.dart` |
| Shell integration | State / LGA / Ward / PU officer shells: unread poll + navigation to notifications page |

Mobile **user administration** uses live APIs (`AdminUsersRepository`); some **dashboard/monitoring** screens may still use local demo stores—those are unrelated to notification delivery.

## Production

Migration **0013** applied on production D1; route mounted on `erms-api-production`. Unauthenticated requests return **401**, not 404.