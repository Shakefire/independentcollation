"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { PublicPublishedElection } from "@election/api-contracts";
import { ArrowLeftIcon, RefreshCwIcon, SearchIcon } from "@/components/icons/lucide-public";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingBlock } from "@/components/ui/loading-block";
import {
  cleanElectionTitle,
  describePublicFailure,
  electionDisplayCategory,
  electionEntryHref,
  extractStatesFromElection,
  fetchPublishedElections,
  findElectionTypeGroup,
  formatDate,
  formatNumber,
} from "@/lib/public-api";

export function ElectionTypePage({ slug }: { slug: string }) {
  const group = findElectionTypeGroup(slug);
  const [elections, setElections] = useState<PublicPublishedElection[]>([]);
  const [selectedState, setSelectedState] = useState<string>("");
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

  const matchingElections = useMemo(() => {
    if (!group) return [];
    return elections.filter((el) => group.categories.includes(electionDisplayCategory(el)));
  }, [elections, group]);

  const availableStates = useMemo(() => {
    const states = new Set<string>();
    for (const el of matchingElections) {
      for (const st of extractStatesFromElection(el)) {
        states.add(st);
      }
    }
    return [...states].sort((a, b) => a.localeCompare(b));
  }, [matchingElections]);

  const visibleElections = useMemo(() => {
    if (!selectedState) return matchingElections;
    return matchingElections.filter((el) =>
      extractStatesFromElection(el).includes(selectedState),
    );
  }, [matchingElections, selectedState]);

  if (!group) {
    return (
      <main className="mx-auto w-full max-w-5xl px-3 py-6 sm:px-6 sm:py-8">
        <div className="rounded-md bg-white px-4 py-8 shadow-sm sm:px-8">
          <EmptyState
            title="Election type not found"
            description="Select one of the available election types to browse published results."
            actionHref="/"
            actionLabel="Back to Select Election type"
          />
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-3 py-6 sm:px-6 sm:py-8">
      <div className="rounded-md bg-white px-4 py-6 shadow-sm sm:px-8 sm:py-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-pine hover:underline"
        >
          <ArrowLeftIcon size={14} /> Select Election type
        </Link>

        {/* Top Header + Optional "Select a state" Dropdown (IReV Screens 2–4) */}
        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-normal tracking-tight text-ink sm:text-[26px]">
              {group.label}
            </h1>
            <p className="mt-1.5 text-xs text-muted">Select any election to view results.</p>
          </div>

          {group.supportsStateFilter && availableStates.length > 0 ? (
            <div className="w-full sm:w-52">
              <select
                aria-label="Filter by state"
                value={selectedState}
                onChange={(e) => setSelectedState(e.target.value)}
                className="min-h-10 w-full rounded-xs border-b border-line bg-[#f4f4f4] px-3 text-sm text-ink outline-none focus:border-pine"
              >
                <option value="">Select a state</option>
                {availableStates.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-muted">Filter by state</p>
            </div>
          ) : null}
        </div>

        {loading ? <LoadingBlock label={`Loading ${group.label.toLowerCase()}s...`} /> : null}

        {!loading && error ? (
          <div className="mt-6 rounded border border-line bg-surface p-6">
            <p className="font-semibold text-ink">Unable to load published elections.</p>
            <p className="mt-1 text-sm text-muted">{error}</p>
            <button
              type="button"
              onClick={() => void loadElections()}
              className="mt-4 inline-flex min-h-9 items-center gap-1.5 rounded bg-pine px-4 text-xs font-semibold text-white"
            >
              <RefreshCwIcon size={14} /> Retry
            </button>
          </div>
        ) : null}

        {!loading && !error ? (
          visibleElections.length === 0 ? (
            <div className="mt-6 rounded bg-surface p-6 text-center">
              <p className="text-sm font-medium text-ink">
                No published elections found
                {selectedState ? ` in ${selectedState}` : ""} for this category yet.
              </p>
              {selectedState ? (
                <button
                  type="button"
                  onClick={() => setSelectedState("")}
                  className="mt-3 inline-flex min-h-9 items-center rounded border border-line bg-white px-3.5 text-xs font-semibold text-ink hover:bg-surface"
                >
                  Show all states
                </button>
              ) : null}
            </div>
          ) : (
            <ul className="mt-6 divide-y divide-line border-b border-line">
              {visibleElections.map((election, idx) => (
                <li
                  key={election.id}
                  className={idx % 2 === 0 ? "bg-[#f4f4f4]" : "bg-white"}
                >
                  <Link
                    href={electionEntryHref(election)}
                    className="flex flex-col gap-2 px-4 py-4 transition-colors hover:bg-pine-soft/50 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <SearchIcon size={15} className="shrink-0 text-ink/75" />
                      <div className="min-w-0">
                        <span className="block text-sm font-semibold text-pine underline decoration-pine/60 underline-offset-2">
                          {cleanElectionTitle(election.name)} — {formatDate(election.electionDate)}
                        </span>
                        {election.summary?.jurisdictionLabel ? (
                          <span className="mt-0.5 block text-xs text-muted">
                            {election.summary.jurisdictionLabel}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {election.summary ? (
                      <span className="shrink-0 pl-7 text-xs text-muted sm:pl-0">
                        <span className="rounded bg-pine-bright px-2 py-0.5 font-medium text-white">
                          Uploaded results: {formatNumber(election.summary.publishedPollingUnits)}
                        </span>
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </div>
    </main>
  );
}
