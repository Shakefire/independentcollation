import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const app = createApp();

describe("CORS policy for public read endpoints and Vercel preview origins", () => {
  it("allows public read requests from any Vercel deployment preview origin without returning localhost", async () => {
    const previewOrigin = "https://erms-public-cidhc26bl-shakefires-projects.vercel.app";
    const prodEnv = {
      ...env,
      ENVIRONMENT: "production",
      ALLOWED_ORIGINS: "https://erms-public-web.vercel.app,https://erms-super-admin.vercel.app",
    } as unknown as Env;

    const res = await app.request(
      "/api/v1/public/elections?page=1&pageSize=50",
      {
        method: "GET",
        headers: { origin: previewOrigin },
      },
      prodEnv,
    );

    expect(res.status).toBe(200);
    const acao = res.headers.get("access-control-allow-origin");
    expect(acao).toBe("*");
    expect(acao).not.toBe("http://localhost:3000");
    expect(res.headers.get("vary") ?? "").toContain("Origin");
  });

  it("allows Vercel preview origins for authenticated API routes and blocks untrusted origins cleanly", async () => {
    const previewAdminOrigin = "https://erms-super-admin-abc123-shakefires-projects.vercel.app";
    const evilOrigin = "https://untrusted-site.example";
    const prodEnv = {
      ...env,
      ENVIRONMENT: "production",
      ALLOWED_ORIGINS: "https://erms-public-web.vercel.app,https://erms-super-admin.vercel.app",
    } as unknown as Env;

    const allowedPreflight = await app.request(
      "/api/v1/auth/login",
      {
        method: "OPTIONS",
        headers: {
          origin: previewAdminOrigin,
          "access-control-request-method": "POST",
        },
      },
      prodEnv,
    );
    expect(allowedPreflight.headers.get("access-control-allow-origin")).toBe(previewAdminOrigin);

    const blockedPreflight = await app.request(
      "/api/v1/auth/login",
      {
        method: "OPTIONS",
        headers: {
          origin: evilOrigin,
          "access-control-request-method": "POST",
        },
      },
      prodEnv,
    );
    const blockedAcao = blockedPreflight.headers.get("access-control-allow-origin");
    expect(blockedAcao).not.toBe(evilOrigin);
    expect(blockedAcao).not.toBe("http://localhost:3000");
  });
});
