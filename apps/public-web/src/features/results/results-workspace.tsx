"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  PublicAggregateResult,
  PublicEvidenceItem,
  PublicGeoChild,
  PublicPublishedContest,
  PublicPublishedElection,
} from "@election/api-contracts";
import {
  ArrowLeftIcon,
  ExternalLinkIcon,
  MapPinIcon,
  RefreshCwIcon,
  SearchIcon,
} from "@/components/icons/lucide-public";
import { EvidenceViewer } from "@/components/results/evidence-viewer";
import { QuickViewModal } from "@/components/results/quick-view-modal";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingBlock } from "@/components/ui/loading-block";
import { apiBaseUrl } from "@/lib/api";
import {
  cleanElectionTitle,
  decodePublicLocation,
  describePublicFailure,
  encodePublicLocation,
  fetchAggregate,
  fetchPublicEvidence,
  formatAdminAreaName,
  formatCoveragePercent,
  formatDate,
  formatDateTime,
  formatNumber,
  formatStateLabel,
  isFctLabel,
} from "@/lib/public-api";

const REGION_OPTIONS = [
  { id: "all", label: "All zones" },
  { id: "north-central", label: "North Central" },
  { id: "north-east", label: "North East" },
  { id: "north-west", label: "North West" },
  { id: "south-east", label: "South East" },
  { id: "south-south", label: "South South" },
  { id: "south-west", label: "South West" },
] as const;

function locationQueryFromLoc(loc: string) {
  const decoded = decodePublicLocation(loc);
  return {
    level: decoded.level,
    regionId: decoded.regionId,
    stateId: decoded.stateId,
    lgaId: decoded.lgaId,
    wardId: decoded.wardId,
    pollingUnitId: decoded.pollingUnitId,
  };
}

function childLoc(child: PublicGeoChild, parentLoc: string): string {
  const parent = decodePublicLocation(parentLoc);
  if (child.level === "region") return encodePublicLocation({ level: "region", regionId: child.id });
  if (child.level === "state") {
    return encodePublicLocation({
      level: "state",
      regionId: child.regionId ?? parent.regionId,
      stateId: child.id,
    });
  }
  if (child.level === "lga") {
    return encodePublicLocation({
      level: "lga",
      regionId: parent.regionId,
      stateId: child.stateId ?? parent.stateId,
      lgaId: child.id,
    });
  }
  if (child.level === "ward") {
    return encodePublicLocation({
      level: "ward",
      regionId: parent.regionId,
      stateId: parent.stateId,
      lgaId: parent.lgaId,
      wardId: child.id,
    });
  }
  return encodePublicLocation({
    level: "polling_unit",
    regionId: parent.regionId,
    stateId: parent.stateId,
    lgaId: parent.lgaId,
    wardId: parent.wardId,
    pollingUnitId: child.id,
  });
}

function crumbToLoc(crumb: PublicAggregateResult["location"]["breadcrumbs"][number]): string {
  return encodePublicLocation({
    level: crumb.level,
    regionId: crumb.level === "region" ? crumb.id : undefined,
    stateId: crumb.level === "state" ? crumb.id : undefined,
    lgaId: crumb.level === "lga" ? crumb.id : undefined,
    wardId: crumb.level === "ward" ? crumb.id : undefined,
    pollingUnitId: crumb.level === "polling_unit" ? crumb.id : undefined,
  });
}

function levelListHeading(level: string, count: number, firstChild?: PublicGeoChild): string {
  if (firstChild?.level === "state") return `${count} States & FCT`;
  if (firstChild?.level === "region") return `${count} Geopolitical Zones`;
  if (firstChild?.level === "lga") {
    return `${count} ${firstChild.isFct ? "Area Councils" : "LGAs"}`;
  }
  if (firstChild?.level === "ward") return `${count} Wards / RA`;
  if (firstChild?.level === "polling_unit") {
    return `${count} Polling Unit${count === 1 ? "" : "s"}`;
  }
  return level === "ward" ? "Polling Units" : "Locations";
}

function rowActionLabel(child: PublicGeoChild): string {
  if (child.level === "region") return "View States";
  if (child.level === "state") return child.isFct ? "View Area Councils" : "View LGAs";
  if (child.level === "lga") return "View Wards";
  if (child.level === "ward") return "Polling units";
  return "Open";
}

export function ResultsWorkspace({
  election,
  contests,
  contestId,
  loc,
}: {
  election: PublicPublishedElection;
  contests: PublicPublishedContest[];
  contestId: string;
  loc: string;
}) {
  const router = useRouter();
  const [data, setData] = useState<PublicAggregateResult | null>(null);
  const [evidence, setEvidence] = useState<PublicEvidenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"locations" | "results">("locations");
  const [geoSearch, setGeoSearch] = useState("");
  const [regionFilter, setRegionFilter] = useState<string>("all");
  const [onlyWithPublished, setOnlyWithPublished] = useState(false);
  const [quickViewPu, setQuickViewPu] = useState<{
    id: string;
    name: string;
    code?: string | null;
  } | null>(null);

  const contest = contests.find((item) => item.id === contestId) ?? contests[0];

  const load = useCallback(async () => {
    if (!contest) return;
    setLoading(true);
    setError(null);
    try {
      const aggregate = await fetchAggregate(
        election.id,
        contest.id,
        locationQueryFromLoc(loc),
      );
      setData(aggregate);
      const puId = aggregate.location.level === "polling_unit" ? aggregate.location.id : null;
      if (puId) {
        const ev = await fetchPublicEvidence(election.id, contest.id, puId).catch(() => ({
          items: [] as PublicEvidenceItem[],
        }));
        setEvidence(ev.items);
      } else {
        setEvidence([]);
      }
    } catch (err) {
      const failure = describePublicFailure(err);
      setError(`${failure.title} ${failure.description}`);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [contest, election.id, loc]);

  useEffect(() => {
    setGeoSearch("");
    setRegionFilter("all");
    setOnlyWithPublished(false);
    setActiveTab("locations");
    setQuickViewPu(null);
    void load();
  }, [load]);

  function navigate(next: { contestId?: string; loc?: string }) {
    const targetContest =
      contests.find((c) => c.id === (next.contestId ?? contest?.id)) ?? contest;
    const defaultForContest = targetContest?.defaultLocation
      ? encodePublicLocation(targetContest.defaultLocation)
      : "national";
    const nextLoc = next.loc ?? (next.contestId ? defaultForContest : loc);
    router.push(`/results/${election.id}?contest=${targetContest?.id ?? ""}&loc=${nextLoc}`);
  }

  const primaryChildren = useMemo(() => {
    if (!data) return [];
    if (data.location.level === "national" && data.stateChildren && data.stateChildren.length > 0) {
      return data.stateChildren;
    }
    return data.children;
  }, [data]);

  const isNationalStateView = Boolean(
    data && data.location.level === "national" && data.stateChildren && data.stateChildren.length > 0,
  );

  const filteredChildren = useMemo(() => {
    const needle = geoSearch.trim().toLowerCase();
    return primaryChildren.filter((child) => {
      if (isNationalStateView && regionFilter !== "all" && child.regionId !== regionFilter) {
        return false;
      }
      if (onlyWithPublished && child.publishedPollingUnits <= 0) return false;
      if (!needle) return true;
      return (
        child.name.toLowerCase().includes(needle) ||
        (child.code ?? "").toLowerCase().includes(needle) ||
        child.id.toLowerCase().includes(needle)
      );
    });
  }, [primaryChildren, isNationalStateView, regionFilter, onlyWithPublished, geoSearch]);

  if (!contest) {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-8">
        <EmptyState
          title="No published contests are available for this election."
          description="This election has no contests with an active publication."
          actionHref="/"
          actionLabel="Back to Select Election"
        />
      </main>
    );
  }

  const isPu = data?.location.level === "polling_unit";
  const breadcrumbs = data?.location.breadcrumbs ?? [];
  const parentCrumb = breadcrumbs.length > 1 ? breadcrumbs[breadcrumbs.length - 2] : null;
  const submitted = data?.coverage?.publishedPollingUnits ?? 0;
  const expected = data?.coverage?.expectedPollingUnits ?? 0;
  const pct = data?.coverage?.coveragePercent ?? 0;
  const uploadedBarPct = expected > 0 ? Math.min(100, Math.max(submitted > 0 ? 3 : 0, (submitted / expected) * 100)) : 0;

  return (
    <main className="mx-auto w-full max-w-5xl px-3 py-6 sm:px-6 sm:py-8">
      <div className="rounded-md bg-white px-4 py-6 shadow-sm sm:px-8 sm:py-8">
        {/* Top Back Link & Clean Breadcrumb */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 font-medium text-pine hover:underline"
          >
            <ArrowLeftIcon size={14} /> All Elections
          </Link>

          {parentCrumb ? (
            <button
              type="button"
              onClick={() => navigate({ loc: crumbToLoc(parentCrumb) })}
              className="inline-flex items-center gap-1 font-medium text-pine hover:underline"
            >
              <ArrowLeftIcon size={13} /> Back to {parentCrumb.name}
            </button>
          ) : null}
        </div>

        {/* Bold Green IReV Election Title */}
        <h1 className="mt-4 text-xl font-semibold tracking-tight text-pine sm:text-2xl">
          {cleanElectionTitle(election.name)} — {formatDate(election.electionDate)}
        </h1>

        {/* Multi-Contest Switcher (Only when election has >1 published contest) */}
        {contests.length > 1 ? (
          <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Select contest">
            {contests.map((item) => {
              const active = item.id === contest.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => navigate({ contestId: item.id })}
                  className={`min-h-9 rounded border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-pine bg-pine text-white"
                      : "border-line bg-surface text-ink hover:bg-pine-soft"
                  }`}
                >
                  {cleanElectionTitle(item.name)}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="mt-1 text-sm text-muted">
            {cleanElectionTitle(contest.name)}
            {contest.jurisdictionLabel ? ` · ${contest.jurisdictionLabel}` : ""}
          </p>
        )}

        {/* Breadcrumb Path */}
        {breadcrumbs.length > 1 ? (
          <nav aria-label="Location breadcrumb" className="mt-3">
            <ol className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
              {breadcrumbs.map((crumb, index) => {
                const isLast = index === breadcrumbs.length - 1;
                return (
                  <li key={`${crumb.level}-${crumb.id ?? "root"}`} className="flex items-center gap-1.5">
                    {index > 0 ? <span>/</span> : null}
                    {isLast ? (
                      <span className="font-semibold text-ink">{crumb.name}</span>
                    ) : (
                      <button
                        type="button"
                        className="text-pine hover:underline"
                        onClick={() => navigate({ loc: crumbToLoc(crumb) })}
                      >
                        {crumb.name}
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
        ) : null}

        {loading ? <LoadingBlock label="Loading election results..." /> : null}

        {!loading && error ? (
          <div className="mt-6 rounded border border-line bg-surface p-6">
            <p className="font-semibold text-ink">Unable to load published results</p>
            <p className="mt-1 text-sm text-muted">{error}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-4 inline-flex min-h-9 items-center gap-1.5 rounded bg-pine px-4 text-xs font-semibold text-white"
            >
              <RefreshCwIcon size={14} /> Refresh
            </button>
          </div>
        ) : null}

        {!loading && !error && data ? (
          isPu ? (
            <PollingUnitDetailView data={data} contest={contest} evidence={evidence} />
          ) : (
            <div className="mt-6 space-y-8">
              {/* IReV 3-Part Stats Header (Screens 2–4) */}
              {data.coverage ? (
                <section
                  aria-label="Result statistics"
                  className="grid gap-5 md:grid-cols-[200px_minmax(0,1fr)_220px] md:items-center"
                >
                  {/* Left: Result Stats grey card */}
                  <div className="rounded-md bg-[#e9ecef] p-4">
                    <p className="text-sm font-medium text-ink">Result Stats</p>
                    <div className="mt-3 border-t border-black/10 pt-3">
                      <p className="text-xs text-muted">Total submitted results</p>
                      <p className="mt-0.5 text-2xl font-semibold text-ink">
                        {formatNumber(submitted)}
                      </p>
                    </div>
                    <div className="mt-3 border-t border-black/10 pt-2.5 text-xs font-medium text-ink">
                      Out of {formatNumber(expected)}
                    </div>
                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        onClick={() => void load()}
                        className="inline-flex min-h-8 items-center gap-1.5 rounded border border-line bg-white px-3 text-xs font-medium text-ink shadow-xs hover:bg-surface"
                      >
                        <RefreshCwIcon size={13} /> Refresh
                      </button>
                    </div>
                  </div>

                  {/* Middle: Clean Horizontal Bar Visual (Uploaded vs Expected) */}
                  <div className="space-y-3 px-1">
                    <p className="text-xs font-semibold text-ink">Uploaded results</p>
                    <div className="space-y-3">
                      <div>
                        <div className="mb-1 flex items-center justify-between text-xs text-muted">
                          <span>Uploaded</span>
                          <span className="font-mono font-semibold text-ink">
                            {formatNumber(submitted)}
                          </span>
                        </div>
                        <div className="h-7 w-full overflow-hidden rounded-xs bg-surface">
                          <div
                            className="h-full bg-pine-bright transition-all"
                            style={{ width: `${uploadedBarPct}%` }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="mb-1 flex items-center justify-between text-xs text-muted">
                          <span>Expected</span>
                          <span className="font-mono font-semibold text-ink">
                            {formatNumber(expected)}
                          </span>
                        </div>
                        <div className="h-7 w-full overflow-hidden rounded-xs bg-surface">
                          <div className="h-full w-full bg-pine" />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right: Percentage Uploaded Green Card */}
                  <div className="space-y-2">
                    <div className="rounded-md bg-pine-bright px-4 py-5 text-right text-white">
                      <p className="text-xs font-medium text-white/90">Percentage uploaded</p>
                      <p className="mt-1 text-2xl font-bold">
                        {formatCoveragePercent(pct, submitted)}
                      </p>
                    </div>
                    <div className="text-right text-xs text-muted">
                      <p>Last updated</p>
                      <p className="font-medium text-ink">{formatDateTime(data.updatedAt)}</p>
                    </div>
                  </div>
                </section>
              ) : null}

              {/* Clean 2-Tab Switcher: Browse Locations (IReV default) vs Aggregated Party Totals */}
              <div className="border-b border-line">
                <div className="flex gap-6" role="tablist" aria-label="View mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "locations"}
                    onClick={() => setActiveTab("locations")}
                    className={`border-b-2 pb-2.5 text-sm font-semibold transition-colors ${
                      activeTab === "locations"
                        ? "border-pine text-pine"
                        : "border-transparent text-muted hover:text-ink"
                    }`}
                  >
                    {levelListHeading(
                      data.location.level,
                      primaryChildren.length,
                      primaryChildren[0],
                    )}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "results"}
                    onClick={() => setActiveTab("results")}
                    className={`border-b-2 pb-2.5 text-sm font-semibold transition-colors ${
                      activeTab === "results"
                        ? "border-pine text-pine"
                        : "border-transparent text-muted hover:text-ink"
                    }`}
                  >
                    Party Results ({formatNumber(data.voterStatistics.totalValidVotes)} valid votes)
                  </button>
                </div>
              </div>

              {activeTab === "locations" ? (
                <section aria-label="Location drill-down" className="space-y-4">
                  {/* Context Heading (IReV Screen 3/4 style: LGA: ZURMI / Ward / RA: BOKO) */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      {data.location.level === "lga" ? (
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                          {isFctLabel(
                            data.location.breadcrumbs.find((b) => b.level === "state")?.name,
                          )
                            ? "Area Council"
                            : "LGA"}
                          : {data.location.name}
                        </p>
                      ) : data.location.level === "ward" ? (
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                          Ward / RA: {data.location.name}
                        </p>
                      ) : data.location.level === "state" ? (
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                          {formatStateLabel(data.location.name, data.location.id)}
                        </p>
                      ) : null}
                      <h2 className="mt-0.5 text-base font-medium text-ink">
                        {levelListHeading(
                          data.location.level,
                          filteredChildren.length,
                          primaryChildren[0],
                        )}
                      </h2>
                    </div>

                    {primaryChildren.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="relative block">
                          <span className="sr-only">Filter locations</span>
                          <SearchIcon
                            size={14}
                            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
                          />
                          <input
                            type="search"
                            value={geoSearch}
                            onChange={(e) => setGeoSearch(e.target.value)}
                            placeholder="Filter by name or code..."
                            className="min-h-9 rounded border border-line bg-white pl-8 pr-3 text-xs text-ink outline-none focus:border-pine"
                          />
                        </label>
                        {primaryChildren[0]?.level !== "polling_unit" ? (
                          <button
                            type="button"
                            onClick={() => setOnlyWithPublished((v) => !v)}
                            className={`min-h-9 rounded border px-2.5 text-xs font-medium ${
                              onlyWithPublished
                                ? "border-pine bg-pine text-white"
                                : "border-line bg-white text-ink hover:bg-surface"
                            }`}
                          >
                            With uploaded results
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {/* Zone Filter Pills on National Presidential State View */}
                  {isNationalStateView ? (
                    <div className="-mx-4 px-4 sm:mx-0 sm:px-0">
                      <div className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
                        {REGION_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setRegionFilter(opt.id)}
                            className={`min-h-8 shrink-0 whitespace-nowrap rounded border px-2.5 text-xs font-medium ${
                              regionFilter === opt.id
                                ? "border-pine bg-pine text-white"
                                : "border-line bg-white text-muted hover:text-ink"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {/* Spacious IReV Drill-Down Rows */}
                  {primaryChildren.length === 0 ? (
                    <p className="rounded bg-surface p-5 text-sm text-muted">
                      No published polling units are available in this area yet.
                    </p>
                  ) : filteredChildren.length === 0 ? (
                    <p className="rounded bg-surface p-5 text-sm text-muted">
                      No locations match your filter.
                    </p>
                  ) : (
                    <ul className="space-y-3">
                      {filteredChildren.map((child) => {
                        const isPuRow = child.level === "polling_unit";
                        const completed =
                          child.expectedPollingUnits != null &&
                          child.expectedPollingUnits > 0 &&
                          child.publishedPollingUnits >= child.expectedPollingUnits;

                        if (isPuRow) {
                          return (
                            <li
                              key={child.id}
                              className="flex flex-col gap-3 rounded bg-surface px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-semibold uppercase tracking-tight text-ink">
                                  {child.name}
                                </p>
                                {child.code ? (
                                  <p className="mt-1 font-mono text-xs text-muted">
                                    PU Code: {child.code}
                                  </p>
                                ) : null}
                              </div>
                              <div className="flex shrink-0 items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setQuickViewPu({
                                      id: child.id,
                                      name: child.name,
                                      code: child.code,
                                    })
                                  }
                                  className="inline-flex min-h-9 items-center justify-center rounded bg-pine px-3.5 text-xs font-semibold text-white hover:bg-pine-dark"
                                >
                                  Quick view
                                </button>
                                <button
                                  type="button"
                                  onClick={() => navigate({ loc: childLoc(child, loc) })}
                                  className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-pine hover:underline"
                                >
                                  <ExternalLinkIcon size={13} /> Open
                                </button>
                              </div>
                            </li>
                          );
                        }

                        return (
                          <li
                            key={child.id}
                            className="flex flex-col gap-3 rounded bg-surface px-4 py-4 transition-colors hover:bg-pine-soft/40 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                          >
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => navigate({ loc: childLoc(child, loc) })}
                                className="text-left text-sm font-semibold uppercase tracking-tight text-blue-700 hover:underline"
                              >
                                {child.name}
                                {child.code ? ` (Code: ${child.code})` : ""}
                              </button>
                              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                                {child.expectedPollingUnits != null ? (
                                  <span>
                                    {formatNumber(child.expectedPollingUnits)} Polling units
                                  </span>
                                ) : null}
                                {child.publishedPollingUnits > 0 ? (
                                  <span className="rounded bg-pine-bright px-2 py-0.5 font-medium text-white">
                                    Uploaded results: {formatNumber(child.publishedPollingUnits)}
                                  </span>
                                ) : null}
                                {completed ? (
                                  <span className="rounded bg-red-600 px-2 py-0.5 font-medium text-white">
                                    Completed
                                  </span>
                                ) : null}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => navigate({ loc: childLoc(child, loc) })}
                              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 text-xs font-semibold text-pine hover:underline"
                            >
                              <MapPinIcon size={14} /> {rowActionLabel(child)}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              ) : (
                <AggregatedResultsPanel data={data} />
              )}
            </div>
          )
        ) : null}
      </div>

      {/* Screen 5: Quick View Result Sheet Modal */}
      {quickViewPu ? (
        <QuickViewModal
          electionId={election.id}
          contestId={contest.id}
          pollingUnitId={quickViewPu.id}
          pollingUnitName={quickViewPu.name}
          pollingUnitCode={quickViewPu.code}
          includePublicEvidence={contest.includePublicEvidence}
          onClose={() => setQuickViewPu(null)}
        />
      ) : null}
    </main>
  );
}

function AggregatedResultsPanel({ data }: { data: PublicAggregateResult }) {
  const apiBase = apiBaseUrl();

  return (
    <div className="space-y-6">
      <section className="rounded border border-line bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">
            {data.location.name} — Party Results ({data.contest.position})
          </h2>
          {data.voterStatistics.totalValidVotes > 0 ? (
            <span className="text-xs text-muted">
              % of {formatNumber(data.voterStatistics.totalValidVotes)} valid votes
            </span>
          ) : null}
        </div>

        {data.partyResults.length === 0 ? (
          <p className="mt-4 text-sm text-muted">
            No results have been published for {data.location.name} yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase text-muted">
                  <th className="py-2 pr-3 font-semibold">#</th>
                  <th className="py-2 pr-4 font-semibold">Political Party</th>
                  <th className="py-2 pr-4 text-right font-semibold">Votes</th>
                  <th className="py-2 pr-4 text-right font-semibold">% Valid</th>
                  <th className="hidden py-2 font-semibold sm:table-cell sm:w-40">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.partyResults.map((party, idx) => (
                  <tr key={party.partyId}>
                    <td className="py-2.5 pr-3 font-mono text-xs text-muted">{idx + 1}</td>
                    <td className="py-2.5 pr-4">
                      <div className="flex items-center gap-2.5">
                        {party.logoDownloadPath ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`${apiBase}${party.logoDownloadPath}`}
                            alt=""
                            className="h-7 w-7 shrink-0 object-contain"
                          />
                        ) : (
                          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded bg-pine-soft text-xs font-bold text-pine">
                            {party.partyAcronym.slice(0, 4)}
                          </span>
                        )}
                        <div className="min-w-0">
                          <span className="block font-semibold text-ink">{party.partyAcronym}</span>
                          <span className="block truncate text-xs text-muted">
                            {party.partyName}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono font-semibold text-ink">
                      {formatNumber(party.votes)}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono text-ink">
                      {party.percentage.toFixed(1)}%
                    </td>
                    <td className="hidden py-2.5 sm:table-cell">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-line">
                        <div
                          className="h-full rounded-full bg-pine"
                          style={{
                            width: `${Math.min(100, Math.max(party.votes > 0 ? 2 : 0, party.percentage))}%`,
                          }}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-line bg-surface text-xs font-semibold text-ink">
                <tr>
                  <td className="py-2.5 pr-3" />
                  <td className="py-2.5 pr-4">Total Valid Votes</td>
                  <td className="py-2.5 pr-4 text-right font-mono">
                    {formatNumber(data.voterStatistics.totalValidVotes)}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono">
                    {data.voterStatistics.totalValidVotes > 0 ? "100.0%" : "0.0%"}
                  </td>
                  <td className="hidden py-2.5 sm:table-cell" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      <section className="rounded border border-line bg-white p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-ink">Voter &amp; Ballot Statistics</h3>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              ["Registered voters", data.voterStatistics.registeredVoters],
              ["Accredited voters", data.voterStatistics.accreditedVoters],
              ["Ballot papers issued", data.voterStatistics.ballotPapersIssued],
              ["Unused ballots", data.voterStatistics.unusedBallotPapers],
              ["Spoilt ballots", data.voterStatistics.spoiltBallotPapers],
              ["Rejected ballots", data.voterStatistics.rejectedBallots],
              ["Total valid votes", data.voterStatistics.totalValidVotes],
              ["Total votes cast", data.voterStatistics.totalVotesCast],
            ] as const
          ).map(([label, val]) => (
            <div key={label} className="rounded bg-surface px-3 py-2.5">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-ink">
                {formatNumber(val)}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

function PollingUnitDetailView({
  data,
  contest,
  evidence,
}: {
  data: PublicAggregateResult;
  contest: PublicPublishedContest;
  evidence: PublicEvidenceItem[];
}) {
  const pu = data.pollingUnitResult;
  const puFullLabel = pu
    ? [
        pu.pollingUnitName,
        `Code ${pu.pollingUnitCode}`,
        `${pu.wardName} Ward`,
        formatAdminAreaName(pu.lgaName, pu.stateName),
        formatStateLabel(pu.stateName),
      ].join(" · ")
    : data.location.name;

  return (
    <div className="mt-6 space-y-6">
      <div className="rounded bg-surface p-4 sm:p-5">
        <p className="text-xs font-medium text-muted">Result sheet</p>
        <h2 className="mt-1 text-lg font-bold uppercase tracking-tight text-ink sm:text-xl">
          {pu?.pollingUnitName ?? data.location.name}
        </h2>
        {pu ? (
          <div className="mt-2 space-y-0.5 text-xs text-muted">
            <p className="font-mono font-semibold text-ink">PU Code: {pu.pollingUnitCode}</p>
            <p>Ward: {pu.wardName}</p>
            <p>
              {formatAdminAreaName(pu.lgaName, pu.stateName)}, {formatStateLabel(pu.stateName)}
            </p>
            <p>
              Reference: <span className="font-mono">{pu.submissionReference}</span> · Published:{" "}
              {formatDateTime(pu.publishedAt)}
            </p>
          </div>
        ) : null}
      </div>

      <EvidenceViewer
        items={evidence}
        includePublicEvidence={contest.includePublicEvidence}
        pollingUnitLabel={puFullLabel}
      />

      <AggregatedResultsPanel data={data} />
    </div>
  );
}
