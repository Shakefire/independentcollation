import { createHash, pbkdf2Sync, randomBytes } from "node:crypto";

export function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, 100_000, 32, "sha256");
  return `pbkdf2-sha256$100000$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function randomToken(byteLength = 32) {
  return randomBytes(byteLength).toString("base64url");
}

export function hashTokenSync(token, secret) {
  return createHash("sha256").update(`${secret}:${token}`, "utf8").digest("base64");
}

export function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function officerCode(index) {
  return String(index + 1).padStart(5, "0");
}

export function officerEmail(runId, index) {
  return `perf-puo-${runId}-${officerCode(index)}@erms.local`;
}
