import { ApiClientError, apiFetch, errorMessage } from "@/lib/api";
import { serverApiFetch } from "@/lib/server-api";

const allowedPrefixes = [
  "users",
  "user-exports",
  "parties",
  "elections",
  "results",
  "evidence",
  "geography",
  "audit",
  "dashboard",
  "publications",
  "collation",
  "notifications",
  "exports",
  "auth/me",
  "auth/change-password",
] as const;

function isBinaryProxyPath(path: string) {
  return (
    path.includes("/download") ||
    path.endsWith("/logo") ||
    path.includes("/export") ||
    path.startsWith("exports/")
  );
}

const publicAuthPaths = new Set<string>();

function assertAllowed(path: string) {
  const ok = allowedPrefixes.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`),
  );
  if (!ok) {
    throw new ApiClientError(404, "NOT_FOUND", "Unknown administrative API path.");
  }
}

async function proxy(request: Request, pathParts: string[]) {
  const url = new URL(request.url);
  const joined = pathParts.join("/");
  assertAllowed(joined);
  const target = `/api/v1/${joined}${url.search}`;
  const method = request.method.toUpperCase();
  const init: RequestInit = { method };
  const contentType = request.headers.get("content-type");
  if (method !== "GET" && method !== "HEAD") {
    if (contentType?.toLowerCase().includes("multipart/form-data")) {
      init.body = await request.arrayBuffer();
      init.headers = { "content-type": contentType };
    } else {
      const text = await request.text();
      if (text) init.body = text;
    }
  }

  if (publicAuthPaths.has(joined)) {
    const data = await apiFetch<unknown>(target, init);
    return Response.json({ data });
  }

  // Downloads and CSV/XLS exports may return binary or a JSON envelope.
  if (isBinaryProxyPath(joined)) {
    const response = await serverApiFetch<Response>(target, { ...init, raw: true });
    const responseType = response.headers.get("content-type") ?? "";
    if (responseType.includes("application/json")) {
      const body = await response.json();
      if (body && typeof body === "object" && "data" in body) {
        return Response.json({ data: (body as { data: unknown }).data });
      }
      return Response.json(body);
    }
    return new Response(response.body, {
      status: response.status,
      headers: {
        "content-type": responseType || "application/octet-stream",
        ...(response.headers.get("content-disposition")
          ? { "content-disposition": response.headers.get("content-disposition")! }
          : {}),
      },
    });
  }

  const data = await serverApiFetch<unknown>(target, init);
  return Response.json({ data });
}

type Ctx = { params: Promise<{ path: string[] }> };

export async function GET(request: Request, ctx: Ctx) {
  try {
    return await proxy(request, (await ctx.params).path);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, ctx: Ctx) {
  try {
    return await proxy(request, (await ctx.params).path);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request, ctx: Ctx) {
  try {
    return await proxy(request, (await ctx.params).path);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: Request, ctx: Ctx) {
  try {
    return await proxy(request, (await ctx.params).path);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request, ctx: Ctx) {
  try {
    return await proxy(request, (await ctx.params).path);
  } catch (error) {
    return errorResponse(error);
  }
}

function errorResponse(error: unknown) {
  const status = error instanceof ApiClientError && error.status >= 400 ? error.status : 502;
  return Response.json(
    {
      error: {
        code: error instanceof ApiClientError ? error.code : "PROXY_FAILED",
        message: errorMessage(error),
      },
    },
    { status },
  );
}
