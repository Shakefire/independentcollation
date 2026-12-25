"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  publicElectionCategories,
  type PublicPublishedElection,
} from "@election/api-contracts";
import { RefreshCwIcon, SearchIcon } from "@/components/icons/lucide-public";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingBlock } from "@/components/ui/loading-block";
import {
  cleanElectionTitle,
  describePublicFailure,
  electionDisplayCategory,
  electionEntryHref,
  electionScopeBadge,
  fetchPublishedElections,
  formatDate,
  formatNumber,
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
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [elections, selectedCategory, query]);

  function onSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-3 py-6 sm:px-6 sm:py-8">
      <div className="rounded-md bg-white px-4 py-6 shadow-sm sm:px-8 sm:py-8">
        {/* Clean Page Heading */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              Select Election
            </h1>
            <p className="mt-1 text-sm text-muted">
              Choose an election to browse results by location and view polling-unit result sheets.
            </p>
          </div>

          <form onSubmit={onSearchSubmit} className="w-full sm:max-w-sm">
            <div className="flex gap-2">
              <label className="relative block flex-1">
                <span className="sr-only">Search election or location</span>
                <SearchIcon
                  size={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search election, state, LGA, ward or PU..."
                  className="min-h-10 w-full rounded border border-line bg-white pl-9 pr-3 text-sm text-ink outline-none focus:border-pine"
                />
              </label>
              <button
                type="submit"
                className="inline-flex min-h-10 shrink-0 items-center justify-center rounded bg-pine px-4 text-sm font-semibold text-white hover:bg-pine-dark"
              >
                Search
              </button>
            </div>
          </form>
        </div>

        {/* Election Type Filter Pills */}
        {!loading && !error && categoriesPresent.length > 1 ? (
          <div className="mt-6 -mx-4 px-4 sm:mx-0 sm:px-0">
            <div
              className="flex flex-nowrap gap-2 overflow-x-auto pb-2 sm:flex-wrap sm:overflow-visible sm:pb-0"
              role="tablist"
              aria-label="Select election type"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === "all"}
                onClick={() => setSelectedCategory("all")}
                className={`min-h-9 shrink-0 whitespace-nowrap rounded border px-3 text-xs font-medium transition-colors ${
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
                    className={`min-h-9 shrink-0 whitespace-nowrap rounded border px-3 text-xs font-medium transition-colors ${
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

        {/* Spacious IReV-Style Election List */}
        {!loading && !error ? (
          <section className="mt-6 rounded border border-line" aria-labelledby="elections-list-heading">
            <div className="flex items-center justify-between border-b border-line bg-white px-4 py-3 sm:px-5">
              <h2 id="elections-list-heading" className="text-sm font-medium text-muted">
                Published elections
              </h2>
              <span className="text-xs text-muted">
                {filteredElections.length} of {elections.length}
              </span>
            </div>

            {elections.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No published elections are available yet."
                  description="When election results are officially published, they will appear here."
                />
              </div>
            ) : filteredElections.length === 0 ? (
              <div className="p-6 text-center">
                <p className="text-sm font-medium text-ink">No matching elections found.</p>
                <p className="mt-1 text-xs text-muted">
                  Press Search to look up states, LGAs, wards, or polling units directly.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setSelectedCategory("all");
                  }}
                  className="mt-3 inline-flex min-h-9 items-center rounded border border-line bg-white px-3.5 text-xs font-semibold text-ink hover:bg-surface"
                >
                  Reset filter
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {filteredElections.map((election, index) => {
                  const category = electionDisplayCategory(election);
                  const href = electionEntryHref(election);
                  const summary = election.summary;
                  const striped = index % 2 === 0;

                  return (
                    <li
                      key={election.id}
                      className={striped ? "bg-surface/80" : "bg-white"}
                    >
                      <Link
                        href={href}
                        className="flex flex-col gap-2 px-4 py-4 transition-colors hover:bg-pine-soft/50 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <SearchIcon size={16} className="mt-1 shrink-0 text-ink/70" />
                          <div className="min-w-0">
                            <span className="block text-sm font-semibold text-pine underline-offset-2 hover:underline sm:text-[15px]">
                              {cleanElectionTitle(election.name)} — {formatDate(election.electionDate)}
                            </span>
                            <span className="mt-0.5 block text-xs text-muted">
                              {category}
                              {summary?.jurisdictionLabel ? ` · ${summary.jurisdictionLabel}` : ""}
                            </span>
                          </div>
                        </div>

                        {summary ? (
                          <div className="flex shrink-0 items-center gap-2 pl-7 text-xs sm:pl-0">
                            <span className="rounded bg-pine-bright px-2 py-0.5 font-medium text-white">
                              Uploaded results: {formatNumber(summary.publishedPollingUnits)}
                            </span>
                            <span className="text-muted">
                              / {formatNumber(summary.expectedPollingUnits)}
                            </span>
                          </div>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : null}
      </div>
    </main>
  );
}
