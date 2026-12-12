import { afterEach, describe, expect, it, vi } from "vitest";
import { serviceStatus } from "@/lib/api";
import {
  PublicApiError,
  formatCoveragePercent,
  isUnpublishedResultError,
} from "@/lib/public-api";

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

  it("does not treat a network failure as an unpublished election", () => {
    const network = new PublicApiError(0, "NETWORK", "The results service could not be reached.");
    const unpublished = new PublicApiError(404, "NOT_PUBLISHED", "This election has no active published results.");
    expect(isUnpublishedResultError(network)).toBe(false);
    expect(isUnpublishedResultError(unpublished)).toBe(true);
    expect(formatCoveragePercent(0, 1)).toBe("<0.1%");
    expect(formatCoveragePercent(0, 0)).toBe("0%");
    expect(formatCoveragePercent(6.3, 1)).toBe("6.3%");
  });
});
