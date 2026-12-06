# ERMS user messages, alerts, hints & guides

Catalog of user-facing copy across Super Admin, Public Results, the field mobile app, and API errors that clients display. Types: **error** · **hint** · **empty** · **loading** · **confirm** · **success** · **guide**.

---

## Password policy (all admin / API password changes)

| Rule | Message |
|------|---------|
| Length | Password must be between **12** and **200** characters. |
| Complexity | Password must include **uppercase**, **lowercase**, and a **digit**. |
| Difference | New password must be different from the current password. |

After a successful Super Admin password change, all sessions are revoked — sign in again with the new password.

---

## Super Admin

### Authentication

| Message | Type | Where |
|---------|------|--------|
| Sign in to your account | guide | Login page |
| Super Admin access only. Accounts are created by administrators. | guide | Login page |
| Password resets are performed by an authorized administrator. Contact your administrator if you cannot sign in. | guide | Login page |
| This application is limited to super administrators. | error | `?error=forbidden` / non–SA login |
| Session expired. Sign in again to continue. | error | `?error=session` |
| Password updated. Sign in again with your new password. | success | `?passwordUpdated=1` |
| Enter user ID. / Enter password. | hint | Login form |
| Unable to sign in. Check your username and password and try again. | error | Login form |
| The server could not be reached. | error | Login form |
| Signing in... | loading | Login submit |

### Change password

| Message | Type |
|---------|------|
| You must set a new password before continuing. Temporary credentials cannot be reused after this change. | guide |
| New password must be at least 12 characters and include uppercase, lowercase, and a digit. | hint |
| Enter your current password and a new password. | error |
| New password and confirmation do not match. | error |
| New password must be different from the current password. | error |
| Current password is incorrect. | error (API) |
| Saving... / Update password | loading / guide |

### Toasts (success)

Publication updated/withdrawn/published · Result corrected/deleted · Election created/opened/closed/reopened/deleted · Party registered/updated/activated/deactivated · User created/updated/deleted/status changed · Temporary password generated · User ID / temporary password copied

### Confirm dialogs

Open/close/delete election · Delete/undelete/suspend account · Reset password · Sign out · Confirm credential issuance (user exports)

### Empty states (examples)

No notifications · No geography records · No parties match · No publications · No contests · No audit events · No evidence · No submissions · No elections · No matching accounts · No exports

### Shared client fallbacks

The API could not be reached. · The request failed. · Unexpected API response. · Your session has expired. Sign in again.

### Loading labels

Loading... · Loading account/elections/geography... · Creating... · Saving... · Preparing user records. Please keep this page open.

---

## Public Results web

| Message | Type |
|---------|------|
| Find and explore officially published election results. | guide |
| Browse published contests by election and location. Only officially released figures are shown on this site. | guide |
| Loading published elections... / Loading published results... | loading |
| Results service unavailable · Retry | error |
| No published elections yet — When election results are officially published, they will appear on this page. | empty |
| No published contests · No results found · Results not available · Page not found | empty |
| Searching published records... | loading |
| Leading party in this published dataset… not an official winner declaration… | guide |
| Public evidence — Only evidence explicitly approved… | guide |
| The results service could not be reached. | error |

---

## Mobile field app

### Shell

Nothing here yet · You're offline · Session expired · Access restricted · Loading / Please wait…

### Login

Welcome back · Enter user ID / password · Unable to sign in · Check your username and password… · Need help signing in?

### Password (device UI)

Enter your current password. · New password must be at least 8 characters. *(device-side placeholder; API still enforces 12 + complexity)* · New password and confirmation do not match. · Password change will sync when the account API is available.

### Officer submission / evidence

Complete all voter, ballot and party figures before submitting. · Attach the EC8A image and declaration video before submitting. · Submission complete… · Waiting for internet… · File Cannot Be Attached · Camera/Microphone Access Required · Unsaved Changes · Evidence missing / size changed / contents changed

### Notifications empty copy

Operational alerts will appear here. · Submission, sync and election notices for your polling unit will appear here.

---

## Shared API errors (surfaced in UI)

### Auth

Invalid email or password. · Current password is incorrect. · Authentication is required. · You must change your password before continuing. · Too many attempts. Try again later. · The session is no longer valid.

### Authorization

You do not have access to this resource / geography. · Only Super Admin can… · Only Polling Unit Officers can submit results. · The request origin is not allowed.

### Users / geography / elections / results / evidence / parties / publication / exports

Full unique `AppError` message set lives in `backend/src` modules (`auth`, `users`, `geography`, `elections`, `results`, `evidence`, `parties`, `publication`, `public`, `user-exports`, `notifications`, `audit`). Clients show `error.message` from the API envelope.

Common examples:

- An account with this email already exists.
- Election not found. / Contest not found. / Submission not found.
- Election is not open for submissions.
- A result for this election, contest and polling unit already exists.
- Publish requires at least one non-deleted result submission for this contest.
- This election has no active published results.
- Export not found. / This export has expired. Generate a new export.
- Notification not found. / Audit event not found.

---

## Browser console noise (not app bugs)

| Source | Example |
|--------|---------|
| Browser extensions | `content.js` · `useCache` · adblock · “Receiving end does not exist” |
| Ignore for ERMS debugging | Focus on `/api/...` status codes and in-page `role="alert"` text |

---

## Maintenance

When adding user-visible copy:

1. Prefer clear policy text in the form (not only API 400s).
2. Keep API `AppError` messages actionable and stable — UIs display them verbatim.
3. Update this file when introducing new empty/error/confirm strings.