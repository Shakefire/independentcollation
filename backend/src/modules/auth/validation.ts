import { z } from "zod";
import { AppError } from "../../shared/errors";
import {
  PASSWORD_GUIDANCE,
  PASSWORD_INPUT_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  assertPasswordPolicy,
} from "../../shared/security/security-policy";

export { PASSWORD_GUIDANCE };

export const loginSchema = z.object({
  email: z.string().trim().min(3).max(254),
  // Allow legacy longer passwords so existing accounts can still sign in.
  password: z.string().min(1).max(PASSWORD_INPUT_MAX_LENGTH),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(500),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Current password is required.")
      .max(PASSWORD_INPUT_MAX_LENGTH),
    newPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  })
  .superRefine((value, ctx) => {
    try {
      assertPasswordPolicy(value.newPassword);
    } catch (error) {
      const message =
        error instanceof AppError
          ? error.message
          : "Password does not meet the required policy.";
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["newPassword"],
        message,
      });
    }
    if (value.currentPassword === value.newPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["newPassword"],
        message: "New password must be different from your current password.",
      });
    }
  });

// Keep min length exported for scripts/tests that import from validation historically.
export { PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH };

export function validationMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "The request is invalid.";
}
