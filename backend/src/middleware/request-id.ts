import { createMiddleware } from "hono/factory";
import type { AppVariables } from "../shared/types";

const REQUEST_ID_HEADER = "x-request-id";
const MAX_LENGTH = 128;
const VALID_PATTERN = /^[A-Za-z0-9._-]{8,128}$/;

export function createRequestId(): string {
  return crypto.randomUUID();
}

export function normalizeRequestId(incoming: string | undefined): string {
  if (!incoming) return createRequestId();
  const trimmed = incoming.trim();
  if (trimmed.length < 8 || trimmed.length > MAX_LENGTH || !VALID_PATTERN.test(trimmed)) {
    return createRequestId();
  }
  return trimmed;
}

export const requestId = createMiddleware<{ Bindings: Env; Variables: AppVariables }>(
  async (c, next) => {
    const id = normalizeRequestId(c.req.header(REQUEST_ID_HEADER));
    c.set("requestId", id);
    await next();
    c.res.headers.set(REQUEST_ID_HEADER, id);
  },
);
