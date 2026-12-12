"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  PublicAggregateResult,
  PublicEvidenceItem,
  PublicGeoChild,
  PublicPublishedContest,
  PublicPublishedElection,
} from "@election/api-contracts";
import { MapPinIcon, XIcon } from "@/components/icons/lucide-public";
import { DonutChart } from "@/components/results/donut-chart";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingBlock } from "@/components/ui/loading-block";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  decodePublicLocation,
  encodePublicLocation,
  describePublicFailure,
  fetchAggregate,
  fetchPublicEvidence,
  formatDateTime,
  formatNumber,
} from "@/lib/public-api";

function locationQueryFromLoc(loc: string) {
  const decoded = decodePublicLocation(loc);
  return {
    level: decoded.level,
    regionId: decoded.regionId,
    stateId: decoded.stateId,
    lgaId: decoded.lgaId,
    wardId: decoded.wardId,
    pollingUnitId: decoded.pollingUnitId,
  };
}

function childLoc(child: PublicGeoChild, parentLoc: string): string {
  const parent = decodePublicLocation(parentLoc);
  if (child.level === "region") return encodePublicLocation({ level: "region", regionId: child.id });
  if (child.level === "state") {
    return encodePublicLocation({
      level: "state",
      regionId: parent.regionId,
      stateId: child.id,
    });
  }
  if (child.level === "lga") {
    return encodePublicLocation({
      level: "lga",
      regionId: parent.regionId,
      stateId: parent.stateId,
      lgaId: child.id,
    });
  }
  if (child.level === "ward") {
    return encodePublicLocation({
      level: "ward",
      regionId: parent.regionId,
      stateId: parent.stateId,
      lgaId: parent.lgaId,
      wardId: child.id,
    });
  }
  return encodePublicLocation({
    level: "polling_unit",
    regionId: parent.regionId,
    stateId: parent.stateId,
    lgaId: parent.lgaId,
    wardId: parent.wardId,
    pollingUnitId: child.id,
  });
}

export function ResultsWorkspace({
  election,
  contests,
  contestId,
  loc,
}: {
  election: PublicPublishedElection;
  contests: PublicPublishedContest[];
  contestId: string;
  loc: string;
}) {
  const router = useRouter();
  const [data, setData] = useState<PublicAggregateResult | null>(null);
  const [evidence, setEvidence] = useState<PublicEvidenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const contest = contests.find((item) => item.id === contestId) ?? contests[0];

  const load = useCallback(async () => {
    if (!contest) return;
    setLoading(true);
    setError(null);
    try {
      const aggregate = await fetchAggregate(
        election.id,
        contest.id,
        locationQueryFromLoc(loc),
      );
      setData(aggregate);
      const puId = aggregate.location.level === "polling_unit" ? aggregate.location.id : null;
      if (puId) {
        const ev = await fetchPublicEvidence(election.id, contest.id, puId).catch(() => ({
          items: [] as PublicEvidenceItem[],
        }));
        setEvidence(ev.items);
      } else {
        setEvidence([]);
      }
    } catch (err) {
      const failure = describePublicFailure(err);
      setError(`${failure.title} ${failure.description}`);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [contest, election.id, loc]);

  useEffect(() => {
    void load();
  }, [load]);

  function navigate(next: { contestId?: string; loc?: string }) {
    const nextContest = next.contestId ?? contest?.id;
    const nextLoc = next.loc ?? loc;
    router.push(`/results/${election.id}?contest=${nextContest}&loc=${nextLoc}`);
    setMobileOpen(false);
  }

  if (!contest) {
    return (
      <EmptyState
        title="No published contests are available for this election."
        description="This election has no contests with an active publication."
        actionHref="/"
        actionLabel="Back home"
      />
    );
  }

  return (
    <div className="min-h-[calc(100vh-4.25rem)] bg-white">
      <div className="border-b border-line bg-white">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-4 sm:px-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="font-serif text-2xl tracking-tight text-ink sm:text-3xl">
              {election.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
              <span>Contest: {contest.name}</span>
              <StatusBadge label="Published" />
            </div>
          </div>
          <label className="block w-full max-w-xs">
            <span className="mb-1 block text-sm font-medium text-muted">Select contest</span>
            <select
              className="min-h-11 w-full rounded border border-line bg-white px-3 text-sm outline-none focus:border-pine"
              value={contest.id}
              onChange={(event) => navigate({ contestId: event.target.value, loc: "national" })}
            >
              {contests.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="border-b border-line px-4 py-3 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded border border-line bg-surface px-3 text-left"
          aria-expanded={mobileOpen}
        >
          <span className="flex items-center gap-2">
            <MapPinIcon className="text-pine" />
            <span>
              <span className="block text-sm text-muted">Current location</span>
              <span className="font-semibold text-ink">{data?.location.name ?? "Nigeria"}</span>
            </span>
          </span>
          <span className="text-sm font-medium text-pine">Change</span>
        </button>
      </div>

      <div className="mx-auto grid w-full max-w-7xl lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="hidden border-r border-line lg:block">
          <GeoNav
            election={election}
            contest={contest}
            loc={loc}
            children={data?.children ?? []}
            breadcrumbs={data?.location.breadcrumbs ?? []}
            onSelect={(nextLoc) => navigate({ loc: nextLoc })}
          />
        </aside>

        <main className="min-w-0 px-4 py-6 sm:px-6">
          {loading ? <LoadingBlock label="Loading published results..." /> : null}
          {!loading && error ? (
            <EmptyState
              title="Unable to load results"
              description={error}
              actionHref={`/results/${election.id}?contest=${contest.id}&loc=national`}
              actionLabel="Try again"
            />
          ) : null}
          {!loading && !error && data ? (
            <ResultsView
              data={data}
              evidence={evidence}
              onSelectChild={(child) => navigate({ loc: childLoc(child, loc) })}
              onBreadcrumb={(crumbLoc) => navigate({ loc: crumbLoc })}
            />
          ) : null}
        </main>
      </div>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 bg-black/40 lg:hidden">
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-xl bg-white">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="font-semibold text-ink">Choose location</p>
              <button type="button" aria-label="Close" onClick={() => setMobileOpen(false)}>
                <XIcon />
              </button>
            </div>
            <GeoNav
              election={election}
              contest={contest}
              loc={loc}
              children={data?.children ?? []}
              breadcrumbs={data?.location.breadcrumbs ?? []}
              onSelect={(nextLoc) => navigate({ loc: nextLoc })}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function GeoNav({
  election,
  contest,
  loc,
  children,
  breadcrumbs,
  onSelect,
}: {
  election: PublicPublishedElection;
  contest: PublicPublishedContest;
  loc: string;
  children: PublicGeoChild[];
  breadcrumbs: PublicAggregateResult["location"]["breadcrumbs"];
  onSelect: (loc: string) => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-line px-4 py-4">
        <p className="text-sm font-medium text-muted">Geographical navigation</p>
        <p className="mt-1 text-sm text-ink">
          {election.electionType} · {contest.name}
        </p>
      </div>
      <nav className="border-b border-line px-4 py-3" aria-label="Breadcrumb">
        <ol className="flex flex-wrap gap-2 text-sm">
          {breadcrumbs.map((crumb, index) => {
            const crumbLoc = encodePublicLocation({
              level: crumb.level,
              regionId: crumb.level === "region" ? crumb.id : undefined,
              stateId: crumb.level === "state" ? crumb.id : undefined,
              lgaId: crumb.level === "lga" ? crumb.id : undefined,
              wardId: crumb.level === "ward" ? crumb.id : undefined,
              pollingUnitId: crumb.level === "polling_unit" ? crumb.id : undefined,
            });
            const isLast = index === breadcrumbs.length - 1;
            return (
              <li key={`${crumb.level}-${crumb.id ?? "root"}`} className="flex items-center gap-2">
                {index > 0 ? <span className="text-muted">/</span> : null}
                {isLast ? (
                  <span className="font-semibold text-ink">{crumb.name}</span>
                ) : (
                  <button
                    type="button"
                    className="font-semibold text-pine hover:underline"
                    onClick={() => onSelect(crumbLoc)}
                  >
                    {crumb.name}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
      <div className="flex-1 overflow-y-auto px-2 py-3">
        {children.length === 0 ? (
          <p className="px-2 text-sm text-muted">No further published locations under this area.</p>
        ) : (
          <ul className="space-y-1">
            {children.map((child) => (
              <li key={child.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center justify-between rounded px-2 text-left text-sm hover:bg-surface"
                  onClick={() => onSelect(childLoc(child, loc))}
                >
                  <span className="font-medium text-ink">
                    {child.name}
                    {child.code ? ` (${child.code})` : ""}
                  </span>
                  {child.publishedPollingUnits != null ? (
                    <span className="text-muted">{child.publishedPollingUnits}</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ResultsView({
  data,
  evidence,
  onSelectChild,
  onBreadcrumb,
}: {
  data: PublicAggregateResult;
  evidence: PublicEvidenceItem[];
  onSelectChild: (child: PublicGeoChild) => void;
  onBreadcrumb: (loc: string) => void;
}) {
  const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ?? "";

  return (
    <div className="space-y-6">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-serif text-3xl tracking-tight text-ink">
            {data.location.level === "polling_unit"
              ? "Polling unit result"
              : `${data.location.name} results`}
          </h2>
          <StatusBadge label="Published" />
        </div>
        <p className="text-sm text-muted">
          {data.election.name} · Contest: {data.contest.name}
        </p>
        {data.pollingUnitResult ? (
          <p className="text-sm text-muted">
            {[
              data.pollingUnitResult.wardName,
              `${data.pollingUnitResult.lgaName} LGA`,
              `${data.pollingUnitResult.stateName} State`,
              `Code ${data.pollingUnitResult.pollingUnitCode}`,
            ].join(" · ")}
          </p>
        ) : null}
        <nav className="flex flex-wrap gap-2 text-sm" aria-label="Result breadcrumb">
          {data.location.breadcrumbs.map((crumb, index) => {
            const crumbLoc = encodePublicLocation({
              level: crumb.level,
              regionId: crumb.level === "region" ? crumb.id : undefined,
              stateId: crumb.level === "state" ? crumb.id : undefined,
              lgaId: crumb.level === "lga" ? crumb.id : undefined,
              wardId: crumb.level === "ward" ? crumb.id : undefined,
              pollingUnitId: crumb.level === "polling_unit" ? crumb.id : undefined,
            });
            return (
              <span key={`${crumb.level}-${crumb.id ?? "root"}`} className="flex items-center gap-2">
                {index > 0 ? <span className="text-muted">/</span> : null}
                <button
                  type="button"
                  className="text-pine hover:underline"
                  onClick={() => onBreadcrumb(crumbLoc)}
                >
                  {crumb.name}
                </button>
              </span>
            );
          })}
        </nav>
      </header>

      {data.coverage ? (
        <section className="rounded border border-line p-4">
          <h3 className="font-semibold text-ink">Publication coverage</h3>
          <p className="mt-1 text-sm text-muted">{data.coverage.note}</p>
          <div className="mt-4">
            <DonutChart
              submitted={data.coverage.publishedPollingUnits}
              notSubmitted={data.coverage.unpublishedPollingUnits}
              total={data.coverage.expectedPollingUnits}
              percent={data.coverage.coveragePercent}
              mode="publication"
            />
          </div>
        </section>
      ) : null}

      <section className="rounded border border-line p-4">
        <h3 className="font-semibold text-ink">Party results</h3>
        {data.partyResults.length === 0 ? (
          <p className="mt-3 text-sm text-muted">
            No published party totals for this location yet. Unpublished areas are not shown as zero
            votes.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-2 pr-4 font-medium">Party</th>
                  <th className="py-2 pr-4 font-medium">Votes</th>
                  <th className="py-2 font-medium">Percentage</th>
                </tr>
              </thead>
              <tbody>
                {data.partyResults.map((party) => (
                  <tr key={party.partyId} className="border-b border-line">
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2">
                        {party.logoDownloadPath ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`${apiBase}${party.logoDownloadPath}`}
                            alt=""
                            className="h-8 w-8 object-contain"
                          />
                        ) : (
                          <span className="inline-flex h-8 w-8 items-center justify-center rounded bg-surface text-xs font-semibold text-pine">
                            {party.partyAcronym.slice(0, 3)}
                          </span>
                        )}
                        <span>
                          <span className="font-semibold text-ink">{party.partyAcronym}</span>
                          <span className="block text-muted">{party.partyName}</span>
                        </span>
                      </div>
                    </td>
                    <td className="py-3 pr-4 font-semibold text-ink">{formatNumber(party.votes)}</td>
                    <td className="py-3 text-ink">{party.percentage}%</td>
                  </tr>
                ))}
                <tr>
                  <td className="py-3 pr-4 font-semibold text-ink">Total valid votes</td>
                  <td className="py-3 pr-4 font-semibold text-ink">
                    {formatNumber(data.voterStatistics.totalValidVotes)}
                  </td>
                  <td className="py-3 font-semibold text-ink">
                    {data.voterStatistics.totalValidVotes > 0 ? "100%" : "0%"}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        {data.leadingParty ? (
          <p className="mt-4 text-sm text-muted">
            Leading party in this published dataset:{" "}
            <strong className="text-ink">
              {data.leadingParty.partyAcronym} ({formatNumber(data.leadingParty.votes)} votes)
            </strong>
            . This indicates the highest vote total in the published figures and is not a declared
            winner.
          </p>
        ) : null}
      </section>

      <section className="rounded border border-line p-4">
        <h3 className="font-semibold text-ink">Voter statistics</h3>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {(
            [
              ["Registered voters", data.voterStatistics.registeredVoters],
              ["Accredited voters", data.voterStatistics.accreditedVoters],
              ["Ballot papers issued", data.voterStatistics.ballotPapersIssued],
              ["Unused ballot papers", data.voterStatistics.unusedBallotPapers],
              ["Spoilt ballot papers", data.voterStatistics.spoiltBallotPapers],
              ["Rejected ballots", data.voterStatistics.rejectedBallots],
              ["Total valid votes", data.voterStatistics.totalValidVotes],
              ["Total votes cast", data.voterStatistics.totalVotesCast],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="font-semibold text-ink">{formatNumber(value)}</dd>
            </div>
          ))}
        </dl>
      </section>

      {data.children.length > 0 ? (
        <section className="rounded border border-line p-4">
          <h3 className="font-semibold text-ink">Locations</h3>
          <ul className="mt-3 divide-y divide-line">
            {data.children.map((child) => (
              <li key={child.id}>
                <button
                  type="button"
                  className="flex min-h-12 w-full items-center justify-between py-2 text-left text-sm"
                  onClick={() => onSelectChild(child)}
                >
                  <span className="font-medium text-ink">{child.name}</span>
                  <span className="text-muted">
                    {child.publishedPollingUnits}
                    {child.expectedPollingUnits != null
                      ? ` / ${child.expectedPollingUnits}`
                      : ""}{" "}
                    published
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data.location.level === "polling_unit" ? (
        <section className="rounded border border-line p-4">
          <h3 className="font-semibold text-ink">Public evidence</h3>
          <p className="mt-1 text-sm text-muted">
            Only evidence explicitly approved for public release is shown. Declaration videos are not
            exposed automatically.
          </p>
          {evidence.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No public evidence is available for this result.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {evidence.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-ink">{item.originalFilename}</p>
                    <p className="text-sm text-muted">
                      EC8A image · verified {formatDateTime(item.verifiedAt)}
                    </p>
                  </div>
                  <a
                    href={`${apiBase}${item.downloadPath}`}
                    className="text-sm font-semibold text-pine hover:underline"
                    target="_blank"
                    rel="noreferrer"
                  >
                    View
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <p className="text-xs text-muted">Published data updated {formatDateTime(data.updatedAt)}.</p>
    </div>
  );
}
