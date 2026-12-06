import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ErrorDetail } from "../errors";

type ResponseMeta = {
  requestId: string;
};

function meta(c: Context): ResponseMeta {
  const requestId = (c.get("requestId") as string | undefined) ?? "unknown";
  return { requestId };
}

export function ok<T>(c: Context, data: T, status: ContentfulStatusCode = 200) {
  return c.json(
    {
      success: true as const,
      data,
      meta: meta(c),
    },
    status,
  );
}

export function fail(
  c: Context,
  status: ContentfulStatusCode,
  code: string,
  message: string,
  details: ErrorDetail[] = [],
) {
  return c.json(
    {
      success: false as const,
      error: {
        code,
        message,
        details,
      },
      meta: meta(c),
    },
    status,
  );
}
