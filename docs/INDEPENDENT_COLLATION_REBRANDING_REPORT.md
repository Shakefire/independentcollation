# Independent Collation — Rebranding Report

**Date:** 2026-12-06  
**Scope:** User-facing rename to **Independent Collation** and messaging / password-policy standardisation.

## 1. Applications and packages inspected

| Area | Paths |
|------|--------|
| Super Admin | `apps/super-admin` |
| Public Results | `apps/public-web` |
| Mobile | `apps/mobile` (Android / iOS display + Flutter UI) |
| Backend API | `backend/src` (auth, security policy, user notification body) |
| Shared contracts | `packages/api-contracts` (not renamed) |
| Docs | `docs/` |

## 2. Branding locations changed

### Super Admin
- Browser metadata title/description → Independent Collation
- Login heading, product label, access copy
- App header product name
- Sidebar product subtitle
- Sign-out confirmation
- System mark letter **I** (visual mark only; not marketed as an acronym)

### Public Results
- Browser metadata title
- Header and footer product name
- Hero / empty / unavailable copy aligned to publication wording
- Leading-party disclaimer (not a declared winner)
- System mark letter **I**

### Mobile
- Android `android:label` → Independent Collation
- iOS `CFBundleDisplayName` → Independent Collation
- `MaterialApp` title, splash, shells (State / LGA / Ward), home AppBar
- Login welcome / placeholders / help copy
- App logo semantics and letter mark
- Sign-out confirmations across roles

### Backend (user-visible only)
- In-app notification body for new accounts references Independent Collation
- Auth credential / session / password validation messages standardised

## 3. Assets and metadata updated

- Web `SystemMark` components (SA + Public)
- Flutter `AppLogo` and splash branding
- Android / iOS launcher display names
- Page `metadata` titles

Package identifiers (`com.submissionsportal.submissions_mobile`, Dart package `field_app`) **unchanged**.

## 4. Internal identifiers intentionally preserved

- Cloudflare Worker `erms-api-production`
- D1 / R2 / queue resource names
- Vercel project slugs (erms-*)
- Environment variable names (`API_BASE_URL`, etc.)
- API routes `/api/v1/...`
- Database schema and migrations
- Monorepo package names (`@election/*`)
- Historical docs that describe prior ERMS naming (updated where product-facing; ops docs may still mention resource IDs)

## 5. Copy inconsistencies discovered

| Issue | Resolution |
|-------|------------|
| Password min length 12 (API/SA) vs 8 (mobile UI) | Unified to **8–200** + complexity everywhere |
| Login still said “username” in error paths | User ID terminology |
| Public hero / empty / leading-party wording | Aligned to publication-safe language |
| Product names differed per surface (EMS / Portal / ERMS / Field) | Single name: Independent Collation |
| Generic password Zod errors | Specific policy messages |

## 6. Messages standardised

Central guide: [`docs/USER_MESSAGES_AND_COPY_GUIDE.md`](./USER_MESSAGES_AND_COPY_GUIDE.md)

Shared constants:

- `apps/super-admin/src/lib/branding.ts`
- `apps/public-web/src/lib/branding.ts`
- `apps/mobile/lib/core/copy/branding.dart`
- `backend/src/shared/security/security-policy.ts`

## 7. Password policy discrepancies corrected

| Before | After |
|--------|--------|
| API min 12 | API min **8** |
| Separate length/complexity messages incomplete | Dedicated messages for length, upper, lower, digit, differ, confirm |
| SA UI hinted 12 chars | SA/mobile use shared guidance string |
| Mobile validated length only | Full complexity client checks |

## 8. API error handling improvements

- Login failure message no longer implies “email”
- Session invalid → “Your session is no longer valid. Sign in again.”
- Unauthenticated → “Authentication is required. Sign in to continue.”
- Password policy errors are specific and stable

## 9. Accessibility improvements

- Password field hints via `aria-describedby` on Super Admin `Input`
- Login / password form errors retain `role="alert"`
- Password-updated notice uses `role="status"`

## 10. Tests and builds executed

| Check | Result |
|-------|--------|
| `pnpm --filter @election/backend test -- tests/auth.test.ts tests/phase0-foundation.test.ts` | Passed (24 tests) |
| Super Admin `pnpm test -- tests/login.test.tsx tests/api-client.test.ts` | Passed (9 tests) |
| Public Web `pnpm test -- tests/pages.test.tsx` | Passed (2 tests) |
| `flutter test test/widget_test.dart` | Passed (6 tests) |
| Backend / SA / Public `pnpm typecheck` | Passed |

Production deploy was **not** performed as part of this task.

## 11. Remaining issues

- Historical ops docs (`docs/PRODUCTION_*`, `PHASE11_*`, etc.) still describe Cloudflare resources with `erms-*` IDs — intentional for infrastructure accuracy.
- Older `docs/USER_MESSAGES_README.md` is superseded by `USER_MESSAGES_AND_COPY_GUIDE.md` (can be removed or redirected later).
- Not every Super Admin toast/confirm string was rewritten line-by-line; patterns and high-traffic auth/branding surfaces were standardised. Continue migrating remaining toasts to the guide as screens are touched.
- Mobile offline/sync status strings beyond shell branding were only partially aligned; core empty/offline/session defaults updated.
- Android release APK rebuild remains blocked by local disk capacity on this machine when previously attempted.
