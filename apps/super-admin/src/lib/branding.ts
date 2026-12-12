import {
  PASSWORD_GUIDANCE,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@election/api-contracts";

/** User-facing product identity for Independent Collation (Super Admin). */
export const PRODUCT_NAME = "Independent Collation";

export const PRODUCT_DESCRIPTION =
  "Central administration for Independent Collation.";

export { PASSWORD_GUIDANCE, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH };

export const PASSWORD_MESSAGES = {
  tooShort: "Password must be at least 4 characters.",
  tooLong: "Password cannot exceed 8 characters.",
  mustDiffer: "New password must be different from your current password.",
  confirmMismatch: "New password and confirmation do not match.",
  currentIncorrect: "Current password is incorrect.",
  updated: "Password updated. Sign in again with your new password.",
} as const;

export function validateNewPassword(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return PASSWORD_MESSAGES.tooShort;
  if (password.length > PASSWORD_MAX_LENGTH) return PASSWORD_MESSAGES.tooLong;
  return null;
}
