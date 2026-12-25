"use client";

import { useCallback, useEffect, useState } from "react";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { formatCoverageLabel } from "@/lib/coverage";
import { useGeoCascade } from "@/lib/use-geo-cascade";
import { ErrorState } from "@/components/ui/error-state";
import { PageLoading } from "@/components/ui/loading";

type ElectionList = {
  items: Array<{ id: string; name: string; electionType?: string }>;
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

type BreakdownResponse = {
  parentLevel: string;
  total: number;
  items: Array<{
    id: string;
    name: string;
    code: string;
    expectedPollingUnits: number;
    submittedPollingUnits: number;
    outstandingPollingUnits: number;
    coveragePercent: number;
  }>;
};

function formatNumber(value: number) {
  return new Intl.NumberFormat().format(value);
}

export function CollationPage() {
  const [elections, setElections] = useState<Array<{ id: string; name: string }>>([]);
  const [contests, setContests] = useState<Array<{ id: string; name: string }>>([]);
  const [electionId, setElectionId] = useState("");
  const [contestId, setContestId] = useState("");
  const [stateId, setStateId] = useState("");
  const [lgaId, setLgaId] = useState("");
  const [wardId, setWardId] = useState("");
  const [summary, setSummary] = useState<CollationSummary | null>(null);
  const [breakdown, setBreakdown] = useState<BreakdownResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const geo = useGeoCascade({ stateId, lgaId, wardId });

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
      const level = wardId ? "ward" : lgaId ? "lga" : stateId ? "state" : "national";
      const params = new URLSearchParams({
        electionId,
        contestId,
        level,
      });
      if (stateId) params.set("stateId", stateId);
      if (lgaId) params.set("lgaId", lgaId);
      if (wardId) params.set("wardId", wardId);

      const summaryPromise = adminApi<CollationSummary>(`collation/summary?${params}`);
      let breakdownPromise: Promise<BreakdownResponse | null> = Promise.resolve(null);
      if (wardId) {
        const b = new URLSearchParams({
          electionId,
          contestId,
          parentLevel: "ward",
          wardId,
          page: "1",
          pageSize: "100",
        });
        breakdownPromise = adminApi<BreakdownResponse>(`collation/breakdown?${b}`);
      } else if (lgaId) {
        const b = new URLSearchParams({
          electionId,
          contestId,
          parentLevel: "lga",
          lgaId,
          page: "1",
          pageSize: "100",
        });
        breakdownPromise = adminApi<BreakdownResponse>(`collation/breakdown?${b}`);
      } else if (stateId) {
        const b = new URLSearchParams({
          electionId,
          contestId,
          parentLevel: "state",
          stateId,
          page: "1",
          pageSize: "100",
        });
        breakdownPromise = adminApi<BreakdownResponse>(`collation/breakdown?${b}`);
      }

      const [nextSummary, nextBreakdown] = await Promise.all([summaryPromise, breakdownPromise]);
      setSummary(nextSummary);
      setBreakdown(nextBreakdown);
    } catch (err) {
      setSummary(null);
      setBreakdown(null);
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
          Authoritative aggregation from submitted and corrected results. Filter by election,
          contest, state, LGA, or ward.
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
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-muted">State (optional)</span>
          <select
            className="min-h-11 w-full rounded border border-line bg-white px-3"
            value={stateId}
            onChange={(event) => {
              setStateId(event.target.value);
              setLgaId("");
              setWardId("");
            }}
          >
            <option value="">All covered geography</option>
            {geo.states.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-muted">LGA (optional)</span>
          <select
            className="min-h-11 w-full rounded border border-line bg-white px-3"
            value={lgaId}
            disabled={!stateId}
            onChange={(event) => {
              setLgaId(event.target.value);
              setWardId("");
            }}
          >
            <option value="">All LGAs in state</option>
            {geo.lgas.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-muted">Ward (optional)</span>
          <select
            className="min-h-11 w-full rounded border border-line bg-white px-3"
            value={wardId}
            disabled={!lgaId}
            onChange={(event) => setWardId(event.target.value)}
          >
            <option value="">All wards in LGA</option>
            {geo.wards.map((item) => (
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
            <h2 className="font-semibold text-ink">Coverage & Voter Statistics</h2>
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
              <div>
                <dt className="text-sm text-muted">Registered Voters</dt>
                <dd className="font-semibold">{formatNumber(summary.voterStatistics.registeredVoters)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Accredited Voters</dt>
                <dd className="font-semibold">{formatNumber(summary.voterStatistics.accreditedVoters)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Rejected Ballots</dt>
                <dd className="font-semibold">{formatNumber(summary.voterStatistics.rejectedBallots)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Total Votes Cast</dt>
                <dd className="font-semibold">{formatNumber(summary.voterStatistics.totalVotesCast)}</dd>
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

          {breakdown && breakdown.items.length > 0 ? (
            <section className="rounded border border-line p-4">
              <h2 className="font-semibold text-ink">
                Geographic breakdown ({formatNumber(breakdown.total)} areas)
              </h2>
              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-line text-muted">
                      <th className="py-2 pr-4 font-medium">Area</th>
                      <th className="py-2 pr-4 font-medium">Expected PUs</th>
                      <th className="py-2 pr-4 font-medium">Submitted</th>
                      <th className="py-2 pr-4 font-medium">Outstanding</th>
                      <th className="py-2 font-medium">Coverage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {breakdown.items.map((row) => (
                      <tr key={row.id} className="border-b border-line">
                        <td className="py-2 pr-4 font-medium text-ink">
                          {row.name} ({row.code})
                        </td>
                        <td className="py-2 pr-4">{formatNumber(row.expectedPollingUnits)}</td>
                        <td className="py-2 pr-4">{formatNumber(row.submittedPollingUnits)}</td>
                        <td className="py-2 pr-4">{formatNumber(row.outstandingPollingUnits)}</td>
                        <td className="py-2">
                          {formatCoverageLabel(row.coveragePercent, row.submittedPollingUnits)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
