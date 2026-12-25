import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicAggregateResult, PublicPublishedContest, PublicPublishedElection } from "@election/api-contracts";
import { SiteHeader } from "@/components/site-header";
import { Landing } from "@/features/home/landing";
import { ResultsWorkspace } from "@/features/results/results-workspace";
import { SearchPage } from "@/features/search/search-page";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const sampleElections: PublicPublishedElection[] = [
  {
    id: "el-pres",
    name: "[SYNTHETIC TEST] 2026 Presidential Election (Multi-State)",
    electionType: "Presidential Election",
    electionDate: "2026-12-12",
    year: 2026,
    coverageLevel: "national",
    description: "Synthetic test dataset",
    publishedContestCount: 1,
    latestPublishedAt: "2026-12-12T20:17:43.488Z",
    latestUpdatedAt: "2026-12-12T20:17:43.488Z",
    summary: {
      publishedPollingUnits: 50,
      expectedPollingUnits: 176846,
      unpublishedPollingUnits: 176796,
      coveragePercent: 0,
      totalValidVotes: 7891,
      totalVotesCast: 8014,
      leadingParty: {
        partyId: "p-aac",
        partyAcronym: "AAC",
        partyName: "African Action Congress",
        votes: 3513,
        percentage: 44.5,
      },
      primaryContestId: "c-pres",
      primaryContestName: "President of the Federal Republic",
      primaryPosition: "President",
      primaryConstituency: null,
      electionCategory: "Presidential Election",
      jurisdictionLabel: "Nigeria (36 States & FCT)",
      scopeLabel: "National",
      defaultLocation: { level: "national", label: "Nigeria" },
      isSynthetic: true,
      hasPublicEvidence: true,
    },
  },
  {
    id: "el-gov",
    name: "[SYNTHETIC TEST] 2026 Lagos Governorship Election",
    electionType: "Governorship Election",
    electionDate: "2026-12-12",
    year: 2026,
    coverageLevel: "state",
    description: "Synthetic test dataset",
    publishedContestCount: 1,
    latestPublishedAt: "2026-12-12T20:17:59.246Z",
    latestUpdatedAt: "2026-12-12T20:17:59.246Z",
    summary: {
      publishedPollingUnits: 12,
      expectedPollingUnits: 13325,
      unpublishedPollingUnits: 13313,
      coveragePercent: 0.1,
      totalValidVotes: 1884,
      totalVotesCast: 1914,
      leadingParty: {
        partyId: "p-aac",
        partyAcronym: "AAC",
        partyName: "African Action Congress",
        votes: 829,
        percentage: 44,
      },
      primaryContestId: "c-gov",
      primaryContestName: "Lagos State Governor",
      primaryPosition: "Governor",
      primaryConstituency: null,
      electionCategory: "Governorship Election",
      jurisdictionLabel: "Lagos State",
      scopeLabel: "State",
      defaultLocation: { level: "state", stateId: "st-24", label: "Lagos State" },
      isSynthetic: true,
      hasPublicEvidence: true,
    },
  },
  {
    id: "el-councillor",
    name: "[SYNTHETIC TEST] 2026 Akko Ward Councillor (Gombe)",
    electionType: "Local Government Election",
    electionDate: "2026-12-12",
    year: 2026,
    coverageLevel: "ward",
    description: "Synthetic test dataset",
    publishedContestCount: 1,
    latestPublishedAt: "2026-12-12T20:18:06.538Z",
    latestUpdatedAt: "2026-12-12T20:18:06.538Z",
    summary: {
      publishedPollingUnits: 6,
      expectedPollingUnits: 32,
      unpublishedPollingUnits: 26,
      coveragePercent: 18.8,
      totalValidVotes: 978,
      totalVotesCast: 993,
      leadingParty: {
        partyId: "p-aac",
        partyAcronym: "AAC",
        partyName: "African Action Congress",
        votes: 358,
        percentage: 36.6,
      },
      primaryContestId: "c-councillor",
      primaryContestName: "Akko Ward Councillor",
      primaryPosition: "Councillor",
      primaryConstituency: null,
      electionCategory: "Councillorship Election",
      jurisdictionLabel: "Akko Ward, Akko LGA, Gombe State",
      scopeLabel: "Ward",
      defaultLocation: { level: "ward", wardId: "ward-15-01-01", label: "Akko Ward" },
      isSynthetic: true,
      hasPublicEvidence: true,
    },
  },
];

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
              uploadedAt: "2026-12-12T10:00:00.000Z",
              apiBaseUrl: "http://localhost:8787",
              channel: "production",
              downloadPath: "/api/v1/public/app/android/latest/download",
              downloadFileName: "Independent-Collation.apk",
              platformNote: "Android phones",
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
              updatedAt: "2026-12-12T20:18:06.538Z",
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
              updatedAt: "2026-12-12T20:18:06.538Z",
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

  it("renders the IReV-inspired Election Results landing page without a duplicated election dropdown", async () => {
    render(<Landing />);
    expect(screen.getByRole("heading", { name: /^Election Results$/i })).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Published Elections$/i })).toBeTruthy();
    });
    // Ensure there is no duplicated <select> dropdown above the published elections list
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("renders no-results search state", async () => {
    render(<SearchPage query="zzzz-not-an-election" />);
    await waitFor(() => {
      expect(screen.getByText(/No results found/i)).toBeTruthy();
    });
  });

  it("shows only brand mark and Download App in the header navbar (without Results or Polling Unit Lookup)", async () => {
    render(<SiteHeader />);
    expect(screen.queryByRole("link", { name: /^Results$/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /Polling Unit Lookup/i })).toBeNull();
    const downloadBtn = screen.getByRole("button", { name: /Download App/i });
    fireEvent.click(downloadBtn);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Download Independent Collation/i })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Download APK" })).toBeTruthy();
    });

    const clicks = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Download APK" }));
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Download started" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Download started" }));
    expect(clicks).toHaveBeenCalledTimes(1);
    clicks.mockRestore();
  });

  it("displays deduplicated portalStats, accurate categories, multi-contest breakdown label, no synthetic warnings, and category filtering", async () => {
    const multiContestSenate: PublicPublishedElection = {
      ...sampleElections[1]!,
      id: "el-senate",
      name: "[SYNTHETIC TEST] 2026 Senate Elections (Enugu & Kaduna)",
      electionType: "National Assembly Election",
      publishedContestCount: 2,
      summary: {
        ...sampleElections[1]!.summary!,
        electionCategory: "Senate Election",
        scopeLabel: "Senatorial District",
        jurisdictionLabel: "Enugu & Kaduna Senatorial Districts",
        publishedPollingUnits: 16,
        expectedPollingUnits: 1199,
        unpublishedPollingUnits: 1183,
        coveragePercent: 1.3,
        totalValidVotes: 2527,
        leadingParty: null,
      },
    };
    const items = [...sampleElections, multiContestSenate];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/public/elections?")) {
          return Response.json({
            success: true,
            data: {
              total: items.length,
              page: 1,
              pageSize: 50,
              items,
              portalStats: {
                publishedElections: 4,
                publishedContests: 5,
                distinctPublishedPollingUnits: 52,
                publishedSubmissions: 84,
                totalValidVotes: 13280,
                latestPublishedAt: "2026-12-12T20:18:06.538Z",
              },
              updatedAt: "2026-12-12T20:18:06.538Z",
              cacheControl: "public, max-age=30",
            },
          });
        }
        return Response.json({ success: false }, { status: 404 });
      }),
    );

    render(<Landing />);
    await waitFor(() => {
      expect(screen.getByText(/Showing 4 of 4/i)).toBeTruthy();
    });
    // No synthetic test notices or badges rendered
    expect(screen.queryByText(/Test Environment/i)).toBeNull();
    expect(screen.queryByText(/Synthetic Test/i)).toBeNull();
    // Deduplicated distinct polling units shown from backend portalStats (52, not 84)
    expect(screen.getByText("52")).toBeTruthy();
    expect(screen.getByText(/84 contest returns/i)).toBeTruthy();
    // Multi-contest election avoids combining unrelated contest totals
    expect(screen.getByText(/Multiple contests — explore for breakdown/i)).toBeTruthy();
    // Ward councillor classified accurately as Councillorship Election
    expect(screen.getByRole("tab", { name: /Councillorship Election \(1\)/i })).toBeTruthy();
    expect(screen.getByText(/50 \/ 176,846 PUs/i)).toBeTruthy();
    expect(screen.getByText(/18\.8%/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /Councillorship Election \(1\)/i }));
    expect(screen.getByText(/Showing 1 of 4/i)).toBeTruthy();
    expect(screen.getAllByText(/2026 Akko Ward Councillor \(Gombe\)/i).length).toBeGreaterThanOrEqual(1);
  });

  it("renders polling-unit result sheet with FCT Area Council label and EC8A viewer", async () => {
    const fctElection: PublicPublishedElection = {
      id: "el-fct",
      name: "[SYNTHETIC TEST] 2026 Abaji Area Council Chairmanship (FCT)",
      electionType: "FCT Area Council Election",
      electionDate: "2026-12-12",
      year: 2026,
      coverageLevel: "lga",
      description: "Synthetic test dataset",
      publishedContestCount: 1,
      latestPublishedAt: "2026-12-12T20:18:05.879Z",
      latestUpdatedAt: "2026-12-12T20:18:05.879Z",
      summary: {
        publishedPollingUnits: 6,
        expectedPollingUnits: 135,
        unpublishedPollingUnits: 129,
        coveragePercent: 4.4,
        totalValidVotes: 990,
        totalVotesCast: 1005,
        leadingParty: null,
        primaryContestId: "c-fct",
        primaryContestName: "Abaji Area Council Chairperson",
        primaryPosition: "Area Council Chairperson",
        primaryConstituency: null,
        electionCategory: "FCT Area Council Chairmanship Election",
        jurisdictionLabel: "Abaji Area Council, FCT",
        scopeLabel: "FCT Area Council",
        defaultLocation: { level: "lga", lgaId: "lga-37-01", label: "Abaji Area Council" },
        isSynthetic: true,
        hasPublicEvidence: true,
      },
    };
    const fctContest: PublicPublishedContest = {
      id: "c-fct",
      electionId: "el-fct",
      name: "Abaji Area Council Chairperson",
      position: "Area Council Chairperson",
      constituency: null,
      publicationId: "pub-1",
      publishedAt: "2026-12-12T20:18:05.879Z",
      updatedAt: "2026-12-12T20:18:05.879Z",
      includeReportingProgress: true,
      includePublicEvidence: true,
      version: 1,
      scopeLabel: "FCT Area Council",
      jurisdictionLabel: "Abaji Area Council, FCT",
    };
    const puAggregate: PublicAggregateResult = {
      election: fctElection,
      contest: fctContest,
      location: {
        level: "polling_unit",
        id: "pu-37-01-01-001",
        name: "Ung. Maikano I",
        code: "001",
        breadcrumbs: [
          { level: "national", id: null, name: "Nigeria" },
          { level: "state", id: "st-37", name: "FCT" },
          { level: "lga", id: "lga-37-01", name: "Abaji" },
          { level: "ward", id: "ward-37-01-01", name: "Abaji Central" },
          { level: "polling_unit", id: "pu-37-01-01-001", name: "Ung. Maikano I" },
        ],
      },
      publicationStatus: "PUBLISHED",
      partyResults: [
        {
          partyId: "p1",
          partyName: "Action Democratic Party",
          partyAcronym: "ADP",
          votes: 90,
          percentage: 60,
          logoDownloadPath: null,
        },
        {
          partyId: "p2",
          partyName: "African Action Congress",
          partyAcronym: "AAC",
          votes: 60,
          percentage: 40,
          logoDownloadPath: null,
        },
      ],
      voterStatistics: {
        registeredVoters: 400,
        accreditedVoters: 200,
        ballotPapersIssued: 190,
        unusedBallotPapers: 35,
        spoiltBallotPapers: 2,
        rejectedBallots: 3,
        totalValidVotes: 150,
        totalVotesCast: 153,
      },
      coverage: {
        expectedPollingUnits: 1,
        publishedPollingUnits: 1,
        unpublishedPollingUnits: 0,
        coveragePercent: 100,
        reportingProgressPublic: true,
        note: "Published",
      },
      children: [],
      pollingUnitResult: {
        submissionId: "sub-1",
        submissionReference: "RS-20261212-TEST001",
        publishedAt: "2026-12-12T20:18:05.879Z",
        stateName: "FCT",
        lgaName: "Abaji",
        wardName: "Abaji Central",
        pollingUnitName: "Ung. Maikano I",
        pollingUnitCode: "001",
      },
      leadingParty: {
        partyId: "p1",
        partyName: "Action Democratic Party",
        partyAcronym: "ADP",
        votes: 90,
        percentage: 60,
        logoDownloadPath: null,
      },
      updatedAt: "2026-12-12T20:18:05.879Z",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/results?")) {
          return Response.json({ success: true, data: puAggregate });
        }
        if (url.includes("/evidence")) {
          return Response.json({
            success: true,
            data: {
              items: [
                {
                  id: "ev-1",
                  evidenceType: "EC8A_IMAGE",
                  originalFilename: "ec8a-abaji-001.jpg",
                  mimeType: "image/jpeg",
                  fileSizeBytes: 24576,
                  verifiedAt: "2026-12-12T20:17:00.000Z",
                  downloadPath: "/api/v1/public/evidence/ev-1/download",
                },
              ],
            },
          });
        }
        return Response.json({ success: false }, { status: 404 });
      }),
    );

    render(
      <ResultsWorkspace
        election={fctElection}
        contests={[fctContest]}
        contestId="c-fct"
        loc="pu:pu-37-01-01-001"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/RS-20261212-TEST001/i)).toBeTruthy();
    });
    // FCT uses "Area Council" and "FCT" (never "Abaji LGA · FCT State")
    expect(screen.getAllByText(/Abaji Area Council, FCT/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/FCT State/i)).toBeNull();
    // EC8A viewer controls rendered with zoom & original sheet image
    expect(screen.getByText(/Polling-Unit Result Sheet \(Form EC8A\)/i)).toBeTruthy();
    expect(screen.getByText(/ec8a-abaji-001\.jpg/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Full size/i })).toBeTruthy();
  });
});
