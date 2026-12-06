import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, apiFetch } from "@/lib/api";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("API client", () => {
  it("requires a configured base URL", async () => {
    const previousApi = process.env.API_BASE_URL;
    const previousPublic = process.env.NEXT_PUBLIC_API_BASE_URL;
    delete process.env.API_BASE_URL;
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
    vi.stubEnv("API_BASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    try {
      await expect(apiFetch("/api/v1/health")).rejects.toMatchObject({ code: "CONFIG" });
    } finally {
      if (previousApi !== undefined) process.env.API_BASE_URL = previousApi;
      else delete process.env.API_BASE_URL;
      if (previousPublic !== undefined) process.env.NEXT_PUBLIC_API_BASE_URL = previousPublic;
      else delete process.env.NEXT_PUBLIC_API_BASE_URL;
    }
  });

  it("returns data from a successful response", async () => {
    vi.stubEnv("API_BASE_URL", "http://localhost:8787");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ data: { status: "ok", environment: "test" } })),
    );
    await expect(apiFetch("/api/v1/health")).resolves.toEqual({
      status: "ok",
      environment: "test",
    });
  });

  it("surfaces API and network failures", async () => {
    vi.stubEnv("API_BASE_URL", "http://localhost:8787");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          {
            error: {
              code: "INVALID_CREDENTIALS",
              message: "Unable to sign in. Check your User ID and password and try again.",
            },
          },
          { status: 401 },
        ),
      ),
    );
    await expect(apiFetch("/api/v1/auth/login")).rejects.toBeInstanceOf(ApiClientError);

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(apiFetch("/api/v1/health")).rejects.toMatchObject({ code: "NETWORK" });
  });
});
