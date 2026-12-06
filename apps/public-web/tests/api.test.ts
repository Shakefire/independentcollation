import { afterEach, describe, expect, it, vi } from "vitest";
import { serviceStatus } from "@/lib/api";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("public API status", () => {
  it("reports available when the health endpoint succeeds", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://localhost:8787");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ data: { status: "ok", environment: "test" } })),
    );
    await expect(serviceStatus()).resolves.toBe("available");
  });

  it("reports unavailable when the API cannot be reached", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://localhost:8787");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(serviceStatus()).resolves.toBe("unavailable");
  });

  it("reports unavailable when the API base URL is missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    await expect(serviceStatus()).resolves.toBe("unavailable");
  });
});
