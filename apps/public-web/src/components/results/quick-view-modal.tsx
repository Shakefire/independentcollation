"use client";

import { useEffect, useState } from "react";
import type { PublicAggregateResult, PublicEvidenceItem } from "@election/api-contracts";
import { EvidenceViewer } from "@/components/results/evidence-viewer";
import { LoadingBlock } from "@/components/ui/loading-block";
import { apiBaseUrl } from "@/lib/api";
import {
  describePublicFailure,
  fetchAggregate,
  fetchPublicEvidence,
  formatAdminAreaName,
  formatDateTime,
  formatNumber,
  formatStateLabel,
} from "@/lib/public-api";

export function QuickViewModal({
  electionId,
  contestId,
  pollingUnitId,
  pollingUnitName,
  pollingUnitCode,
  includePublicEvidence,
  onClose,
}: {
  electionId: string;
  contestId: string;
  pollingUnitId: string;
  pollingUnitName: string;
  pollingUnitCode?: string | null;
  includePublicEvidence: boolean;
  onClose: () => void;
}) {
  const apiBase = apiBaseUrl();
  const [data, setData] = useState<PublicAggregateResult | null>(null);
  const [evidence, setEvidence] = useState<PublicEvidenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const [agg, ev] = await Promise.all([
          fetchAggregate(electionId, contestId, {
            level: "polling_unit",
            pollingUnitId,
          }),
          fetchPublicEvidence(electionId, contestId, pollingUnitId).catch(() => ({
            items: [] as PublicEvidenceItem[],
          })),
        ]);
        if (!cancelled) {
          setData(agg);
          setEvidence(ev.items);
        }
      } catch (err) {
        if (!cancelled) setError(describePublicFailure(err).description);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [electionId, contestId, pollingUnitId, onClose]);

  const pu = data?.pollingUnitResult;
  const puLabel = pu
    ? `${pu.pollingUnitName} (Code ${pu.pollingUnitCode})`
    : `${pollingUnitName}${pollingUnitCode ? ` (Code ${pollingUnitCode})` : ""}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Result sheet for ${pollingUnitName}`}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/55 p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="my-4 w-full max-w-4xl rounded-md bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Close Bar (IReV Screen 5 style) */}
        <div className="flex items-center justify-between border-b border-line px-4 py-3 sm:px-6">
          <span className="text-xs font-medium text-muted">Result sheet</span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-8 items-center rounded bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700"
          >
            close
          </button>
        </div>

        <div className="space-y-6 p-4 sm:p-6">
          {/* PU Provenance Header */}
          <div className="rounded bg-surface p-4">
            <h2 className="text-base font-bold uppercase tracking-tight text-ink sm:text-lg">
              {pu?.pollingUnitName ?? pollingUnitName}
            </h2>
            <div className="mt-1.5 space-y-0.5 text-xs text-muted">
              {(pu?.pollingUnitCode ?? pollingUnitCode) ? (
                <p className="font-mono font-semibold text-ink">
                  PU Code: {pu?.pollingUnitCode ?? pollingUnitCode}
                </p>
              ) : null}
              {pu ? (
                <>
                  <p>Ward: {pu.wardName}</p>
                  <p>
                    {formatAdminAreaName(pu.lgaName, pu.stateName)} ·{" "}
                    {formatStateLabel(pu.stateName)}
                  </p>
                  <p>
                    Reference: <span className="font-mono">{pu.submissionReference}</span> ·
                    Published: {formatDateTime(pu.publishedAt)}
                  </p>
                </>
              ) : null}
            </div>
          </div>

          {loading ? <LoadingBlock label="Loading polling-unit result sheet..." /> : null}

          {!loading && error ? (
            <div className="rounded border border-line bg-surface p-4 text-sm text-muted">
              {error}
            </div>
          ) : null}

          {!loading && !error && data ? (
            <>
              {/* Original Form EC8A Sheet */}
              <EvidenceViewer
                items={evidence}
                includePublicEvidence={includePublicEvidence}
                pollingUnitLabel={puLabel}
              />

              {/* Reconciled Party Votes */}
              <section className="rounded border border-line bg-white p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-ink">
                    Published Party Results ({data.contest.position})
                  </h3>
                  <span className="text-xs text-muted">
                    Valid votes: {formatNumber(data.voterStatistics.totalValidVotes)} · Rejected:{" "}
                    {formatNumber(data.voterStatistics.rejectedBallots)} · Cast:{" "}
                    {formatNumber(data.voterStatistics.totalVotesCast)}
                  </span>
                </div>
                <div className="mt-3 overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-line text-xs uppercase text-muted">
                        <th className="py-2 pr-3 font-semibold">#</th>
                        <th className="py-2 pr-4 font-semibold">Party</th>
                        <th className="py-2 pr-4 text-right font-semibold">Votes</th>
                        <th className="py-2 text-right font-semibold">% Valid</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {data.partyResults.map((party, idx) => (
                        <tr key={party.partyId}>
                          <td className="py-2 pr-3 font-mono text-xs text-muted">{idx + 1}</td>
                          <td className="py-2 pr-4">
                            <div className="flex items-center gap-2">
                              {party.logoDownloadPath ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={`${apiBase}${party.logoDownloadPath}`}
                                  alt=""
                                  className="h-6 w-6 shrink-0 object-contain"
                                />
                              ) : null}
                              <span className="font-semibold text-ink">{party.partyAcronym}</span>
                              <span className="hidden text-xs text-muted sm:inline">
                                {party.partyName}
                              </span>
                            </div>
                          </td>
                          <td className="py-2 pr-4 text-right font-mono font-semibold text-ink">
                            {formatNumber(party.votes)}
                          </td>
                          <td className="py-2 text-right font-mono text-ink">
                            {party.percentage.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
