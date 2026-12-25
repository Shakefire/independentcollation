"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  publicElectionCategories,
  type PublicPublishedElection,
} from "@election/api-contracts";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  RefreshCwIcon,
  SearchIcon,
} from "@/components/icons/lucide-public";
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
  formatDate,
  formatDateTime,
  formatNumber,
  isElectionSynthetic,
} from "@/lib/public-api";

export function Landing() {
  const router = useRouter();
  const [elections, setElections] = useState<PublicPublishedElection[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadElections = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchPublishedElections();
      setElections(list.items);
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
        item.electionDate,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [elections, selectedCategory, query]);

  const portalTotals = useMemo(() => {
    let totalContests = 0;
    let totalPublishedPus = 0;
    let totalValidVotes = 0;
    let latestPublishedAt: string | null = null;
    let syntheticCount = 0;

    for (const el of elections) {
      totalContests += el.publishedContestCount;
      if (el.summary) {
        totalPublishedPus += el.summary.publishedPollingUnits;
        totalValidVotes += el.summary.totalValidVotes;
      }
      if (isElectionSynthetic(el)) syntheticCount += 1;
      if (!latestPublishedAt || el.latestPublishedAt > latestPublishedAt) {
        latestPublishedAt = el.latestPublishedAt;
      }
    }
    return {
      totalElections: elections.length,
      totalContests,
      totalPublishedPus,
      totalValidVotes,
      latestPublishedAt,
      syntheticCount,
    };
  }, [elections]);

  const recentActivity = useMemo(() => {
    return [...elections]
      .sort((a, b) => b.latestPublishedAt.localeCompare(a.latestPublishedAt))
      .slice(0, 5);
  }, [elections]);

  function onSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
  }

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Institutional Page Header */}
      <section className="border-b border-line pb-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-pine">
              Public Results Portal
            </p>
            <h1 className="mt-1 font-serif text-3xl tracking-tight text-ink sm:text-4xl">
              Election Results
            </h1>
            <p className="mt-2 text-sm leading-6 text-muted sm:text-base">
              Inspect officially published election returns, polling-unit reporting coverage,
              constituency breakdowns, and verified EC8A result sheets. Select an election below to
              explore results by jurisdiction.
            </p>
          </div>

          <form onSubmit={onSearchSubmit} className="w-full lg:max-w-md">
            <label className="relative block">
              <span className="sr-only">
                Search elections, constituencies, states, LGAs, wards, or polling units
              </span>
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search election, state, LGA, ward, or PU code..."
                className="min-h-11 w-full rounded border border-line bg-white pl-10 pr-24 text-sm text-ink outline-none focus:border-pine"
              />
              <button
                type="submit"
                className="absolute right-1.5 top-1/2 inline-flex min-h-8 -translate-y-1/2 items-center rounded bg-pine px-3 text-xs font-semibold text-white hover:bg-[#183c2e]"
              >
                Lookup
              </button>
            </label>
          </form>
        </div>

        {/* Unmistakable Synthetic Test Data Notice when test datasets are published */}
        {!loading && portalTotals.syntheticCount > 0 ? (
          <div
            role="note"
            className="mt-5 flex items-start gap-3 rounded border border-amber-300 bg-amber-50/70 px-4 py-3 text-sm text-amber-950"
          >
            <AlertCircleIcon size={18} className="mt-0.5 text-amber-700" />
            <div className="min-w-0">
              <span className="font-semibold">Test Environment Data Notice:</span>{" "}
              {portalTotals.syntheticCount} of {portalTotals.totalElections} published election
              {portalTotals.totalElections === 1 ? "" : "s"} currently listed{" "}
              {portalTotals.syntheticCount === 1 ? "is" : "are"} clearly marked{" "}
              <span className="font-semibold">Synthetic Test</span> data for end-to-end verification
              and must not be mistaken for genuine official INEC returns.
            </div>
          </div>
        ) : null}
      </section>

      {/* Live Published Summary Bar */}
      {!loading && !error && elections.length > 0 ? (
        <section
          aria-label="Published results summary"
          className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          <div className="rounded border border-line bg-surface px-4 py-3">
            <p className="text-xs font-medium text-muted">Published elections</p>
            <p className="mt-1 text-2xl font-semibold text-ink">
              {formatNumber(portalTotals.totalElections)}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {formatNumber(portalTotals.totalContests)} published contest
              {portalTotals.totalContests === 1 ? "" : "s"}
            </p>
          </div>
          <div className="rounded border border-line bg-surface px-4 py-3">
            <p className="text-xs font-medium text-muted">Published polling units</p>
            <p className="mt-1 text-2xl font-semibold text-ink">
              {formatNumber(portalTotals.totalPublishedPus)}
            </p>
            <p className="mt-0.5 text-xs text-muted">Across all active publications</p>
          </div>
          <div className="rounded border border-line bg-surface px-4 py-3">
            <p className="text-xs font-medium text-muted">Published valid votes</p>
            <p className="mt-1 text-2xl font-semibold text-ink">
              {formatNumber(portalTotals.totalValidVotes)}
            </p>
            <p className="mt-0.5 text-xs text-muted">Reconciled from published units</p>
          </div>
          <div className="rounded border border-line bg-surface px-4 py-3">
            <p className="text-xs font-medium text-muted">Latest publication</p>
            <p className="mt-1 text-sm font-semibold text-ink">
              {portalTotals.latestPublishedAt
                ? formatDateTime(portalTotals.latestPublishedAt)
                : "—"}
            </p>
            <p className="mt-0.5 text-xs text-muted">Actual server timestamp</p>
          </div>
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

      {/* Unified Category Filter + Election Results Explorer */}
      {!loading && !error ? (
        <section className="mt-8" aria-labelledby="published-elections-heading">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 id="published-elections-heading" className="font-serif text-2xl text-ink">
                Published Elections
              </h2>
              <p className="mt-1 text-sm text-muted">
                Choose a category or select any election to open its geographical results breakdown
                and polling-unit sheets.
              </p>
            </div>
            {elections.length > 0 ? (
              <p className="text-sm text-muted">
                Showing {filteredElections.length} of {elections.length} published election
                {elections.length === 1 ? "" : "s"}
              </p>
            ) : null}
          </div>

          {categoriesPresent.length > 1 ? (
            <div
              className="mt-4 flex flex-wrap gap-2"
              role="tablist"
              aria-label="Filter published elections by category"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === "all"}
                onClick={() => setSelectedCategory("all")}
                className={`min-h-9 rounded border px-3 text-xs font-semibold transition-colors ${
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
                    className={`min-h-9 rounded border px-3 text-xs font-semibold transition-colors ${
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
          ) : null}

          {elections.length === 0 ? (
            <EmptyState
              title="No published elections are available yet."
              description="When election results are officially released for publication, they will appear on this page."
            />
          ) : filteredElections.length === 0 ? (
            <div className="mt-6 rounded border border-line bg-surface p-6 text-center">
              <p className="font-semibold text-ink">No elections match your current filter.</p>
              <p className="mt-1 text-sm text-muted">
                Clear the search box or switch category, or use{" "}
                <Link href={`/search?q=${encodeURIComponent(query.trim())}`} className="font-semibold text-pine underline">
                  Polling Unit Lookup
                </Link>{" "}
                to search inside states, LGAs, wards, and polling units.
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
            <div className="mt-5 overflow-hidden rounded border border-line bg-white">
              {/* Desktop Header Row */}
              <div className="hidden border-b border-line bg-surface px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted lg:grid lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.25fr)_minmax(0,1fr)_auto] lg:gap-4">
                <span>Election &amp; Jurisdiction</span>
                <span>Polling-Unit Coverage</span>
                <span>Published Votes</span>
                <span className="text-right">Action</span>
              </div>

              <ul className="divide-y divide-line">
                {filteredElections.map((election) => {
                  const category = electionDisplayCategory(election);
                  const scope = electionScopeBadge(election);
                  const synthetic = isElectionSynthetic(election);
                  const summary = election.summary;
                  const href = electionEntryHref(election);
                  const publishedPus = summary?.publishedPollingUnits ?? 0;
                  const expectedPus = summary?.expectedPollingUnits ?? 0;
                  const outstandingPus = summary?.unpublishedPollingUnits ?? 0;
                  const coveragePct = summary?.coveragePercent ?? 0;
                  const barWidth =
                    expectedPus > 0
                      ? Math.min(100, Math.max(publishedPus > 0 ? 2 : 0, (publishedPus / expectedPus) * 100))
                      : 0;

                  return (
                    <li
                      key={election.id}
                      className="px-4 py-4 transition-colors hover:bg-surface/60"
                    >
                      <div className="grid gap-4 lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.25fr)_minmax(0,1fr)_auto] lg:items-center">
                        {/* Column 1: Classification, Title, Jurisdiction & Timestamps */}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center rounded bg-pine-soft px-2 py-0.5 text-xs font-semibold text-pine">
                              {category}
                            </span>
                            <span className="inline-flex items-center rounded border border-line bg-surface px-2 py-0.5 text-xs font-medium text-muted">
                              {scope}
                            </span>
                            {synthetic ? (
                              <span className="inline-flex items-center rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">
                                Synthetic Test
                              </span>
                            ) : null}
                            {summary?.hasPublicEvidence ? (
                              <span className="inline-flex items-center rounded border border-line px-2 py-0.5 text-xs text-muted">
                                EC8A Public
                              </span>
                            ) : null}
                          </div>

                          <Link
                            href={href}
                            className="mt-2 block text-base font-semibold text-ink hover:text-pine hover:underline"
                          >
                            {cleanElectionTitle(election.name)}
                          </Link>

                          <p className="mt-1 text-xs text-muted">
                            {summary?.jurisdictionLabel ? (
                              <>
                                <span className="font-medium text-ink">
                                  {summary.jurisdictionLabel}
                                </span>
                                {" · "}
                              </>
                            ) : null}
                            {election.publishedContestCount} published contest
                            {election.publishedContestCount === 1 ? "" : "s"}
                            {" · "}
                            Election date: {formatDate(election.electionDate)}
                          </p>
                          <p className="mt-0.5 text-xs text-muted">
                            Published {formatDateTime(election.latestPublishedAt)}
                          </p>
                        </div>

                        {/* Column 2: Polling-Unit Coverage */}
                        <div className="min-w-0">
                          {summary ? (
                            <>
                              <div className="flex items-baseline justify-between gap-2 text-xs">
                                <span className="font-semibold text-ink">
                                  {formatNumber(publishedPus)} / {formatNumber(expectedPus)} PUs
                                </span>
                                <span className="font-semibold text-pine">
                                  {formatCoveragePercent(coveragePct, publishedPus)}
                                </span>
                              </div>
                              <div
                                className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-line"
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
                                {formatNumber(outstandingPus)} outstanding polling unit
                                {outstandingPus === 1 ? "" : "s"}
                              </p>
                            </>
                          ) : (
                            <p className="text-xs text-muted">Open to inspect coverage</p>
                          )}
                        </div>

                        {/* Column 3: Votes & Leading Party */}
                        <div className="min-w-0">
                          {summary ? (
                            <>
                              <p className="text-sm font-semibold text-ink">
                                {formatNumber(summary.totalValidVotes)}{" "}
                                <span className="text-xs font-normal text-muted">valid votes</span>
                              </p>
                              {summary.leadingParty ? (
                                <p className="mt-1 text-xs text-muted">
                                  Leading:{" "}
                                  <span className="font-semibold text-ink">
                                    {summary.leadingParty.partyAcronym}
                                  </span>{" "}
                                  ({formatNumber(summary.leadingParty.votes)} ·{" "}
                                  {summary.leadingParty.percentage}%)
                                </p>
                              ) : election.publishedContestCount > 1 ? (
                                <p className="mt-1 text-xs text-muted">
                                  Multiple contests — open to view per-constituency totals
                                </p>
                              ) : (
                                <p className="mt-1 text-xs text-muted">
                                  {formatNumber(summary.totalVotesCast)} total votes cast
                                </p>
                              )}
                            </>
                          ) : (
                            <p className="text-xs text-muted">—</p>
                          )}
                        </div>

                        {/* Column 4: Direct Results Action */}
                        <div className="flex lg:justify-end">
                          <Link
                            href={href}
                            className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded border border-pine bg-white px-3.5 text-sm font-semibold text-pine transition-colors hover:bg-pine hover:text-white lg:w-auto"
                          >
                            Explore results <ArrowRightIcon size={15} />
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

      {/* Recently Published Activity */}
      {!loading && !error && recentActivity.length > 0 ? (
        <section className="mt-10 border-t border-line pt-8" aria-labelledby="recent-activity-heading">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
            <h2 id="recent-activity-heading" className="font-serif text-xl text-ink">
              Recently Published Activity
            </h2>
            <Link href="/search" className="text-sm font-semibold text-pine hover:underline">
              Search polling units and locations →
            </Link>
          </div>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {recentActivity.map((item) => (
              <li key={item.id} className="rounded border border-line bg-surface p-3.5">
                <p className="text-xs font-medium text-muted">
                  Published {formatDateTime(item.latestPublishedAt)}
                </p>
                <Link
                  href={electionEntryHref(item)}
                  className="mt-1 block text-sm font-semibold text-ink hover:text-pine hover:underline"
                >
                  {cleanElectionTitle(item.name)}
                </Link>
                <p className="mt-1 text-xs text-muted">
                  {electionDisplayCategory(item)}
                  {item.summary
                    ? ` · ${formatNumber(item.summary.publishedPollingUnits)} published PU${
                        item.summary.publishedPollingUnits === 1 ? "" : "s"
                      }`
                    : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
