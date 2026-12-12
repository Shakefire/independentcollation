"use client";

import { useCallback, useEffect, useState } from "react";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { formatCoverageLabel } from "@/lib/coverage";
import { ErrorState } from "@/components/ui/error-state";
import { PageLoading } from "@/components/ui/loading";

type ElectionList = {
  items: Array<{ id: string; name: string }>;
};

type ContestList = {
  contests?: Array<{ id: string; name: string }>;
  items?: Array<{ id: string; name: string }>;
};

type CollationSummary = {
  election: { id: string; name: string; status: string };
  contest: { id: string; name: string };
  partyResults: Array<{
    partyId: string;
    partyName: string;
    partyAcronym: string;
    votes: number;
    percentage: number;
  }>;
  voterStatistics: {
    registeredVoters: number;
    accreditedVoters: number;
    rejectedBallots: number;
    totalValidVotes: number;
    totalVotesCast: number;
  };
  coverage: {
    expectedPollingUnits: number;
    submittedPollingUnits: number;
    outstandingPollingUnits: number;
    coveragePercent: number;
  };
};

function formatNumber(value: number) {
  return new Intl.NumberFormat().format(value);
}

export function CollationPage() {
  const [elections, setElections] = useState<Array<{ id: string; name: string }>>([]);
  const [contests, setContests] = useState<Array<{ id: string; name: string }>>([]);
  const [electionId, setElectionId] = useState("");
  const [contestId, setContestId] = useState("");
  const [summary, setSummary] = useState<CollationSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadElections = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi<ElectionList>("elections?page=1&pageSize=100");
      setElections(data.items);
      const first = data.items[0];
      if (first) setElectionId(first.id);
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadElections();
  }, [loadElections]);

  useEffect(() => {
    if (!electionId) return;
    let cancelled = false;
    void (async () => {
      try {
        const detail = await adminApi<{
          id: string;
          contests: Array<{ id: string; name: string }>;
        }>(`elections/${electionId}`);
        if (cancelled) return;
        const list = detail.contests ?? [];
        setContests(list);
        setContestId(list[0]?.id ?? "");
      } catch (err) {
        if (!cancelled) setError(adminErrorMessage(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [electionId]);

  async function loadSummary() {
    if (!electionId || !contestId) return;
    setBusy(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        electionId,
        contestId,
        level: "national",
      });
      setSummary(await adminApi<CollationSummary>(`collation/summary?${params}`));
    } catch (err) {
      setSummary(null);
      setError(adminErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <PageLoading label="Loading elections..." />;
  if (error && !summary && elections.length === 0) {
    return <ErrorState title="Unable to load collation" message={error} onRetry={() => void loadElections()} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-ink">Collation & reports</h1>
        <p className="mt-1 text-sm text-muted">
          Authoritative aggregation from submitted and corrected results. Unpublished areas are not
          shown as zero votes.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-muted">Election</span>
          <select
            className="min-h-11 w-full rounded border border-line bg-white px-3"
            value={electionId}
            onChange={(event) => setElectionId(event.target.value)}
          >
            {elections.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-muted">Contest</span>
          <select
            className="min-h-11 w-full rounded border border-line bg-white px-3"
            value={contestId}
            onChange={(event) => setContestId(event.target.value)}
          >
            {contests.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end">
          <button
            type="button"
            className="min-h-11 rounded bg-pine px-4 text-sm font-semibold text-white disabled:opacity-50"
            disabled={!electionId || !contestId || busy}
            onClick={() => void loadSummary()}
          >
            {busy ? "Loading..." : "Load collation"}
          </button>
        </div>
      </div>

      {error ? <p className="text-sm text-red-700">{error}</p> : null}

      {summary ? (
        <div className="space-y-6">
          <section className="rounded border border-line p-4">
            <h2 className="font-semibold text-ink">Coverage</h2>
            <dl className="mt-3 grid gap-3 sm:grid-cols-4">
              <div>
                <dt className="text-sm text-muted">Expected PUs</dt>
                <dd className="font-semibold">{formatNumber(summary.coverage.expectedPollingUnits)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Submitted</dt>
                <dd className="font-semibold">{formatNumber(summary.coverage.submittedPollingUnits)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Outstanding</dt>
                <dd className="font-semibold">{formatNumber(summary.coverage.outstandingPollingUnits)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Coverage</dt>
                <dd className="font-semibold">
                  {formatCoverageLabel(
                    summary.coverage.coveragePercent,
                    summary.coverage.submittedPollingUnits,
                  )}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded border border-line p-4">
            <h2 className="font-semibold text-ink">Party results</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="py-2 pr-4 font-medium">Party</th>
                    <th className="py-2 pr-4 font-medium">Votes</th>
                    <th className="py-2 font-medium">Percentage</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.partyResults.map((party) => (
                    <tr key={party.partyId} className="border-b border-line">
                      <td className="py-3 pr-4">
                        <span className="font-semibold">{party.partyAcronym}</span>
                        <span className="block text-muted">{party.partyName}</span>
                      </td>
                      <td className="py-3 pr-4 font-semibold">{formatNumber(party.votes)}</td>
                      <td className="py-3">{party.percentage}%</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="py-3 pr-4 font-semibold">Total valid votes</td>
                    <td className="py-3 pr-4 font-semibold">
                      {formatNumber(summary.voterStatistics.totalValidVotes)}
                    </td>
                    <td className="py-3 font-semibold">
                      {summary.voterStatistics.totalValidVotes > 0 ? "100%" : "0%"}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
