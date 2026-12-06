/** Compatibility re-exports — prefer `../../shared/security/*`. */
export {
  dummyPasswordHash,
  hashPassword,
  verifyPassword,
} from "../../shared/security/password-hashing";
export { hashToken, randomToken } from "../../shared/security/token-generation";
