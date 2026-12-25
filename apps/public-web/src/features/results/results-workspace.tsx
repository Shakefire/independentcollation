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
  AlertCircleIcon,
  ArrowLeftIcon,
  ChevronRightIcon,
  MapPinIcon,
  RefreshCwIcon,
  SearchIcon,
  XIcon,
} from "@/components/icons/lucide-public";
import { DonutChart } from "@/components/results/donut-chart";
import { EvidenceViewer } from "@/components/results/evidence-viewer";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingBlock } from "@/components/ui/loading-block";
import { StatusBadge } from "@/components/ui/status-badge";
import { apiBaseUrl } from "@/lib/api";
import {
  cleanElectionTitle,
  decodePublicLocation,
  describePublicFailure,
  electionDisplayCategory,
  electionScopeBadge,
  encodePublicLocation,
  fetchAggregate,
  fetchPublicEvidence,
  formatAdminAreaName,
  formatCoveragePercent,
  formatDate,
  formatDateTime,
  formatNumber,
  formatStateLabel,
  isElectionSynthetic,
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

function childGroupHeading(children: PublicGeoChild[]): string {
  const first = children[0];
  if (!first) return "Locations";
  if (first.level === "state") return "States & FCT";
  if (first.level === "region") return "Geopolitical Zones";
  if (first.level === "lga") return first.isFct ? "FCT Area Councils" : "Local Government Areas";
  if (first.level === "ward") return "Wards";
  if (first.level === "polling_unit") return "Published Polling Units";
  return "Locations";
}

function childSingularLabel(child: PublicGeoChild): string {
  if (child.level === "lga") return child.isFct ? "Area Council" : "LGA";
  if (child.level === "state") return child.isFct ? "FCT" : "State";
  if (child.level === "ward") return "Ward";
  if (child.level === "polling_unit") return "Polling Unit";
  return "Zone";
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
  const [mobileOpen, setMobileOpen] = useState(false);
  const [geoSearch, setGeoSearch] = useState("");
  const [regionFilter, setRegionFilter] = useState<string>("all");
  const [onlyWithPublished, setOnlyWithPublished] = useState(false);

  const contest = contests.find((item) => item.id === contestId) ?? contests[0];
  const synthetic = isElectionSynthetic(election);
  const category = electionDisplayCategory(election);
  const scope = contest?.scopeLabel ?? electionScopeBadge(election);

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
    setMobileOpen(false);
  }

  // Prefer direct stateChildren on national-level Presidential views for IReV National -> State exploration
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
      <EmptyState
        title="No published contests are available for this election."
        description="This election has no contests with an active publication."
        actionHref="/"
        actionLabel="Back to Election Results"
      />
    );
  }

  return (
    <div className="min-h-[calc(100vh-4.25rem)] bg-white">
      {/* Election Context Header */}
      <div className="border-b border-line bg-surface/60">
        <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-pine hover:underline"
          >
            <ArrowLeftIcon size={14} /> All Election Results
          </Link>

          <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center rounded bg-pine-soft px-2 py-0.5 text-xs font-semibold text-pine">
                  {category}
                </span>
                <span className="inline-flex items-center rounded border border-line bg-white px-2 py-0.5 text-xs font-medium text-muted">
                  {scope}
                </span>
                <StatusBadge label="Published" />
                {synthetic ? (
                  <span className="inline-flex items-center rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">
                    Synthetic Test Data
                  </span>
                ) : null}
              </div>

              <h1 className="mt-2 font-serif text-2xl tracking-tight text-ink sm:text-3xl">
                {cleanElectionTitle(election.name)}
              </h1>

              <p className="mt-1.5 text-sm text-muted">
                <strong className="font-medium text-ink">{contest.name}</strong>
                {contest.constituency ? ` · ${contest.constituency}` : ""}
                {contest.jurisdictionLabel ? ` · ${contest.jurisdictionLabel}` : ""}
              </p>

              <p className="mt-1 text-xs text-muted">
                Election date: {formatDate(election.electionDate)} · Published{" "}
                {formatDateTime(contest.publishedAt)} · {contests.length} published contest
                {contests.length === 1 ? "" : "s"}
              </p>
            </div>

            {contests.length > 1 ? (
              <div className="w-full lg:max-w-sm">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">
                    Published Contests ({contests.length})
                  </span>
                  <select
                    className="min-h-11 w-full rounded border border-line bg-white px-3 text-sm text-ink outline-none focus:border-pine"
                    value={contest.id}
                    onChange={(event) => navigate({ contestId: event.target.value })}
                  >
                    {contests.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                        {item.publishedPollingUnits != null
                          ? ` (${item.publishedPollingUnits} PUs)`
                          : ""}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}
          </div>

          {/* Multi-Contest Quick Tabs */}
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
                    className={`min-h-9 rounded border px-3 py-1.5 text-left text-xs transition-colors ${
                      active
                        ? "border-pine bg-pine text-white"
                        : "border-line bg-white text-ink hover:bg-surface"
                    }`}
                  >
                    <span className="font-semibold">{item.name}</span>
                    {item.publishedPollingUnits != null && item.expectedPollingUnits != null ? (
                      <span className={active ? "ml-2 text-white/85" : "ml-2 text-muted"}>
                        {item.publishedPollingUnits}/{item.expectedPollingUnits} PUs
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}

          {synthetic ? (
            <div
              role="note"
              className="mt-4 flex items-center gap-2 rounded border border-amber-300 bg-amber-50/70 px-3 py-2 text-xs text-amber-950"
            >
              <AlertCircleIcon size={15} className="text-amber-700" />
              <span>
                <strong>Synthetic Test Dataset:</strong> Figures shown below come from verified
                synthetic test submissions for platform validation and are not official INEC
                election results.
              </span>
            </div>
          ) : null}
        </div>
      </div>

      {/* Mobile Geographical Selector Trigger */}
      <div className="border-b border-line bg-white px-4 py-3 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded border border-line bg-surface px-3 text-left"
          aria-expanded={mobileOpen}
        >
          <span className="flex min-w-0 items-center gap-2">
            <MapPinIcon className="text-pine" />
            <span className="min-w-0">
              <span className="block text-xs text-muted">Current jurisdiction</span>
              <span className="block truncate text-sm font-semibold text-ink">
                {data?.location.name ?? contest.defaultLocation?.label ?? "Nigeria"}
              </span>
            </span>
          </span>
          <span className="shrink-0 text-xs font-semibold text-pine">Browse locations</span>
        </button>
      </div>

      {/* Main Split Layout: Searchable Geographical Navigation + Results Pane */}
      <div className="mx-auto grid w-full max-w-7xl lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="hidden border-r border-line bg-white lg:block">
          <GeoNav
            loc={loc}
            childrenList={filteredChildren}
            totalChildrenCount={primaryChildren.length}
            breadcrumbs={data?.location.breadcrumbs ?? []}
            geoSearch={geoSearch}
            onGeoSearchChange={setGeoSearch}
            isNationalStateView={isNationalStateView}
            regionFilter={regionFilter}
            onRegionFilterChange={setRegionFilter}
            onlyWithPublished={onlyWithPublished}
            onToggleOnlyPublished={() => setOnlyWithPublished((v) => !v)}
            onSelect={(nextLoc) => navigate({ loc: nextLoc })}
          />
        </aside>

        <main className="min-w-0 px-4 py-6 sm:px-6">
          {loading ? <LoadingBlock label="Loading published results..." /> : null}
          {!loading && error ? (
            <div className="rounded border border-line bg-white p-6">
              <p className="font-semibold text-ink">Unable to load published results</p>
              <p className="mt-1 text-sm text-muted">{error}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void load()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded bg-pine px-4 text-sm font-semibold text-white"
                >
                  <RefreshCwIcon size={15} /> Retry
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigate({
                      loc: contest.defaultLocation
                        ? encodePublicLocation(contest.defaultLocation)
                        : "national",
                    })
                  }
                  className="inline-flex min-h-10 items-center rounded border border-line bg-white px-4 text-sm font-semibold text-ink"
                >
                  Return to election overview
                </button>
              </div>
            </div>
          ) : null}
          {!loading && !error && data ? (
            <ResultsView
              data={data}
              contest={contest}
              evidence={evidence}
              childrenList={filteredChildren}
              totalChildrenCount={primaryChildren.length}
              geoSearch={geoSearch}
              onGeoSearchChange={setGeoSearch}
              isNationalStateView={isNationalStateView}
              regionFilter={regionFilter}
              onRegionFilterChange={setRegionFilter}
              onlyWithPublished={onlyWithPublished}
              onToggleOnlyPublished={() => setOnlyWithPublished((v) => !v)}
              onSelectChild={(child) => navigate({ loc: childLoc(child, loc) })}
              onBreadcrumb={(crumbLoc) => navigate({ loc: crumbLoc })}
            />
          ) : null}
        </main>
      </div>

      {/* Mobile Geographical Navigation Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 bg-black/45 lg:hidden">
          <div className="absolute inset-x-0 bottom-0 flex max-h-[88vh] flex-col rounded-t-xl bg-white">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="font-semibold text-ink">Select Geographical Location</p>
              <button
                type="button"
                aria-label="Close location browser"
                onClick={() => setMobileOpen(false)}
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded border border-line"
              >
                <XIcon size={16} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <GeoNav
                loc={loc}
                childrenList={filteredChildren}
                totalChildrenCount={primaryChildren.length}
                breadcrumbs={data?.location.breadcrumbs ?? []}
                geoSearch={geoSearch}
                onGeoSearchChange={setGeoSearch}
                isNationalStateView={isNationalStateView}
                regionFilter={regionFilter}
                onRegionFilterChange={setRegionFilter}
                onlyWithPublished={onlyWithPublished}
                onToggleOnlyPublished={() => setOnlyWithPublished((v) => !v)}
                onSelect={(nextLoc) => navigate({ loc: nextLoc })}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function GeoNav({
  loc,
  childrenList,
  totalChildrenCount,
  breadcrumbs,
  geoSearch,
  onGeoSearchChange,
  isNationalStateView,
  regionFilter,
  onRegionFilterChange,
  onlyWithPublished,
  onToggleOnlyPublished,
  onSelect,
}: {
  loc: string;
  childrenList: PublicGeoChild[];
  totalChildrenCount: number;
  breadcrumbs: PublicAggregateResult["location"]["breadcrumbs"];
  geoSearch: string;
  onGeoSearchChange: (val: string) => void;
  isNationalStateView: boolean;
  regionFilter: string;
  onRegionFilterChange: (val: string) => void;
  onlyWithPublished: boolean;
  onToggleOnlyPublished: () => void;
  onSelect: (loc: string) => void;
}) {
  const parentCrumb = breadcrumbs.length > 1 ? breadcrumbs[breadcrumbs.length - 2] : null;
  const heading = childGroupHeading(childrenList);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-line px-4 py-3.5">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">
          Geographical Navigation
        </p>
        {parentCrumb ? (
          <button
            type="button"
            onClick={() => onSelect(crumbToLoc(parentCrumb))}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-pine hover:underline"
          >
            <ArrowLeftIcon size={13} /> Back to {parentCrumb.name}
          </button>
        ) : null}
      </div>

      {/* Breadcrumb Trail */}
      {breadcrumbs.length > 0 ? (
        <nav className="border-b border-line bg-surface/50 px-4 py-2.5" aria-label="Location breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-xs">
            {breadcrumbs.map((crumb, index) => {
              const isLast = index === breadcrumbs.length - 1;
              return (
                <li key={`${crumb.level}-${crumb.id ?? "root"}`} className="flex items-center gap-1.5">
                  {index > 0 ? <span className="text-muted">/</span> : null}
                  {isLast ? (
                    <span className="font-semibold text-ink">{crumb.name}</span>
                  ) : (
                    <button
                      type="button"
                      className="font-medium text-pine hover:underline"
                      onClick={() => onSelect(crumbToLoc(crumb))}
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

      {/* Search & Filter Controls */}
      {totalChildrenCount > 0 ? (
        <div className="space-y-2.5 border-b border-line px-4 py-3">
          <label className="relative block">
            <span className="sr-only">Filter locations</span>
            <SearchIcon
              size={15}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              value={geoSearch}
              onChange={(e) => onGeoSearchChange(e.target.value)}
              placeholder={`Filter ${heading.toLowerCase()}...`}
              className="min-h-9 w-full rounded border border-line bg-white pl-8 pr-3 text-xs text-ink outline-none focus:border-pine"
            />
          </label>

          {isNationalStateView ? (
            <div className="flex flex-wrap gap-1">
              {REGION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onRegionFilterChange(opt.id)}
                  className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                    regionFilter === opt.id
                      ? "border-pine bg-pine text-white"
                      : "border-line bg-white text-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : null}

          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={onlyWithPublished}
              onChange={onToggleOnlyPublished}
              className="h-3.5 w-3.5 accent-pine"
            />
            <span>Only show locations with published results</span>
          </label>
        </div>
      ) : null}

      {/* Child List */}
      <div className="flex-1 overflow-y-auto px-2 py-2.5">
        {totalChildrenCount === 0 ? (
          <p className="px-2 py-2 text-xs text-muted">
            You are viewing the lowest level for this selection.
          </p>
        ) : childrenList.length === 0 ? (
          <p className="px-2 py-2 text-xs text-muted">
            No locations match your filter. Clear search or uncheck the filter above.
          </p>
        ) : (
          <>
            <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
              {heading} ({childrenList.length})
            </p>
            <ul className="space-y-0.5">
              {childrenList.map((child) => {
                const hasResults = child.publishedPollingUnits > 0;
                return (
                  <li key={child.id}>
                    <button
                      type="button"
                      className="flex min-h-10 w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors hover:bg-surface"
                      onClick={() => onSelect(childLoc(child, loc))}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">{child.name}</span>
                        {child.code ? (
                          <span className="font-mono text-[11px] text-muted">
                            Code {child.code}
                          </span>
                        ) : null}
                      </span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                          hasResults
                            ? "bg-pine-soft text-pine"
                            : "bg-surface text-muted"
                        }`}
                      >
                        {child.publishedPollingUnits}
                        {child.expectedPollingUnits != null ? `/${child.expectedPollingUnits}` : ""}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

function ResultsView({
  data,
  contest,
  evidence,
  childrenList,
  totalChildrenCount,
  geoSearch,
  onGeoSearchChange,
  isNationalStateView,
  regionFilter,
  onRegionFilterChange,
  onlyWithPublished,
  onToggleOnlyPublished,
  onSelectChild,
  onBreadcrumb,
}: {
  data: PublicAggregateResult;
  contest: PublicPublishedContest;
  evidence: PublicEvidenceItem[];
  childrenList: PublicGeoChild[];
  totalChildrenCount: number;
  geoSearch: string;
  onGeoSearchChange: (val: string) => void;
  isNationalStateView: boolean;
  regionFilter: string;
  onRegionFilterChange: (val: string) => void;
  onlyWithPublished: boolean;
  onToggleOnlyPublished: () => void;
  onSelectChild: (child: PublicGeoChild) => void;
  onBreadcrumb: (loc: string) => void;
}) {
  const apiBase = apiBaseUrl();
  const isPu = data.location.level === "polling_unit";
  const parentCrumb =
    data.location.breadcrumbs.length > 1
      ? data.location.breadcrumbs[data.location.breadcrumbs.length - 2]
      : null;

  const turnoutPercent =
    data.voterStatistics.accreditedVoters > 0
      ? Math.round(
          (data.voterStatistics.totalVotesCast / data.voterStatistics.accreditedVoters) * 1000,
        ) / 10
      : null;

  const puFullLocation = data.pollingUnitResult
    ? [
        data.pollingUnitResult.pollingUnitName,
        `Code ${data.pollingUnitResult.pollingUnitCode}`,
        `${data.pollingUnitResult.wardName} Ward`,
        formatAdminAreaName(data.pollingUnitResult.lgaName, data.pollingUnitResult.stateName),
        formatStateLabel(data.pollingUnitResult.stateName),
      ].join(" · ")
    : data.location.name;

  return (
    <div className="space-y-6">
      {/* Geographical Context & Breadcrumb Header */}
      <header className="space-y-2.5 border-b border-line pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <nav className="flex flex-wrap items-center gap-1.5 text-xs" aria-label="Result breadcrumb">
            {data.location.breadcrumbs.map((crumb, index) => {
              const isLast = index === data.location.breadcrumbs.length - 1;
              return (
                <span key={`${crumb.level}-${crumb.id ?? "root"}`} className="flex items-center gap-1.5">
                  {index > 0 ? <span className="text-muted">/</span> : null}
                  {isLast ? (
                    <span className="font-semibold text-ink">{crumb.name}</span>
                  ) : (
                    <button
                      type="button"
                      className="font-medium text-pine hover:underline"
                      onClick={() => onBreadcrumb(crumbToLoc(crumb))}
                    >
                      {crumb.name}
                    </button>
                  )}
                </span>
              );
            })}
          </nav>

          {parentCrumb ? (
            <button
              type="button"
              onClick={() => onBreadcrumb(crumbToLoc(parentCrumb))}
              className="inline-flex items-center gap-1 rounded border border-line bg-white px-2.5 py-1 text-xs font-semibold text-pine hover:bg-surface"
            >
              <ArrowLeftIcon size={13} /> Up to {parentCrumb.name}
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="font-serif text-2xl tracking-tight text-ink sm:text-3xl">
            {isPu
              ? data.pollingUnitResult?.pollingUnitName ?? "Polling-Unit Result Sheet"
              : `${data.location.name} Results`}
          </h2>
          {data.location.code ? (
            <span className="rounded border border-line bg-surface px-2 py-0.5 font-mono text-xs text-muted">
              Code {data.location.code}
            </span>
          ) : null}
        </div>

        {/* Polling-Unit Provenance Banner */}
        {isPu && data.pollingUnitResult ? (
          <dl className="grid gap-3 rounded border border-line bg-surface p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-muted">Official PU Code</dt>
              <dd className="mt-0.5 font-mono font-semibold text-ink">
                {data.pollingUnitResult.pollingUnitCode}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Ward</dt>
              <dd className="mt-0.5 font-semibold text-ink">{data.pollingUnitResult.wardName}</dd>
            </div>
            <div>
              <dt className="text-muted">
                {isFctLabel(data.pollingUnitResult.stateName) ? "Area Council" : "LGA"} / State
              </dt>
              <dd className="mt-0.5 font-semibold text-ink">
                {formatAdminAreaName(
                  data.pollingUnitResult.lgaName,
                  data.pollingUnitResult.stateName,
                )}
                , {formatStateLabel(data.pollingUnitResult.stateName)}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Submission Reference</dt>
              <dd className="mt-0.5 font-mono font-semibold text-ink">
                {data.pollingUnitResult.submissionReference}
              </dd>
            </div>
          </dl>
        ) : null}
      </header>

      {/* KPI Strip + Coverage Summary (Aggregated Levels) */}
      {!isPu && data.coverage ? (
        <section aria-label="Coverage and totals overview" className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded border border-line bg-surface px-3.5 py-3">
              <p className="text-xs text-muted">Published PUs</p>
              <p className="mt-1 text-xl font-semibold text-pine">
                {formatNumber(data.coverage.publishedPollingUnits)}
              </p>
            </div>
            <div className="rounded border border-line bg-surface px-3.5 py-3">
              <p className="text-xs text-muted">Outstanding PUs</p>
              <p className="mt-1 text-xl font-semibold text-ink">
                {formatNumber(data.coverage.unpublishedPollingUnits)}
              </p>
            </div>
            <div className="rounded border border-line bg-surface px-3.5 py-3">
              <p className="text-xs text-muted">Expected PUs in scope</p>
              <p className="mt-1 text-xl font-semibold text-ink">
                {formatNumber(data.coverage.expectedPollingUnits)}
              </p>
            </div>
            <div className="rounded border border-line bg-surface px-3.5 py-3">
              <p className="text-xs text-muted">Total valid votes</p>
              <p className="mt-1 text-xl font-semibold text-ink">
                {formatNumber(data.voterStatistics.totalValidVotes)}
              </p>
            </div>
          </div>

          <DonutChart
            submitted={data.coverage.publishedPollingUnits}
            notSubmitted={data.coverage.unpublishedPollingUnits}
            total={data.coverage.expectedPollingUnits}
            percent={data.coverage.coveragePercent}
            mode="publication"
          />
          <p className="text-xs text-muted">
            Only polling-unit results officially released for publication are included in these
            figures. Unpublished or withdrawn submissions are excluded and are never shown as zero
            votes.
          </p>
        </section>
      ) : null}

      {/* Party Results Table with Visual Vote-Share Bars */}
      <section className="rounded border border-line bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <h3 className="text-base font-semibold text-ink">
            Published Party Results ({data.contest.position})
          </h3>
          {data.voterStatistics.totalValidVotes > 0 ? (
            <p className="text-xs text-muted">
              Percentages calculated out of {formatNumber(data.voterStatistics.totalValidVotes)}{" "}
              total valid votes
            </p>
          ) : null}
        </div>

        {data.partyResults.length === 0 ? (
          <div className="mt-4 rounded border border-line bg-surface p-4 text-sm text-muted">
            No results have been published for{" "}
            <strong className="text-ink">{data.location.name}</strong> yet. Select another location
            with published polling units to view returns.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th className="py-2 pr-3 font-semibold">#</th>
                  <th className="py-2 pr-4 font-semibold">Political Party</th>
                  <th className="py-2 pr-4 text-right font-semibold">Votes</th>
                  <th className="py-2 pr-4 text-right font-semibold">% Valid</th>
                  <th className="hidden py-2 font-semibold sm:table-cell sm:w-44">Vote Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.partyResults.map((party, idx) => (
                  <tr key={party.partyId}>
                    <td className="py-3 pr-3 font-mono text-xs text-muted">{idx + 1}</td>
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2.5">
                        {party.logoDownloadPath ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`${apiBase}${party.logoDownloadPath}`}
                            alt=""
                            className="h-8 w-8 shrink-0 rounded border border-line bg-white object-contain p-0.5"
                          />
                        ) : (
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border border-line bg-pine-soft text-xs font-bold text-pine">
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
                    <td className="py-3 pr-4 text-right font-mono font-semibold text-ink">
                      {formatNumber(party.votes)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-ink">
                      {party.percentage.toFixed(1)}%
                    </td>
                    <td className="hidden py-3 sm:table-cell">
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-line">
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
              <tfoot className="border-t-2 border-line bg-surface/60 text-xs font-semibold text-ink">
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
                <tr className="border-t border-line font-normal text-muted">
                  <td className="py-2 pr-3" />
                  <td className="py-2 pr-4">Rejected Ballots</td>
                  <td className="py-2 pr-4 text-right font-mono text-ink">
                    {formatNumber(data.voterStatistics.rejectedBallots)}
                  </td>
                  <td className="py-2 pr-4 text-right" colSpan={2} />
                </tr>
                <tr className="border-t border-line font-semibold text-ink">
                  <td className="py-2.5 pr-3" />
                  <td className="py-2.5 pr-4">Total Votes Cast (Valid + Rejected)</td>
                  <td className="py-2.5 pr-4 text-right font-mono">
                    {formatNumber(data.voterStatistics.totalVotesCast)}
                  </td>
                  <td className="py-2.5 pr-4 text-right" colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {data.leadingParty ? (
          <p className="mt-4 rounded border border-line bg-surface px-3.5 py-2.5 text-xs text-muted">
            Highest published vote total in this scope:{" "}
            <strong className="text-ink">
              {data.leadingParty.partyAcronym} — {formatNumber(data.leadingParty.votes)} votes (
              {data.leadingParty.percentage.toFixed(1)}% of valid votes)
            </strong>
            . This is a neutral numerical summary of published returns and is not an official
            declaration of a winner.
          </p>
        ) : null}
      </section>

      {/* Voter & Ballot Accountability Statistics */}
      <section className="rounded border border-line bg-white p-4 sm:p-5">
        <h3 className="text-base font-semibold text-ink">Voter &amp; Ballot Statistics</h3>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              ["Registered voters", formatNumber(data.voterStatistics.registeredVoters)],
              ["Accredited voters", formatNumber(data.voterStatistics.accreditedVoters)],
              ["Ballot papers issued", formatNumber(data.voterStatistics.ballotPapersIssued)],
              ["Unused ballots", formatNumber(data.voterStatistics.unusedBallotPapers)],
              ["Spoilt ballots", formatNumber(data.voterStatistics.spoiltBallotPapers)],
              ["Rejected ballots", formatNumber(data.voterStatistics.rejectedBallots)],
              ["Total valid votes", formatNumber(data.voterStatistics.totalValidVotes)],
              [
                "Total votes cast",
                turnoutPercent !== null
                  ? `${formatNumber(data.voterStatistics.totalVotesCast)} (${turnoutPercent}% of accredited)`
                  : formatNumber(data.voterStatistics.totalVotesCast),
              ],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="rounded border border-line bg-surface/60 px-3 py-2.5">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Polling-Unit Form EC8A Viewer */}
      {isPu ? (
        <EvidenceViewer
          items={evidence}
          includePublicEvidence={contest.includePublicEvidence}
          pollingUnitLabel={puFullLocation}
        />
      ) : null}

      {/* Geographical Breakdown Table (Child Jurisdictions) */}
      {totalChildrenCount > 0 ? (
        <section className="rounded border border-line bg-white p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h3 className="text-base font-semibold text-ink">
                {childGroupHeading(childrenList.length > 0 ? childrenList : data.children)} Breakdown
              </h3>
              <p className="mt-0.5 text-xs text-muted">
                Select any {childSingularLabel((childrenList[0] ?? data.children[0])!).toLowerCase()}{" "}
                below to drill down into its results and polling-unit sheets.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="relative block">
                <span className="sr-only">Search breakdown table</span>
                <SearchIcon
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
                />
                <input
                  value={geoSearch}
                  onChange={(e) => onGeoSearchChange(e.target.value)}
                  placeholder="Filter by name or code..."
                  className="min-h-9 rounded border border-line bg-white pl-8 pr-3 text-xs text-ink outline-none focus:border-pine"
                />
              </label>
              <button
                type="button"
                onClick={onToggleOnlyPublished}
                className={`min-h-9 rounded border px-2.5 text-xs font-semibold ${
                  onlyWithPublished
                    ? "border-pine bg-pine text-white"
                    : "border-line bg-white text-ink hover:bg-surface"
                }`}
              >
                With published results
              </button>
            </div>
          </div>

          {isNationalStateView ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {REGION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onRegionFilterChange(opt.id)}
                  className={`min-h-8 rounded border px-2.5 text-xs font-medium ${
                    regionFilter === opt.id
                      ? "border-pine bg-pine text-white"
                      : "border-line bg-white text-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : null}

          {childrenList.length === 0 ? (
            <p className="mt-4 text-sm text-muted">
              No locations match your current filter. Clear the filter to view all locations.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                    <th className="py-2 pr-4 font-semibold">Location</th>
                    <th className="py-2 pr-4 text-right font-semibold">Published PUs</th>
                    <th className="py-2 pr-4 text-right font-semibold">Outstanding</th>
                    <th className="py-2 pr-4 text-right font-semibold">Coverage</th>
                    <th className="py-2 text-right font-semibold" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {childrenList.map((child) => {
                    const expected = child.expectedPollingUnits ?? child.publishedPollingUnits;
                    const outstanding = Math.max(0, expected - child.publishedPollingUnits);
                    const pct =
                      expected > 0
                        ? Math.round((child.publishedPollingUnits / expected) * 1000) / 10
                        : 0;
                    return (
                      <tr
                        key={child.id}
                        className="cursor-pointer transition-colors hover:bg-surface"
                        onClick={() => onSelectChild(child)}
                      >
                        <td className="py-2.5 pr-4">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectChild(child);
                            }}
                            className="text-left font-medium text-ink hover:text-pine hover:underline"
                          >
                            {child.name}
                            {child.code ? (
                              <span className="ml-1.5 font-mono text-xs text-muted">
                                ({child.code})
                              </span>
                            ) : null}
                          </button>
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono font-semibold text-ink">
                          {formatNumber(child.publishedPollingUnits)}
                          {child.expectedPollingUnits != null ? (
                            <span className="font-normal text-muted">
                              {" "}
                              / {formatNumber(child.expectedPollingUnits)}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono text-muted">
                          {formatNumber(outstanding)}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono text-xs font-semibold text-pine">
                          {formatCoveragePercent(pct, child.publishedPollingUnits)}
                        </td>
                        <td className="py-2.5 text-right text-pine">
                          <ChevronRightIcon size={16} className="inline" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      <p className="text-xs text-muted">
        Publication updated {formatDateTime(data.updatedAt)}
        {data.pollingUnitResult
          ? ` · Result recorded ${formatDateTime(data.pollingUnitResult.publishedAt)}`
          : ""}
        .
      </p>
    </div>
  );
}
