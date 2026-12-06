import { hashPassword } from "../auth/password";

export const TEMP_PASSWORD_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Secure temporary password (same alphabet policy as user-exports). */
export function generateTemporaryPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let value = "";
  for (const byte of bytes) value += alphabet[byte % alphabet.length]!;
  return value;
}

export async function hashTemporaryPassword(temporaryPassword: string): Promise<string> {
  return hashPassword(temporaryPassword);
}

export function temporaryPasswordExpiresAt(now = new Date()): string {
  return new Date(now.getTime() + TEMP_PASSWORD_TTL_MS).toISOString();
}
