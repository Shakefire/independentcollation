"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { PublicSearchResult } from "@election/api-contracts";
import { ArrowRightIcon } from "@/components/icons/lucide-public";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingBlock } from "@/components/ui/loading-block";
import {
  encodePublicLocation,
  fetchPublicSearch,
  formatDate,
  publicErrorMessage,
} from "@/lib/public-api";

export function SearchPage({ query }: { query: string }) {
  const [data, setData] = useState<PublicSearchResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  if (loading) return <LoadingBlock label="Searching published records..." />;
  if (error) {
    return (
      <EmptyState
        title="Search unavailable"
        description={error}
        actionHref="/search"
        actionLabel="Try again"
      />
    );
  }
  if (!data) return null;

  const empty =
    data.elections.length === 0 && data.contests.length === 0 && data.geography.length === 0;

  if (query.trim() && empty) {
    return (
      <EmptyState
        title="No results found"
        description={`No published elections or contests matched “${query}”. Try another search term.`}
        actionHref="/"
        actionLabel="Back to homepage"
      />
    );
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <h1 className="font-serif text-3xl tracking-tight text-ink">Election search results</h1>
      <p className="mt-2 text-sm text-muted">
        {query.trim()
          ? `Showing published matches for “${query}”.`
          : "All published elections."}
      </p>

      <section className="mt-8 space-y-3">
        <h2 className="text-sm font-medium text-muted">Elections</h2>
        {data.elections.length === 0 ? (
          <p className="text-sm text-muted">No matching published elections.</p>
        ) : (
          <ul className="space-y-3">
            {data.elections.map((election) => (
              <li key={election.id} className="rounded border border-line p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-semibold text-ink">{election.name}</p>
                    <p className="mt-1 text-sm text-muted">
                      {election.electionType} · {formatDate(election.electionDate)}
                    </p>
                  </div>
                  <Link
                    href={`/results/${election.id}`}
                    className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-pine"
                  >
                    View results <ArrowRightIcon size={16} />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {data.contests.length > 0 ? (
        <section className="mt-10 space-y-3">
          <h2 className="text-sm font-medium text-muted">Contests</h2>
          <ul className="space-y-3">
            {data.contests.map((contest) => (
              <li key={contest.id} className="rounded border border-line p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-semibold text-ink">{contest.name}</p>
                    <p className="mt-1 text-sm text-muted">{contest.electionName}</p>
                  </div>
                  <Link
                    href={`/results/${contest.electionId}?contest=${contest.id}&loc=national`}
                    className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-pine"
                  >
                    Open contest <ArrowRightIcon size={16} />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data.geography.length > 0 ? (
        <section className="mt-10 space-y-3">
          <h2 className="text-sm font-medium text-muted">Locations</h2>
          <ul className="space-y-3">
            {data.geography.map((item) => (
              <li key={`${item.level}-${item.id}-${item.contestId}`} className="rounded border border-line p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-semibold text-ink">
                      {item.name}
                      {item.code ? ` (${item.code})` : ""}
                    </p>
                    <p className="mt-1 text-sm text-muted">
                      {item.electionName} · {item.contestName} · {item.level}
                    </p>
                  </div>
                  <Link
                    href={`/results/${item.electionId}?contest=${item.contestId}&loc=${encodePublicLocation(
                      {
                        level: item.level,
                        stateId: item.level === "state" ? item.id : undefined,
                        lgaId: item.level === "lga" ? item.id : undefined,
                      },
                    )}`}
                    className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-pine"
                  >
                    Open location <ArrowRightIcon size={16} />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
