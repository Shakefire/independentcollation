/**
 * Password hashing for Cloudflare Workers.
 *
 * Algorithm: PBKDF2-SHA256, 100_000 iterations, 16-byte random salt, 256-bit key.
 * Argon2id is preferred cryptographically but is not available in the Workers
 * Web Crypto API without shipping WASM and raising CPU limits; PBKDF2 is the
 * vetted Workers-native choice. Existing `pbkdf2-sha256$...` hashes verify as-is.
 * Upgrade path: introduce a new algorithm prefix and rehash-on-successful-login.
 */

const iterations = 100_000;
const dummyHash =
  "pbkdf2-sha256$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

export const PASSWORD_HASH_ALGORITHM = "pbkdf2-sha256";
export const PASSWORD_HASH_ITERATIONS = iterations;

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, iterations);
  return `${PASSWORD_HASH_ALGORITHM}$${iterations}$${bytesToBase64(salt)}$${bytesToBase64(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algorithm, rounds, salt, expected] = stored.split("$");
  if (algorithm !== PASSWORD_HASH_ALGORITHM || !rounds || !salt || !expected) return false;
  const iterationCount = Number(rounds);
  if (!Number.isInteger(iterationCount) || iterationCount < 1) return false;
  const actual = await derive(password, base64ToBytes(salt), iterationCount);
  return timingSafeEqual(actual, base64ToBytes(expected));
}

/** Runs a real hash comparison when the account does not exist (timing equalization). */
export function dummyPasswordHash(): string {
  return dummyHash;
}

async function derive(password: string, salt: Uint8Array, rounds: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds },
    key,
    256,
  );
  return new Uint8Array(bits);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function timingSafeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}
