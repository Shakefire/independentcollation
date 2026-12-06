import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Landing } from "@/features/home/landing";
import { SearchPage } from "@/features/search/search-page";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

describe("public pages", () => {
  beforeEach(() => {
    push.mockReset();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/public/elections?") && !url.includes("/contests")) {
          return Response.json({
            success: true,
            data: {
              total: 0,
              page: 1,
              pageSize: 50,
              items: [],
              updatedAt: new Date().toISOString(),
              cacheControl: "public, max-age=30",
            },
          });
        }
        if (url.includes("/public/search")) {
          return Response.json({
            success: true,
            data: {
              total: 0,
              page: 1,
              pageSize: 20,
              elections: [],
              contests: [],
              geography: [],
              updatedAt: new Date().toISOString(),
              cacheControl: "public, max-age=30",
            },
          });
        }
        return Response.json(
          { success: false, error: { code: "NOT_FOUND", message: "Not found." } },
          { status: 404 },
        );
      }),
    );
    process.env.NEXT_PUBLIC_API_BASE_URL = "http://localhost:8787";
  });

  it("renders the public homepage with election selectors", async () => {
    render(<Landing />);
    expect(
      screen.getByRole("heading", {
        name: /Find and explore officially published election results/i,
      }),
    ).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Published Elections$/i })).toBeTruthy();
    });
  });

  it("renders no-results search state", async () => {
    render(<SearchPage query="zzzz-not-an-election" />);
    await waitFor(() => {
      expect(screen.getByText(/No results found/i)).toBeTruthy();
    });
  });
});
