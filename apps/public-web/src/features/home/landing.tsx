"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { PublicPublishedElection } from "@election/api-contracts";
import { ChevronRightIcon, RefreshCwIcon, SearchIcon } from "@/components/icons/lucide-public";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingBlock } from "@/components/ui/loading-block";
import {
  IREV_ELECTION_TYPE_GROUPS,
  cleanElectionTitle,
  describePublicFailure,
  electionDisplayCategory,
  electionEntryHref,
  fetchPublishedElections,
  formatDate,
} from "@/lib/public-api";

const RECENT_COUNT = 5;

export function Landing() {
  const router = useRouter();
  const [elections, setElections] = useState<PublicPublishedElection[]>([]);
  const [query, setQuery] = useState("");
  const [showAllRecent, setShowAllRecent] = useState(false);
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

  const sortedRecentElections = useMemo(() => {
    return [...elections].sort((a, b) =>
      b.latestPublishedAt.localeCompare(a.latestPublishedAt),
    );
  }, [elections]);

  const recentElections = useMemo(() => {
    return showAllRecent
      ? sortedRecentElections
      : sortedRecentElections.slice(0, RECENT_COUNT);
  }, [sortedRecentElections, showAllRecent]);

  const countsByGroup = useMemo(() => {
    const map = new Map<string, number>();
    for (const group of IREV_ELECTION_TYPE_GROUPS) {
      map.set(group.slug, 0);
    }
    for (const el of elections) {
      const cat = electionDisplayCategory(el);
      const group = IREV_ELECTION_TYPE_GROUPS.find((g) => g.categories.includes(cat));
      if (group) {
        map.set(group.slug, (map.get(group.slug) ?? 0) + 1);
      }
    }
    return map;
  }, [elections]);

  function onSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-3 py-6 sm:px-6 sm:py-8">
      <div className="rounded-md bg-white px-4 py-6 shadow-sm sm:px-8 sm:py-8">
        {/* Heading + Compact Search */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[26px]">
            Select Election type
          </h1>

          <form onSubmit={onSearchSubmit} className="w-full sm:max-w-xs">
            <div className="flex gap-2">
              <label className="relative block flex-1">
                <span className="sr-only">Search election or location</span>
                <SearchIcon
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search election or location..."
                  className="min-h-10 w-full rounded border border-line bg-white pl-9 pr-3 text-sm text-ink outline-none focus:border-pine"
                />
              </label>
              <button
                type="submit"
                className="inline-flex min-h-10 shrink-0 items-center justify-center rounded bg-pine px-3.5 text-sm font-semibold text-white hover:bg-pine-dark"
              >
                Search
              </button>
            </div>
          </form>
        </div>

        {loading ? <LoadingBlock label="Loading published elections..." /> : null}

        {!loading && error ? (
          <div className="mt-6 rounded border border-line bg-surface p-6">
            <p className="font-semibold text-ink">Unable to load published elections.</p>
            <p className="mt-1 text-sm text-muted">{error}</p>
            <button
              type="button"
              onClick={() => void loadElections()}
              className="mt-4 inline-flex min-h-10 items-center gap-2 rounded bg-pine px-4 text-sm font-semibold text-white hover:bg-pine-dark"
            >
              <RefreshCwIcon size={15} /> Retry
            </button>
          </div>
        ) : null}

        {!loading && !error ? (
          <div className="mt-6">
            {/* Upper Section: Most Recent or Ongoing Elections */}
            <section
              aria-labelledby="recent-elections-heading"
              className="rounded border border-sky-200 bg-white p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-3">
                <h2 id="recent-elections-heading" className="text-base font-medium text-muted">
                  Most Recent or ongoing elections
                </h2>
                {sortedRecentElections.length > 0 ? (
                  <span className="text-xs text-muted">
                    Showing {recentElections.length} of {sortedRecentElections.length}
                  </span>
                ) : null}
              </div>

              {recentElections.length === 0 ? (
                <div className="mt-4">
                  <EmptyState
                    title="No published elections are available yet."
                    description="When election results are officially published, they will appear here."
                  />
                </div>
              ) : (
                <>
                  <ul className="mt-4 space-y-1">
                    {recentElections.map((election, idx) => (
                      <li
                        key={election.id}
                        className={idx % 2 === 0 ? "bg-[#f4f4f4]" : "bg-white"}
                      >
                        <Link
                          href={electionEntryHref(election)}
                          className="flex items-center gap-3 px-4 py-3.5 text-sm font-semibold text-pine underline decoration-pine/60 underline-offset-2 transition-colors hover:bg-pine-soft/50"
                        >
                          <SearchIcon size={15} className="shrink-0 text-ink/75" />
                          <span className="min-w-0">
                            {cleanElectionTitle(election.name)} — {formatDate(election.electionDate)}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>

                  {sortedRecentElections.length > RECENT_COUNT ? (
                    <div className="mt-4 flex justify-end border-t border-line pt-3">
                      <button
                        type="button"
                        onClick={() => setShowAllRecent((prev) => !prev)}
                        className="inline-flex min-h-9 items-center gap-1 rounded border border-line bg-white px-3.5 text-xs font-semibold text-pine transition-colors hover:border-pine hover:bg-pine-soft/50"
                      >
                        {showAllRecent
                          ? "Show less"
                          : `View more (${sortedRecentElections.length - RECENT_COUNT} more)`}
                      </button>
                    </div>
                  ) : null}
                </>
              )}
            </section>

            {/* Clear Visual Separation & Lower Section: Browse by Election Type */}
            <section
              aria-labelledby="election-types-heading"
              className="mt-10 border-t-2 border-line pt-8"
            >
              <div className="mb-4">
                <h2
                  id="election-types-heading"
                  className="text-lg font-semibold tracking-tight text-ink"
                >
                  Browse by Election Type
                </h2>
                <p className="mt-1 text-xs text-muted">
                  Select an election category to view all published elections of that type.
                </p>
              </div>

              <ul className="divide-y divide-line border-y border-line">
                {IREV_ELECTION_TYPE_GROUPS.map((group, idx) => {
                  const count = countsByGroup.get(group.slug) ?? 0;
                  return (
                    <li
                      key={group.slug}
                      className={idx % 2 === 0 ? "bg-[#f4f4f4]" : "bg-white"}
                    >
                      <Link
                        href={`/elections/types/${group.slug}`}
                        className="flex min-h-14 items-center justify-between gap-4 px-4 py-4 transition-colors hover:bg-pine-soft/50 sm:px-5"
                      >
                        <span className="text-sm font-semibold text-pine underline decoration-pine/60 underline-offset-2 sm:text-[15px]">
                          {group.label}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-pine">
                          {count > 0 ? (
                            <span className="mr-2 text-xs font-normal text-muted">({count})</span>
                          ) : null}
                          <span className="underline underline-offset-2">View</span>
                          <ChevronRightIcon size={15} />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        ) : null}
      </div>
    </main>
  );
}
