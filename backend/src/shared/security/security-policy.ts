import { AppError } from "../errors";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 200;

export const PASSWORD_GUIDANCE =
  "Use 8–200 characters, including at least one uppercase letter, one lowercase letter and one number.";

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
    throw new AppError(400, "VALIDATION_ERROR", "Password must be at least 8 characters.");
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    throw new AppError(400, "VALIDATION_ERROR", "Password cannot exceed 200 characters.");
  }
  if (!/[A-Z]/.test(password)) {
    throw new AppError(400, "VALIDATION_ERROR", "Password must include an uppercase letter.");
  }
  if (!/[a-z]/.test(password)) {
    throw new AppError(400, "VALIDATION_ERROR", "Password must include a lowercase letter.");
  }
  if (!/[0-9]/.test(password)) {
    throw new AppError(400, "VALIDATION_ERROR", "Password must include a number.");
  }
}

export function normalizeLoginIdentifier(value: string): string {
  return value.trim().toLowerCase();
}
