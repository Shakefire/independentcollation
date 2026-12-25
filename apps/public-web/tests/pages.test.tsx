import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SiteHeader } from "@/components/site-header";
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
        if (url.includes("/public/app/android/latest") && !url.includes("/download")) {
          return Response.json({
            success: true,
            data: {
              productName: "Independent Collation",
              packageId: "com.electionresults.field",
              versionName: "1.0.0",
              versionCode: 1,
              fileName: "Independent-Collation.apk",
              contentType: "application/vnd.android.package-archive",
              byteSize: 1024,
              sha256: "ABC",
              uploadedAt: new Date().toISOString(),
              apiBaseUrl: "http://localhost:8787",
              channel: "production",
              downloadPath: "/api/v1/public/app/android/latest/download",
              downloadFileName: "Independent-Collation.apk",
              platformNote: "Android phones",
            },
          });
        }
        if (url.includes("/public/app/android/latest/download")) {
          return new Response(new Uint8Array([1, 2, 3, 4]), {
            status: 200,
            headers: {
              "content-type": "application/vnd.android.package-archive",
              "content-length": "4",
            },
          });
        }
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
        name: /Explore published election results/i,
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

  it("shows Download App as the primary header action", async () => {
    render(<SiteHeader />);
    expect(screen.getByRole("button", { name: /Download App/i })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Search/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Download App/i }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Download Independent Collation/i })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Download APK" })).toBeTruthy();
    });
    const fetchMock = vi.mocked(fetch);
    expect(
      fetchMock.mock.calls.some((call) => String(call[0]).includes("/download")),
    ).toBe(false);

    const clicks = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Download APK" }));
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Download started" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Download started" }));
    expect(clicks).toHaveBeenCalledTimes(1);
    clicks.mockRestore();
  });

  it("displays multiple published elections and filters by election type", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/public/elections?")) {
          return Response.json({
            success: true,
            data: {
              total: 3,
              page: 1,
              pageSize: 50,
              items: [
                {
                  id: "el-pres",
                  name: "SIM Presidential",
                  electionType: "Presidential Election",
                  electionDate: "2026-12-25",
                  year: 2026,
                  coverageLevel: "national",
                  description: null,
                  publishedContestCount: 1,
                  latestPublishedAt: new Date().toISOString(),
                  latestUpdatedAt: new Date().toISOString(),
                },
                {
                  id: "el-gov",
                  name: "SIM Lagos Governorship",
                  electionType: "Governorship Election",
                  electionDate: "2026-12-25",
                  year: 2026,
                  coverageLevel: "state",
                  description: null,
                  publishedContestCount: 1,
                  latestPublishedAt: new Date().toISOString(),
                  latestUpdatedAt: new Date().toISOString(),
                },
                {
                  id: "el-lga",
                  name: "SIM Ikeja LGA Chair",
                  electionType: "Local Government Election",
                  electionDate: "2026-12-25",
                  year: 2026,
                  coverageLevel: "lga",
                  description: null,
                  publishedContestCount: 1,
                  latestPublishedAt: new Date().toISOString(),
                  latestUpdatedAt: new Date().toISOString(),
                },
              ],
              updatedAt: new Date().toISOString(),
              cacheControl: "public, max-age=30",
            },
          });
        }
        if (url.includes("/public/elections/el-pres")) {
          return Response.json({
            success: true,
            data: {
              election: { id: "el-pres", name: "SIM Presidential" },
              contests: [{ id: "c-pres", electionId: "el-pres", name: "President" }],
            },
          });
        }
        return Response.json({ success: false }, { status: 404 });
      }),
    );

    render(<Landing />);
    await waitFor(() => {
      expect(screen.getByText(/Showing 3 of 3 published elections/i)).toBeTruthy();
    });
    expect(screen.getByRole("tab", { name: /Governorship Election \(1\)/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Governorship Election \(1\)/i }));
    expect(screen.getByText(/Showing 1 of 3 published elections/i)).toBeTruthy();
    expect(screen.getAllByText("SIM Lagos Governorship").length).toBeGreaterThanOrEqual(1);
  });
});
