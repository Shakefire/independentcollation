import { hashPassword } from "../auth/password";
import { PASSWORD_MAX_LENGTH } from "../../shared/security/security-policy";

export const TEMP_PASSWORD_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Secure temporary password — always PASSWORD_MAX_LENGTH (8), no complexity rules. */
export function generateTemporaryPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(PASSWORD_MAX_LENGTH));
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
