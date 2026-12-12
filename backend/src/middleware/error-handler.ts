import type { ErrorHandler } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { AppError } from "../shared/errors";
import { logger } from "../shared/logging/logger";
import { fail } from "../shared/responses";
import type { AppVariables } from "../shared/types";

export const errorHandler: ErrorHandler<{ Bindings: Env; Variables: AppVariables }> = (
  error,
  c,
) => {
  const requestId = c.get("requestId") ?? "unknown";

  if (error instanceof AppError) {
    if (error.status >= 500) {
      logger.error("application_error", {
        requestId,
        code: error.code,
        status: error.status,
        message: error.message,
      });
    }
    return fail(
      c,
      error.status as ContentfulStatusCode,
      error.code,
      error.message,
      error.details,
    );
  }

  const thrown = error instanceof Error ? error : new Error(String(error));
  logger.error("unhandled_error", {
    requestId,
    errorName: thrown.name,
    errorMessage: thrown.message.slice(0, 400),
  });

  return fail(c, 500, "INTERNAL", "Something went wrong.");
};
