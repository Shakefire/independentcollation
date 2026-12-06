import { AppError } from "../errors";

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 200;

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
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `Password must be between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters.`,
    );
  }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Password must include uppercase, lowercase, and a digit.",
    );
  }
}

export function normalizeLoginIdentifier(value: string): string {
  return value.trim().toLowerCase();
}
