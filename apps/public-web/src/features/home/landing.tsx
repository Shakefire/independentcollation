"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { PublicPublishedContest, PublicPublishedElection } from "@election/api-contracts";
import { ArrowRightIcon, SearchIcon } from "@/components/icons/lucide-public";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingBlock } from "@/components/ui/loading-block";
import {
  fetchElectionDetail,
  describePublicFailure,
  fetchPublishedElections,
  formatDate,
} from "@/lib/public-api";

export function Landing() {
  const router = useRouter();
  const [elections, setElections] = useState<PublicPublishedElection[]>([]);
  const [contestsByElection, setContestsByElection] = useState<
    Record<string, PublicPublishedContest[]>
  >({});
  const [electionId, setElectionId] = useState("");
  const [contestId, setContestId] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const list = await fetchPublishedElections();
        if (cancelled) return;
        setElections(list.items);
        const first = list.items[0];
        if (first) {
          setElectionId(first.id);
          const detail = await fetchElectionDetail(first.id);
          if (cancelled) return;
          setContestsByElection({ [first.id]: detail.contests });
          setContestId(detail.contests[0]?.id ?? "");
        }
      } catch (err) {
        if (!cancelled) setError(describePublicFailure(err).description);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const contests = useMemo(
    () => contestsByElection[electionId] ?? [],
    [contestsByElection, electionId],
  );

  async function onElectionChange(nextId: string) {
    setElectionId(nextId);
    if (contestsByElection[nextId]) {
      setContestId(contestsByElection[nextId]![0]?.id ?? "");
      return;
    }
    try {
      const detail = await fetchElectionDetail(nextId);
      setContestsByElection((current) => ({ ...current, [nextId]: detail.contests }));
      setContestId(detail.contests[0]?.id ?? "");
    } catch (err) {
      setError(describePublicFailure(err).description);
      setContestId("");
    }
  }

  function viewResults() {
    if (!electionId || !contestId) {
      router.push("/results/unavailable");
      return;
    }
    router.push(`/results/${electionId}?contest=${contestId}&loc=national`);
  }

  function onSearch(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <section className="max-w-3xl">
        <h1 className="font-serif text-4xl tracking-tight text-ink sm:text-5xl">
          Explore published election results.
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-muted sm:text-lg">
          Browse published contests by election and location. Only results officially released for
          publication are displayed here.
        </p>
      </section>

      <form onSubmit={onSearch} className="mt-8 max-w-xl">
        <label className="relative block">
          <span className="sr-only">Search published elections</span>
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search elections by name"
            className="min-h-12 w-full rounded border border-line bg-white pl-10 pr-28 text-sm outline-none focus:border-pine"
          />
          <button
            type="submit"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex min-h-9 items-center rounded bg-pine px-3 text-sm font-semibold text-white"
          >
            Search
          </button>
        </label>
      </form>

      {loading ? <LoadingBlock label="Loading published elections..." /> : null}
      {!loading && error ? (
        <EmptyState
          title={
            error.toLowerCase().includes("could not be reached")
              ? "The results service is temporarily unavailable. Try again."
              : "Unable to load published elections."
          }
          description={error}
          actionHref="/"
          actionLabel="Retry"
        />
      ) : null}

      {!loading && !error ? (
        <section className="mt-10 max-w-xl space-y-4 rounded border border-line bg-white p-5">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-muted">Election</span>
            <select
              className="min-h-11 w-full rounded border border-line bg-white px-3 text-sm outline-none focus:border-pine"
              value={electionId}
              onChange={(event) => void onElectionChange(event.target.value)}
            >
              {elections.length === 0 ? (
                <option value="">No published elections are available yet.</option>
              ) : (
                elections.map((election) => (
                  <option key={election.id} value={election.id}>
                    {election.name}
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-muted">Contest</span>
            <select
              className="min-h-11 w-full rounded border border-line bg-white px-3 text-sm outline-none focus:border-pine"
              value={contestId}
              onChange={(event) => setContestId(event.target.value)}
              disabled={contests.length === 0}
            >
              {contests.length === 0 ? (
                <option value="">No published contests are available for this election.</option>
              ) : (
                contests.map((contest) => (
                  <option key={contest.id} value={contest.id}>
                    {contest.name}
                  </option>
                ))
              )}
            </select>
          </label>

          <button
            type="button"
            onClick={viewResults}
            disabled={!electionId || !contestId}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded bg-pine px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            View results <ArrowRightIcon size={16} />
          </button>
        </section>
      ) : null}

      <section className="mt-12">
        <h2 className="font-serif text-2xl text-ink">Published Elections</h2>
        <p className="mt-2 text-sm text-muted">
          Only elections with an active publication appear here.
        </p>
        {!loading && elections.length === 0 ? (
          <EmptyState
            title="No published elections are available yet."
            description="When election results are officially released for publication, they will appear on this page."
          />
        ) : null}
        <ul className="mt-6 space-y-3">
          {elections.map((election) => (
            <li key={election.id} className="rounded border border-line p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-semibold text-ink">{election.name}</p>
                  <p className="mt-1 text-sm text-muted">
                    {election.electionType} · {formatDate(election.electionDate)} ·{" "}
                    {election.publishedContestCount} published contest
                    {election.publishedContestCount === 1 ? "" : "s"}
                  </p>
                </div>
                <Link
                  href={`/results/${election.id}`}
                  className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-pine"
                >
                  Explore results <ArrowRightIcon size={16} />
                </Link>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
