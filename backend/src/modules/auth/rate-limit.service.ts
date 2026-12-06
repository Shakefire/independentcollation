import { AppError } from "../../shared/errors";
import { RATE_LIMIT, type RateLimitKind } from "../../shared/security/security-policy";
import { countRecentFailures, db, recordAttempt } from "./auth.repository";

export async function assertNotRateLimited(
  database: D1Database,
  kind: RateLimitKind,
  key: string,
): Promise<void> {
  const policy = RATE_LIMIT[kind];
  const since = new Date(Date.now() - policy.windowMs).toISOString();
  const failures = await countRecentFailures(db(database), rateKey(kind, key), kind, since);
  if (failures >= policy.maxFailures) {
    throw new AppError(
      429,
      "RATE_LIMITED",
      "Too many attempts. Try again later.",
      [{ message: `Retry after ${policy.retryAfterSeconds} seconds` }],
    );
  }
}

export async function recordAuthAttempt(
  database: D1Database,
  kind: RateLimitKind,
  key: string,
  succeeded: boolean,
): Promise<void> {
  await recordAttempt(db(database), {
    attemptKey: rateKey(kind, key),
    attemptType: kind,
    succeeded,
  });
}

function rateKey(kind: RateLimitKind, key: string): string {
  return `${kind}:${key}`;
}
