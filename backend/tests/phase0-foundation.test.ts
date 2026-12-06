import { env } from "cloudflare:test";
import { z } from "zod";
import { createApp } from "../src/app";
import { normalizeRequestId } from "../src/middleware/request-id";
import { AppError } from "../src/shared/errors";
import { parseOrThrow } from "../src/shared/validation";

const app = createApp();

describe("application foundation", () => {
  it("initializes and registers GET /api/v1/health", async () => {
    const response = await app.request("/api/v1/health", {}, env);
    expect(response.status).toBe(200);
    expect(response.headers.get("allow") ?? "GET").toBeTruthy();
  });

  it("rejects unknown routes with consistent 404 envelope", async () => {
    const response = await app.request("/api/v1/does-not-exist", {}, env);
    expect(response.status).toBe(404);
    const body = await response.json<{
      success: boolean;
      error: { code: string; message: string; details: unknown[] };
      meta: { requestId: string };
    }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.meta.requestId).toMatch(/^[A-Za-z0-9._-]+$/);
    expect(body).not.toHaveProperty("stack");
  });

  it("rejects incorrect methods on health", async () => {
    const response = await app.request("/api/v1/health", { method: "POST" }, env);
    expect(response.status).toBe(404);
  });
});

describe("health", () => {
  it("returns success without probing infrastructure secrets", async () => {
    const response = await app.request("/api/v1/health", {}, env);
    expect(response.status).toBe(200);
    const body = await response.json<{
      success: boolean;
      data: { status: string };
      meta: { requestId: string };
    }>();
    expect(body).toEqual({
      success: true,
      data: { status: "ok" },
      meta: { requestId: body.meta.requestId },
    });
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("SESSION_SECRET");
    expect(serialized).not.toContain("436b75dc");
    expect(serialized).not.toContain("database_id");
  });
});

describe("readiness", () => {
  it("succeeds when D1 answers the probe", async () => {
    const response = await app.request("/api/v1/ready", {}, env);
    expect(response.status).toBe(200);
    const body = await response.json<{
      success: boolean;
      data: { status: string };
      meta: { requestId: string };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("ready");
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("erms-production-db");
    expect(serialized).not.toContain("436b75dc");
  });

  it("returns unavailable when the database probe fails", async () => {
    const broken = createApp();
    const response = await broken.request(
      "/api/v1/ready",
      {},
      {
        ...env,
        DB: {
          prepare() {
            throw new Error("simulated db failure");
          },
        } as unknown as D1Database,
      },
    );
    expect(response.status).toBe(503);
    const body = await response.json<{
      success: boolean;
      error: { code: string; message: string };
    }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("UNAVAILABLE");
    expect(JSON.stringify(body)).not.toContain("simulated db failure");
  });
});

describe("middleware", () => {
  it("generates a request id when none is supplied", async () => {
    const response = await app.request("/api/v1/health", {}, env);
    const headerId = response.headers.get("x-request-id");
    const body = await response.json<{ meta: { requestId: string } }>();
    expect(headerId).toBeTruthy();
    expect(body.meta.requestId).toBe(headerId);
  });

  it("propagates a valid incoming request id", async () => {
    const response = await app.request(
      "/api/v1/health",
      { headers: { "x-request-id": "client-req-12345" } },
      env,
    );
    expect(response.headers.get("x-request-id")).toBe("client-req-12345");
    const body = await response.json<{ meta: { requestId: string } }>();
    expect(body.meta.requestId).toBe("client-req-12345");
  });

  it("replaces an invalid incoming request id", () => {
    expect(normalizeRequestId("bad")).not.toBe("bad");
    expect(normalizeRequestId("has spaces in id!!")).not.toBe("has spaces in id!!");
    expect(normalizeRequestId("valid-request-id-01")).toBe("valid-request-id-01");
  });

  it("sets security headers", async () => {
    const response = await app.request("/api/v1/health", {}, env);
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
  });

  it("hides internal exception messages in production", async () => {
    const probe = createApp();
    const response = await probe.request(
      "/api/v1/ready",
      {},
      {
        ...env,
        ENVIRONMENT: "production",
        DB: {
          prepare() {
            throw new Error("secret stack details");
          },
        } as unknown as D1Database,
      },
    );
    expect(response.status).toBe(503);
    const body = await response.json<{ error: { message: string } }>();
    expect(body.error.message).toBe("Required dependencies are not ready.");
    expect(JSON.stringify(body)).not.toContain("secret stack details");
  });

  it("returns AppError envelopes consistently", async () => {
    const response = await app.request("/api/v1/does-not-exist", { method: "PUT" }, env);
    expect(response.status).toBe(404);
    const body = await response.json<{
      success: false;
      error: { code: string; message: string; details: unknown[] };
      meta: { requestId: string };
    }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.meta.requestId).toBeTruthy();
  });
});

describe("validation foundation", () => {
  const schema = z.object({
    email: z.string().email(),
    count: z.coerce.number().int().positive(),
  });

  it("accepts valid input", () => {
    expect(parseOrThrow(schema, { email: "a@b.co", count: "2" })).toEqual({
      email: "a@b.co",
      count: 2,
    });
  });

  it("rejects invalid input with VALIDATION_ERROR format", () => {
    try {
      parseOrThrow(schema, { email: "nope", count: -1 });
      expect.unreachable("expected throw");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appError = error as AppError;
      expect(appError.code).toBe("VALIDATION_ERROR");
      expect(appError.status).toBe(400);
      expect(appError.details.length).toBeGreaterThan(0);
    }
  });
});

describe("environment isolation", () => {
  it("uses local ENVIRONMENT binding in tests", () => {
    expect(env.ENVIRONMENT).not.toBe("production");
  });

  it("exposes EVIDENCE_BUCKET under the Phase 0 binding name", async () => {
    await expect(env.EVIDENCE_BUCKET.list({ limit: 1 })).resolves.toBeTruthy();
  });
});
