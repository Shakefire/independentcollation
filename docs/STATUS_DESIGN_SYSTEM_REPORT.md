# Status Design System Report

## Implementation

Added `apps/mobile/lib/core/theme/status_tokens.dart` with semantic kinds:

Draft, Pending, Waiting to sync, Syncing, Processing, Confirmed, Published, Active, Inactive, Failed, Rejected, Suspended, Closed, Withdrawn, Expired, Neutral.

Colour mapping uses existing `AppColors` success/warning/error/muted plus a blue processing tone.

Helpers:

- `StatusTokens.of(kind)`
- `StatusTokens.fromRawStatus(raw)`
- `StatusTokens.fromAccountStatus(status)`

Applied on PUO and State Admin account status badges.

## Remaining

- Replace ad-hoc status colour switches on monitoring/results/admin stores with `StatusTokens` across Super Admin and Public Results web apps.
- Flutter `StatusIndicator` still uses `StatusTone`; callers should continue mapping from `StatusTokens`.

## Status

| Item | Status |
|---|---|
| Central mobile tokens | FIXED, VERIFICATION PENDING |
| Full cross-app adoption | PARTIALLY FIXED |
