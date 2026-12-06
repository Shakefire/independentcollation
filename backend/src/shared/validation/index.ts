import type { z } from "zod";
import { AppError, type ErrorDetail } from "../errors";

export function zodDetails(error: z.ZodError): ErrorDetail[] {
  return error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join(".") : undefined,
    message: issue.message,
    code: issue.code,
  }));
}

export function parseOrThrow<T extends z.ZodTypeAny>(
  schema: T,
  input: unknown,
  message = "The request contains invalid information",
): z.infer<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(400, "VALIDATION_ERROR", message, zodDetails(parsed.error));
  }
  return parsed.data;
}

export async function parseJsonBody<T extends z.ZodTypeAny>(
  schema: T,
  raw: unknown,
  message = "The request contains invalid information",
): Promise<z.infer<T>> {
  return parseOrThrow(schema, raw, message);
}

export function parseQuery<T extends z.ZodTypeAny>(
  schema: T,
  query: Record<string, string | string[] | undefined>,
  message = "The request contains invalid query parameters",
): z.infer<T> {
  return parseOrThrow(schema, query, message);
}

export function parseParams<T extends z.ZodTypeAny>(
  schema: T,
  params: Record<string, string>,
  message = "The request contains invalid path parameters",
): z.infer<T> {
  return parseOrThrow(schema, params, message);
}
