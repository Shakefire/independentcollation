/** User-facing product identity for Independent Collation (Super Admin). */
export const PRODUCT_NAME = "Independent Collation";

export const PRODUCT_DESCRIPTION =
  "Central administration for Independent Collation.";

export const PASSWORD_GUIDANCE =
  "Use 8–200 characters, including at least one uppercase letter, one lowercase letter and one number.";

export const PASSWORD_MESSAGES = {
  tooShort: "Password must be at least 8 characters.",
  tooLong: "Password cannot exceed 200 characters.",
  needUpper: "Password must include an uppercase letter.",
  needLower: "Password must include a lowercase letter.",
  needDigit: "Password must include a number.",
  mustDiffer: "New password must be different from your current password.",
  confirmMismatch: "New password and confirmation do not match.",
  currentIncorrect: "Current password is incorrect.",
  updated: "Password updated. Sign in again with your new password.",
} as const;

export function validateNewPassword(password: string): string | null {
  if (password.length < 8) return PASSWORD_MESSAGES.tooShort;
  if (password.length > 200) return PASSWORD_MESSAGES.tooLong;
  if (!/[A-Z]/.test(password)) return PASSWORD_MESSAGES.needUpper;
  if (!/[a-z]/.test(password)) return PASSWORD_MESSAGES.needLower;
  if (!/[0-9]/.test(password)) return PASSWORD_MESSAGES.needDigit;
  return null;
}
