import { AppError } from "../errors";

/** Minimum length for newly set passwords. */
export const PASSWORD_MIN_LENGTH = 4;
/** Maximum length for newly set / generated passwords. */
export const PASSWORD_MAX_LENGTH = 8;
/**
 * Ceiling for login / current-password fields so existing longer passwords
 * can still authenticate after the max-length policy was tightened.
 */
export const PASSWORD_INPUT_MAX_LENGTH = 200;

export const PASSWORD_GUIDANCE =
  "Use 4–8 characters. Any mix of letters, numbers or symbols is allowed.";

/** Rate-limit windows backed by D1 `auth_login_attempts` (not in-memory). */
export const RATE_LIMIT = {
  login: { windowMs: 15 * 60 * 1000, maxFailures: 8, retryAfterSeconds: 900 },
  reset_request: { windowMs: 60 * 60 * 1000, maxFailures: 5, retryAfterSeconds: 3600 },
  reset_complete: { windowMs: 15 * 60 * 1000, maxFailures: 8, retryAfterSeconds: 900 },
  refresh: { windowMs: 15 * 60 * 1000, maxFailures: 20, retryAfterSeconds: 300 },
} as const;

export type RateLimitKind = keyof typeof RATE_LIMIT;

export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

export function assertPasswordPolicy(password: string): void {
  if (password.length < PASSWORD_MIN_LENGTH) {
    throw new AppError(400, "VALIDATION_ERROR", "Password must be at least 4 characters.");
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    throw new AppError(400, "VALIDATION_ERROR", "Password cannot exceed 8 characters.");
  }
}

export function normalizeLoginIdentifier(value: string): string {
  return value.trim().toLowerCase();
}
