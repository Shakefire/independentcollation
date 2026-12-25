"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { PublicSearchResult } from "@election/api-contracts";
import { ArrowLeftIcon, ArrowRightIcon, SearchIcon } from "@/components/icons/lucide-public";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingBlock } from "@/components/ui/loading-block";
import {
  cleanElectionTitle,
  electionDisplayCategory,
  electionEntryHref,
  electionScopeBadge,
  encodePublicLocation,
  fetchPublicSearch,
  formatDate,
  formatNumber,
  isElectionSynthetic,
  publicErrorMessage,
} from "@/lib/public-api";

function geoLevelBadge(level: string): string {
  if (level === "polling_unit") return "Polling Unit";
  if (level === "ward") return "Ward";
  if (level === "lga") return "LGA / Area Council";
  if (level === "state") return "State";
  if (level === "region") return "Geopolitical Zone";
  return level;
}

export function SearchPage({ query }: { query: string }) {
  const router = useRouter();
  const [input, setInput] = useState(query);
  const [data, setData] = useState<PublicSearchResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setInput(query);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await fetchPublicSearch(query);
        if (!cancelled) setData(result);
      } catch (err) {
        if (!cancelled) setError(publicErrorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [query]);

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = input.trim();
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-pine hover:underline"
      >
        <ArrowLeftIcon size={15} /> Back to Election Results
      </Link>

      <h1 className="mt-3 font-serif text-3xl tracking-tight text-ink">
        Polling Unit &amp; Election Lookup
      </h1>
      <p className="mt-2 text-sm text-muted">
        Search across officially published elections, constituencies, states, LGAs, Area Councils,
        wards, and polling units by name or official code. Unpublished records are never shown.
      </p>

      <form onSubmit={onSubmit} className="mt-5 max-w-2xl">
        <label className="relative block">
          <span className="sr-only">Search published records</span>
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Try Lagos, Abaji, Akko, Enugu, Senatorial, or a PU code like 001..."
            className="min-h-12 w-full rounded border border-line bg-white pl-10 pr-28 text-sm text-ink outline-none focus:border-pine"
          />
          <button
            type="submit"
            className="absolute right-1.5 top-1/2 inline-flex min-h-9 -translate-y-1/2 items-center rounded bg-pine px-4 text-sm font-semibold text-white hover:bg-[#183c2e]"
          >
            Search
          </button>
        </label>
      </form>

      {loading ? <LoadingBlock label="Searching published records..." /> : null}

      {!loading && error ? (
        <EmptyState
          title="Search unavailable"
          description={error}
          actionHref="/search"
          actionLabel="Try again"
        />
      ) : null}

      {!loading && !error && data ? (
        (() => {
          const empty =
            data.elections.length === 0 &&
            data.contests.length === 0 &&
            data.geography.length === 0;

          if (query.trim() && empty) {
            return (
              <EmptyState
                title="No results found"
                description={`No published elections, contests, or locations matched “${query}”. Try a state name, LGA/Area Council, ward, constituency, or polling unit code.`}
                actionHref="/"
                actionLabel="Back to Election Results"
              />
            );
          }

          return (
            <div className="mt-8 space-y-10">
              <p className="text-sm text-muted">
                {query.trim()
                  ? `Showing ${formatNumber(data.total)} published match${data.total === 1 ? "" : "es"} for “${query}”.`
                  : `Showing all ${formatNumber(data.elections.length)} published elections. Enter at least 2 characters to search wards and polling units.`}
              </p>

              {/* Elections */}
              <section className="space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Elections ({data.elections.length})
                </h2>
                {data.elections.length === 0 ? (
                  <p className="text-sm text-muted">No matching published elections.</p>
                ) : (
                  <ul className="divide-y divide-line rounded border border-line bg-white">
                    {data.elections.map((election) => (
                      <li key={election.id} className="p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center rounded bg-pine-soft px-2 py-0.5 text-xs font-semibold text-pine">
                                {electionDisplayCategory(election)}
                              </span>
                              <span className="inline-flex items-center rounded border border-line px-2 py-0.5 text-xs text-muted">
                                {electionScopeBadge(election)}
                              </span>
                              {isElectionSynthetic(election) ? (
                                <span className="inline-flex items-center rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">
                                  Synthetic Test
                                </span>
                              ) : null}
                            </div>
                            <p className="mt-1.5 font-semibold text-ink">
                              {cleanElectionTitle(election.name)}
                            </p>
                            <p className="mt-0.5 text-xs text-muted">
                              {election.summary?.jurisdictionLabel
                                ? `${election.summary.jurisdictionLabel} · `
                                : ""}
                              {formatDate(election.electionDate)}
                              {election.summary
                                ? ` · ${formatNumber(election.summary.publishedPollingUnits)} / ${formatNumber(election.summary.expectedPollingUnits)} PUs published`
                                : ""}
                            </p>
                          </div>
                          <Link
                            href={electionEntryHref(election)}
                            className="inline-flex min-h-10 shrink-0 items-center gap-1 text-sm font-semibold text-pine hover:underline"
                          >
                            Explore results <ArrowRightIcon size={15} />
                          </Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Contests & Constituencies */}
              {data.contests.length > 0 ? (
                <section className="space-y-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Contests &amp; Constituencies ({data.contests.length})
                  </h2>
                  <ul className="divide-y divide-line rounded border border-line bg-white">
                    {data.contests.map((contest) => (
                      <li key={contest.id} className="p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <p className="font-semibold text-ink">{contest.name}</p>
                            <p className="mt-0.5 text-xs text-muted">
                              {cleanElectionTitle(contest.electionName)}
                              {contest.constituency ? ` · ${contest.constituency}` : ""}
                              {` · ${contest.position}`}
                            </p>
                          </div>
                          <Link
                            href={`/results/${contest.electionId}?contest=${contest.id}`}
                            className="inline-flex min-h-10 shrink-0 items-center gap-1 text-sm font-semibold text-pine hover:underline"
                          >
                            Open contest <ArrowRightIcon size={15} />
                          </Link>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {/* Published Geography & Polling Units */}
              {data.geography.length > 0 ? (
                <section className="space-y-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Published Locations &amp; Polling Units ({data.geography.length})
                  </h2>
                  <ul className="divide-y divide-line rounded border border-line bg-white">
                    {data.geography.map((item) => {
                      const loc = encodePublicLocation({
                        level: item.level,
                        stateId: item.level === "state" ? item.id : undefined,
                        lgaId: item.level === "lga" ? item.id : undefined,
                        wardId: item.level === "ward" ? item.id : undefined,
                        pollingUnitId: item.level === "polling_unit" ? item.id : undefined,
                      });
                      return (
                        <li
                          key={`${item.level}-${item.id}-${item.contestId}`}
                          className="p-4"
                        >
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center rounded bg-surface px-2 py-0.5 text-xs font-semibold text-pine border border-line">
                                  {geoLevelBadge(item.level)}
                                </span>
                                {item.code ? (
                                  <span className="font-mono text-xs text-muted">
                                    Code {item.code}
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-1 font-semibold text-ink">{item.name}</p>
                              <p className="mt-0.5 text-xs text-muted">
                                {item.parentLabel ? `${item.parentLabel} · ` : ""}
                                {cleanElectionTitle(item.electionName)} · {item.contestName}
                              </p>
                            </div>
                            <Link
                              href={`/results/${item.electionId}?contest=${item.contestId}&loc=${loc}`}
                              className="inline-flex min-h-10 shrink-0 items-center gap-1 text-sm font-semibold text-pine hover:underline"
                            >
                              {item.level === "polling_unit"
                                ? "View result sheet"
                                : "Open location"}{" "}
                              <ArrowRightIcon size={15} />
                            </Link>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}
            </div>
          );
        })()
      ) : null}
    </main>
  );
}
