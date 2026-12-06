import type { AuthUser } from "@election/api-contracts";

export type AppVariables = {
  requestId: string;
  userId: string;
  sessionId: string;
  user: AuthUser;
};

export const accessTtlMs = 15 * 60 * 1000;
export const refreshTtlMs = 14 * 24 * 60 * 60 * 1000;

export function requireSessionSecret(env: Env): string {
  const secret = env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be at least 32 characters.");
  }
  return secret;
}
