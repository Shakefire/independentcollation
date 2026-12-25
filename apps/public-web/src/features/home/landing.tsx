"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  publicElectionCategories,
  type PublicPortalStats,
  type PublicPublishedElection,
} from "@election/api-contracts";
import { ArrowRightIcon, RefreshCwIcon, SearchIcon } from "@/components/icons/lucide-public";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingBlock } from "@/components/ui/loading-block";
import {
  cleanElectionTitle,
  describePublicFailure,
  electionDisplayCategory,
  electionEntryHref,
  electionScopeBadge,
  fetchPublishedElections,
  formatCoveragePercent,
  formatDateTime,
  formatNumber,
} from "@/lib/public-api";

const INITIAL_ACTIVITY_COUNT = 5;

export function Landing() {
  const router = useRouter();
  const [elections, setElections] = useState<PublicPublishedElection[]>([]);
  const [portalStats, setPortalStats] = useState<PublicPortalStats | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [showAllActivity, setShowAllActivity] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadElections = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchPublishedElections();
      setElections(list.items);
      setPortalStats(list.portalStats ?? null);
    } catch (err) {
      setError(describePublicFailure(err).description);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadElections();
  }, [loadElections]);

  const categoriesPresent = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of elections) {
      const cat = electionDisplayCategory(item);
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    const ordered: Array<{ label: string; count: number }> = [];
    for (const cat of publicElectionCategories) {
      const count = counts.get(cat);
      if (count) ordered.push({ label: cat, count });
    }
    for (const [label, count] of counts.entries()) {
      if (!ordered.some((entry) => entry.label === label)) {
        ordered.push({ label, count });
      }
    }
    return ordered;
  }, [elections]);

  const filteredElections = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return elections.filter((item) => {
      const category = electionDisplayCategory(item);
      if (selectedCategory !== "all" && category !== selectedCategory) return false;
      if (!needle) return true;
      const haystack = [
        item.name,
        category,
        electionScopeBadge(item),
        item.summary?.jurisdictionLabel ?? "",
        item.summary?.primaryContestName ?? "",
        item.summary?.primaryConstituency ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [elections, selectedCategory, query]);

  const resolvedStats = useMemo<PublicPortalStats>(() => {
    if (portalStats) return portalStats;
    let publishedContests = 0;
    let publishedSubmissions = 0;
    let totalValidVotes = 0;
    let latestPublishedAt: string | null = null;
    for (const el of elections) {
      publishedContests += el.publishedContestCount;
      if (el.summary) {
        publishedSubmissions += el.summary.publishedPollingUnits;
        totalValidVotes += el.summary.totalValidVotes;
      }
      if (!latestPublishedAt || el.latestPublishedAt > latestPublishedAt) {
        latestPublishedAt = el.latestPublishedAt;
      }
    }
    return {
      publishedElections: elections.length,
      publishedContests,
      distinctPublishedPollingUnits: publishedSubmissions,
      publishedSubmissions,
      totalValidVotes,
      latestPublishedAt,
    };
  }, [portalStats, elections]);

  const sortedActivity = useMemo(() => {
    return [...elections].sort((a, b) => b.latestPublishedAt.localeCompare(a.latestPublishedAt));
  }, [elections]);

  const visibleActivity = showAllActivity
    ? sortedActivity
    : sortedActivity.slice(0, INITIAL_ACTIVITY_COUNT);

  function onSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Main Page Introduction */}
      <section className="max-w-3xl">
        <h1 className="font-serif text-3xl tracking-tight text-ink sm:text-4xl">
          Election Results
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted sm:text-base">
          Explore published election returns, polling-unit coverage, constituency breakdowns and
          original result sheets.
        </p>
      </section>

      {/* Single Prominent Search Section */}
      <section className="mt-5" aria-label="Search published election results">
        <form onSubmit={onSearchSubmit} className="max-w-2xl">
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="relative block flex-1">
              <span className="sr-only">
                Search election, state, constituency, LGA, ward or polling unit
              </span>
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search election, state, constituency, LGA, ward or polling unit..."
                className="min-h-11 w-full rounded border border-line bg-white pl-10 pr-3 text-sm text-ink outline-none focus:border-pine"
              />
            </label>
            <button
              type="submit"
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded bg-pine px-5 text-sm font-semibold text-white transition-colors hover:bg-[#183c2e]"
            >
              Search
            </button>
          </div>
        </form>
      </section>

      {/* Compact 4-Metric Summary Statistics */}
      {!loading && !error && elections.length > 0 ? (
        <section aria-label="Published results summary" className="mt-6">
          <dl className="grid grid-cols-2 divide-y divide-line overflow-hidden rounded border border-line bg-surface sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3.5 odd:border-r odd:border-line sm:odd:border-r-0">
              <dt className="text-xs font-medium text-muted">Published Elections</dt>
              <dd className="mt-1 text-xl font-semibold text-ink sm:text-2xl">
                {formatNumber(resolvedStats.publishedElections)}
              </dd>
            </div>
            <div className="px-4 py-3.5">
              <dt className="text-xs font-medium text-muted">Published Contests</dt>
              <dd className="mt-1 text-xl font-semibold text-ink sm:text-2xl">
                {formatNumber(resolvedStats.publishedContests)}
              </dd>
            </div>
            <div className="px-4 py-3.5 odd:border-r odd:border-line sm:odd:border-r-0">
              <dt className="text-xs font-medium text-muted">Published Polling Units</dt>
              <dd className="mt-1 text-xl font-semibold text-ink sm:text-2xl">
                {formatNumber(resolvedStats.distinctPublishedPollingUnits)}
              </dd>
              {resolvedStats.publishedSubmissions > resolvedStats.distinctPublishedPollingUnits ? (
                <p className="mt-0.5 text-[11px] text-muted">
                  {formatNumber(resolvedStats.publishedSubmissions)} contest returns
                </p>
              ) : null}
            </div>
            <div className="px-4 py-3.5">
              <dt className="text-xs font-medium text-muted">Published Valid Votes</dt>
              <dd className="mt-1 text-xl font-semibold text-ink sm:text-2xl">
                {formatNumber(resolvedStats.totalValidVotes)}
              </dd>
            </div>
          </dl>
          {resolvedStats.latestPublishedAt ? (
            <p className="mt-2 text-xs text-muted">
              Latest publication: {formatDateTime(resolvedStats.latestPublishedAt)}
            </p>
          ) : null}
        </section>
      ) : null}

      {loading ? <LoadingBlock label="Loading published election results..." /> : null}

      {!loading && error ? (
        <div className="mt-8 rounded border border-line bg-white p-6">
          <p className="font-semibold text-ink">
            {error.toLowerCase().includes("could not be reached")
              ? "The results service is temporarily unavailable."
              : "Unable to load published elections."}
          </p>
          <p className="mt-1 text-sm text-muted">{error}</p>
          <button
            type="button"
            onClick={() => void loadElections()}
            className="mt-4 inline-flex min-h-10 items-center gap-2 rounded bg-pine px-4 text-sm font-semibold text-white hover:bg-[#183c2e]"
          >
            <RefreshCwIcon size={15} /> Retry
          </button>
        </div>
      ) : null}

      {/* Main Content: Published Elections */}
      {!loading && !error ? (
        <section className="mt-9" aria-labelledby="published-elections-heading">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
            <div>
              <h2 id="published-elections-heading" className="font-serif text-2xl text-ink">
                Published Elections
              </h2>
              <p className="mt-1 text-sm text-muted">
                Select an election to explore its results and geographical breakdown.
              </p>
            </div>
            {elections.length > 0 ? (
              <p className="text-xs font-medium text-muted">
                Showing {filteredElections.length} of {elections.length}
              </p>
            ) : null}
          </div>

          {/* Category Filters — Horizontally Scrollable on Mobile, Wrapped on Desktop */}
          {categoriesPresent.length > 1 ? (
            <div className="mt-4 -mx-4 px-4 sm:mx-0 sm:px-0">
              <div
                className="flex flex-nowrap gap-2 overflow-x-auto pb-2 sm:flex-wrap sm:overflow-visible sm:pb-0"
                role="tablist"
                aria-label="Filter published elections by category"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === "all"}
                  onClick={() => setSelectedCategory("all")}
                  className={`min-h-9 shrink-0 whitespace-nowrap rounded border px-3 text-xs font-semibold transition-colors ${
                    selectedCategory === "all"
                      ? "border-pine bg-pine text-white"
                      : "border-line bg-white text-ink hover:bg-surface"
                  }`}
                >
                  All ({elections.length})
                </button>
                {categoriesPresent.map(({ label, count }) => {
                  const active = selectedCategory === label;
                  return (
                    <button
                      key={label}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedCategory(label)}
                      className={`min-h-9 shrink-0 whitespace-nowrap rounded border px-3 text-xs font-semibold transition-colors ${
                        active
                          ? "border-pine bg-pine text-white"
                          : "border-line bg-white text-ink hover:bg-surface"
                      }`}
                    >
                      {label} ({count})
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {elections.length === 0 ? (
            <EmptyState
              title="No published elections are available yet."
              description="When election results are officially released for publication, they will appear on this page."
            />
          ) : filteredElections.length === 0 ? (
            <div className="mt-5 rounded border border-line bg-surface p-6 text-center">
              <p className="font-semibold text-ink">No elections match your current filter.</p>
              <p className="mt-1 text-sm text-muted">
                Press Search to look up states, constituencies, LGAs, wards, or polling units
                across all published elections.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setSelectedCategory("all");
                }}
                className="mt-4 inline-flex min-h-10 items-center rounded border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-surface"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="mt-4 overflow-hidden rounded border border-line bg-white">
              {/* Desktop Column Headers */}
              <div className="hidden border-b border-line bg-surface px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted lg:grid lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1.1fr)_auto] lg:gap-4">
                <span>Election and Jurisdiction</span>
                <span>Polling-Unit Coverage</span>
                <span>Published Votes</span>
                <span className="text-right">Action</span>
              </div>

              <ul className="divide-y divide-line">
                {filteredElections.map((election) => {
                  const category = electionDisplayCategory(election);
                  const scope = electionScopeBadge(election);
                  const summary = election.summary;
                  const href = electionEntryHref(election);
                  const isMultiContest = election.publishedContestCount > 1;
                  const publishedPus = summary?.publishedPollingUnits ?? 0;
                  const expectedPus = summary?.expectedPollingUnits ?? 0;
                  const outstandingPus = summary?.unpublishedPollingUnits ?? 0;
                  const coveragePct = summary?.coveragePercent ?? 0;
                  const barWidth =
                    expectedPus > 0
                      ? Math.min(
                          100,
                          Math.max(publishedPus > 0 ? 2 : 0, (publishedPus / expectedPus) * 100),
                        )
                      : 0;

                  return (
                    <li
                      key={election.id}
                      className="px-4 py-3.5 transition-colors hover:bg-surface/60"
                    >
                      <div className="grid gap-3 lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1.1fr)_auto] lg:items-center lg:gap-4">
                        {/* Column 1: Election and Jurisdiction */}
                        <div className="min-w-0">
                          <Link
                            href={href}
                            className="block text-[15px] font-semibold leading-snug text-ink hover:text-pine hover:underline"
                          >
                            {cleanElectionTitle(election.name)}
                          </Link>
                          <p className="mt-1 text-xs text-muted">
                            <span className="font-medium text-pine">{category}</span>
                            {" · "}
                            <span>{scope}</span>
                            {isMultiContest
                              ? ` · ${election.publishedContestCount} contests`
                              : ""}
                          </p>
                          {summary?.jurisdictionLabel ? (
                            <p className="mt-0.5 truncate text-xs text-muted">
                              {summary.jurisdictionLabel}
                            </p>
                          ) : null}
                        </div>

                        {/* Column 2: Polling-Unit Coverage */}
                        <div className="min-w-0">
                          {summary ? (
                            <>
                              <div className="flex items-baseline justify-between gap-2 text-xs">
                                <span className="font-mono font-semibold text-ink">
                                  {formatNumber(publishedPus)} / {formatNumber(expectedPus)} PUs
                                </span>
                                <span className="font-mono font-semibold text-pine">
                                  {formatCoveragePercent(coveragePct, publishedPus)}
                                </span>
                              </div>
                              <div
                                className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-line"
                                role="progressbar"
                                aria-valuenow={coveragePct}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-label="Polling-unit coverage"
                              >
                                <div
                                  className="h-full rounded-full bg-pine"
                                  style={{ width: `${barWidth}%` }}
                                />
                              </div>
                              <p className="mt-1 text-xs text-muted">
                                {formatNumber(outstandingPus)} outstanding
                              </p>
                            </>
                          ) : (
                            <p className="text-xs text-muted">—</p>
                          )}
                        </div>

                        {/* Column 3: Published Votes */}
                        <div className="min-w-0">
                          {isMultiContest ? (
                            <p className="text-xs leading-5 text-muted">
                              Multiple contests — explore for breakdown
                            </p>
                          ) : summary ? (
                            <>
                              <p className="font-mono text-sm font-semibold text-ink">
                                {formatNumber(summary.totalValidVotes)}{" "}
                                <span className="font-sans text-xs font-normal text-muted">
                                  valid votes
                                </span>
                              </p>
                              {summary.leadingParty ? (
                                <p className="mt-0.5 text-xs text-muted">
                                  Leading:{" "}
                                  <span className="font-semibold text-ink">
                                    {summary.leadingParty.partyAcronym}
                                  </span>{" "}
                                  ({formatNumber(summary.leadingParty.votes)} ·{" "}
                                  {summary.leadingParty.percentage}%)
                                </p>
                              ) : null}
                            </>
                          ) : (
                            <p className="text-xs text-muted">—</p>
                          )}
                        </div>

                        {/* Column 4: Action */}
                        <div className="flex lg:justify-end">
                          <Link
                            href={href}
                            className="inline-flex min-h-9 w-full items-center justify-center gap-1 rounded border border-line bg-white px-3 text-xs font-semibold text-pine transition-colors hover:border-pine hover:bg-pine hover:text-white lg:w-auto"
                          >
                            Explore results <ArrowRightIcon size={14} />
                          </Link>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      ) : null}

      {/* Secondary Section: Recently Published Activity */}
      {!loading && !error && sortedActivity.length > 0 ? (
        <section
          className="mt-10 border-t border-line pt-7"
          aria-labelledby="recent-activity-heading"
        >
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="recent-activity-heading" className="text-sm font-semibold uppercase tracking-wide text-muted">
              Recently Published Activity
            </h2>
            {sortedActivity.length > INITIAL_ACTIVITY_COUNT ? (
              <button
                type="button"
                onClick={() => setShowAllActivity((prev) => !prev)}
                className="text-xs font-semibold text-pine hover:underline"
              >
                {showAllActivity
                  ? "Show fewer"
                  : `Show all ${sortedActivity.length}`}
              </button>
            ) : null}
          </div>

          <ul className="mt-3 divide-y divide-line border-y border-line bg-white">
            {visibleActivity.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-1 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div className="min-w-0">
                  <Link
                    href={electionEntryHref(item)}
                    className="font-medium text-ink hover:text-pine hover:underline"
                  >
                    {cleanElectionTitle(item.name)}
                  </Link>
                  <span className="ml-2 text-muted">{electionDisplayCategory(item)}</span>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-muted">
                  {item.summary ? (
                    <span className="font-mono text-ink">
                      {formatNumber(item.summary.publishedPollingUnits)} PU
                      {item.summary.publishedPollingUnits === 1 ? "" : "s"}
                    </span>
                  ) : null}
                  <span>{formatDateTime(item.latestPublishedAt)}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
