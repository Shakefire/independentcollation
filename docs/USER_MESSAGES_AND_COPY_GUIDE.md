# Independent Collation — User Messages and Copy Guide

## Product naming

| Rule | Value |
|------|--------|
| Official product name | **Independent Collation** |
| Exact spelling | Independent Collation |
| Acronyms / slogans | Do not invent |
| Agency implication | Do not imply INEC ownership or official statutory authority |
| Visual mark | Letter **I** in existing mark style (not a formal acronym) |

Internal identifiers (Worker names, D1, R2, package names, env vars, API paths) remain unchanged unless a safe migration is separately authorised.

## Writing principles

- Plain, professional English; short direct sentences.
- Say what happened and what the user can do next.
- Avoid jargon, blame, stack traces, SQL, internal IDs and infrastructure details.
- Do not claim success, sync or server receipt before confirmation.
- Keep mobile copy short; use accessible alerts (`role="alert"` / semantics).
- Do not communicate meaning by colour alone.

## Message types

| Type | Use |
|------|-----|
| `error` | Failure that needs attention |
| `hint` | Field guidance before submit |
| `empty` | No records to show |
| `loading` | In-progress work |
| `confirm` | Destructive or consequential action |
| `success` | Confirmed completion |
| `guide` | Orientation / help |

## Shared terminology

| Prefer | Avoid |
|--------|--------|
| User ID | username / email (on login field labels) |
| Independent Collation | ERMS / Election Management System / Election Results Portal |
| Published results | Official winner (unless declaration exists) |
| Saved on this device | Submitted (before server confirm) |
| Authorised administrator | Self-service email reset |

## Password policy (authoritative)

Enforced identically in backend (`security-policy.ts`), Super Admin (`lib/branding.ts`) and mobile (`core/copy/branding.dart`).

| Rule | Value |
|------|--------|
| Minimum | 8 characters |
| Maximum | 200 characters |
| Complexity | ≥1 uppercase, ≥1 lowercase, ≥1 digit |
| Difference | Must differ from current password |

### Approved password copy

| Key | Message | Type |
|-----|---------|------|
| `password.guidance` | Use 8–200 characters, including at least one uppercase letter, one lowercase letter and one number. | hint |
| `password.tooShort` | Password must be at least 8 characters. | error |
| `password.tooLong` | Password cannot exceed 200 characters. | error |
| `password.needUpper` | Password must include an uppercase letter. | error |
| `password.needLower` | Password must include a lowercase letter. | error |
| `password.needDigit` | Password must include a number. | error |
| `password.mustDiffer` | New password must be different from your current password. | error |
| `password.confirmMismatch` | New password and confirmation do not match. | error |
| `password.currentIncorrect` | Current password is incorrect. | error |
| `password.updated` | Password updated. Sign in again with your new password. | success |

Sessions are revoked after a successful Super Admin password change.

## Authentication (all apps)

| Key | Message | Type | Apps |
|-----|---------|------|------|
| `auth.welcome` | Welcome to Independent Collation | guide | SA, Mobile |
| `auth.signInSupport` | Sign in with your assigned User ID and password. | guide | SA, Mobile |
| `auth.userIdPlaceholder` | Enter your User ID | hint | SA, Mobile |
| `auth.passwordPlaceholder` | Enter your password | hint | SA, Mobile |
| `auth.signIn` | Sign in | guide | All |
| `auth.authorisedOnly` | This application is for authorised users. Accounts are created by administrators. | guide | SA |
| `auth.contactAdmin` | If you cannot sign in, contact an authorised administrator to reset your password. | guide | SA, Mobile |
| `auth.enterUserId` | Enter your User ID. | error | SA, Mobile |
| `auth.enterPassword` | Enter your password. | error | SA, Mobile |
| `auth.signInFailed` | Unable to sign in. Check your User ID and password and try again. | error | SA, Mobile, API |
| `auth.serverUnreachable` | The server could not be reached. Check your connection and try again. | error | SA |
| `auth.sessionExpired` | Your session has expired. Sign in again to continue. | error | SA |
| `auth.forbidden` | You do not have permission to access this application. | error | SA |
| `auth.signingIn` | Signing in... | loading | SA |

No forgot-password, email recovery or self-service reset links.

## Super Admin highlights

| Area | Examples |
|------|----------|
| Branding | Header, sidebar, browser title: Independent Collation |
| Confirm | Sign out of Independent Collation? … |
| Users | Account created/updated/suspended/deleted; temporary password generated |
| Elections | Election created/opened/closed/reopened/deleted with confirm copy |
| Results / publication | Corrected, deleted, published, withdrawn — no “winner declared” |
| Empty | No notifications, geography, parties, elections, results, exports, audit |

Constants: `apps/super-admin/src/lib/branding.ts`

## Public Results highlights

| Key | Message | Type |
|-----|---------|------|
| `public.hero` | Explore published election results. | guide |
| `public.heroSupport` | Browse published contests by election and location. Only results officially released for publication are displayed here. | guide |
| `public.loadingElections` | Loading published elections... | loading |
| `public.loadingResults` | Loading published results... | loading |
| `public.noElections` | No published elections are available yet. | empty |
| `public.noContests` | No published contests are available for this election. | empty |
| `public.serviceUnavailable` | The results service is temporarily unavailable. Try again. | error |
| `public.leadingParty` | Leading party … is not a declared winner. | guide |

Constants: `apps/public-web/src/lib/branding.ts`

## Mobile field app highlights

| Key | Message | Type |
|-----|---------|------|
| Product title / launcher / splash | Independent Collation | guide |
| `mobile.offline` | You're offline. | error |
| `mobile.sessionExpired` | Your session has expired. Sign in again. | error |
| `mobile.empty` | Nothing to display yet. | empty |
| Offline / sync | Saved on this device · Waiting for internet · Syncing… · Submission confirmed by server | guide |

Constants: `apps/mobile/lib/core/copy/branding.dart`

## API errors (selected)

| Code | Message |
|------|---------|
| `UNAUTHORIZED` | Authentication is required. Sign in to continue. |
| `INVALID_SESSION` | Your session is no longer valid. Sign in again. |
| `INVALID_CREDENTIALS` | Unable to sign in. Check your User ID and password and try again. |
| `VALIDATION_ERROR` (password) | Policy-specific messages above |
| `FORBIDDEN` / access | You do not have permission… / You do not have access to this geographic area. |

Clients may show `error.message` when it is a curated AppError. Never show raw SQL, stack traces or storage credentials.

## Accessibility

- Associate field errors with inputs (`aria-describedby` / `aria-invalid`).
- Announce form-level errors with `role="alert"`.
- Success/status notices may use `role="status"`.
- Confirm dialogs must have clear titles and primary/cancel actions.

## Maintenance

1. Change copy in the shared branding/password modules first.
2. Keep backend `assertPasswordPolicy` the source of truth for policy.
3. Update this guide when adding new user-visible strings.
4. Prefer updating fixtures/tests alongside UI copy.
