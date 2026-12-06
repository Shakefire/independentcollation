# UI foundation

White working surfaces with deep institutional green (`#1F4B3A`). Soft green for quiet surfaces. Charcoal text, muted grey support, restrained red for errors, amber for warnings.

Not an official INEC product. Super Admin follows an iREV-like structure only: green header, white content, compact navigation.

## Mobile (`apps/mobile`)

Theme: `lib/core/theme/`

Widgets: `lib/core/widgets/`

| Screen / component | File |
| --- | --- |
| Splash | `features/auth/presentation/splash_screen.dart` |
| Login | `features/auth/presentation/login_screen.dart` |
| Loading | `core/widgets/loading_view.dart` |
| Error | `core/widgets/error_view.dart` |
| Offline | `core/widgets/offline_view.dart` |
| Success | `core/widgets/success_view.dart` |
| Empty | `core/widgets/empty_view.dart` |
| Session expired | `core/widgets/session_expired_view.dart` |
| Access denied | `core/widgets/access_denied_view.dart` |
| Confirmation | `core/widgets/confirmation_dialog.dart` |
| Toast | `core/widgets/app_toast.dart` |
| Buttons / fields | `app_button.dart`, `app_text_field.dart` |

Login calls the real API. The form label is **User ID**; the value is sent as the backend `email` identifier. Failed sign-in uses a generic message and does not disclose whether an account exists.

Screenshots: `docs/screenshots/mobile/` (Flutter golden captures; test font may render text as bars).

## Super Admin (`apps/super-admin`)

Theme: `src/styles/globals.css`

Illustrative fixtures (UI-only): `src/data/fixtures.ts`

| Area | Path |
| --- | --- |
| Login | `src/app/(auth)/login/page.tsx`, `features/auth/login-form.tsx` |
| Shell | `components/layout/app-header.tsx`, `app-sidebar.tsx` |
| UI kit | `components/ui/*` |
| Dashboard | `app/(dashboard)/dashboard/page.tsx` |
| Users | `features/users/*` |
| Geography | `features/geography/*` |
| Elections | `features/elections/*` |
| Political Parties | `features/parties/*` |
| Results | `features/results/*` |
| Collation & Reports | `features/collation/*` |
| Publication | `features/publication/*` |
| Audit History | `features/audit/*` |
| Settings | `features/settings/*` |

Result displays are **party-based** throughout. There is no Candidates section.

Set `NEXT_PUBLIC_UI_ONLY=1` in `apps/super-admin/.env.local` to inspect the full administration UI without a live session cookie. Leave it unset (or `0`) to require real SUPER_ADMIN login via `/api/session`.

## Run

```bash
cd apps/mobile
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8787
```

```bash
# Requires free disk space for Next.js install
pnpm install
pnpm --filter @election/super-admin dev
```
