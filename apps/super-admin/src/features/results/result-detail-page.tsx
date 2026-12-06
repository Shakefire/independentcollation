"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { ResultSubmissionDto } from "@election/api-contracts";
import { SubmissionEvidence } from "@/components/evidence/submission-evidence";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { DefinitionList, DetailSection } from "@/components/ui/detail-section";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageLoading } from "@/components/ui/loading";
import { StatusBadge } from "@/components/ui/status-badge";
import { TextareaField } from "@/components/ui/textarea-field";
import { useSuccessToast } from "@/components/ui/success-toast";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { formatDateTime, formatNumber } from "@/lib/format";

type HistoryResponse = {
  submissionId: string;
  items: Array<{
    id: string;
    operation: string;
    actorUserId: string;
    reason: string | null;
    previousSnapshotJson: string | null;
    nextSnapshotJson: string | null;
    createdAt: string;
  }>;
};

export function ResultDetailPage({ resultId }: { resultId: string }) {
  const router = useRouter();
  const { showSuccess } = useSuccessToast();
  const [row, setRow] = useState<ResultSubmissionDto | null>(null);
  const [history, setHistory] = useState<HistoryResponse["items"]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState("");
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [submission, historyData] = await Promise.all([
        adminApi<ResultSubmissionDto>(`results/${resultId}`),
        adminApi<HistoryResponse>(`results/${resultId}/history`),
      ]);
      setRow(submission);
      setHistory(historyData.items);
    } catch (err) {
      setError(adminErrorMessage(err));
      setRow(null);
    } finally {
      setLoading(false);
    }
  }, [resultId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function confirmDelete() {
    if (!row || pending) return;
    if (deleteReason.trim().length < 8) {
      setError("Enter a deletion reason (at least 8 characters).");
      return;
    }
    setPending(true);
    try {
      await adminApi(`results/${row.id}/delete`, {
        method: "POST",
        body: JSON.stringify({ reason: deleteReason.trim() }),
      });
      showSuccess("Result marked deleted with audit trail.");
      setDeleteOpen(false);
      await load();
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  if (loading) return <PageLoading label="Loading result..." />;
  if (error && !row) {
    return (
      <ErrorState
        title="Result not found"
        message={error}
        onRetry={() => router.push("/dashboard/results")}
      />
    );
  }
  if (!row) return null;

  return (
    <div>
      <PageHeader
        title={row.submissionReference}
        description={`${row.electionName} · ${row.contestName}`}
        actions={
          <>
            {row.status !== "DELETED" ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => router.push(`/dashboard/results/${row.id}/edit`)}
              >
                Correct result
              </Button>
            ) : null}
            {row.status !== "DELETED" ? (
              <Button type="button" variant="danger" onClick={() => setDeleteOpen(true)}>
                Delete
              </Button>
            ) : null}
          </>
        }
      />

      {error ? (
        <p className="mb-4 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <DetailSection title="Submission information">
        <DefinitionList
          items={[
            { label: "Status", value: <StatusBadge status={row.status} /> },
            { label: "Election", value: row.electionName },
            { label: "Contest", value: row.contestName },
            {
              label: "Location",
              value: `${row.pollingUnitName} · ${row.wardName} · ${row.lgaName} · ${row.stateName}`,
            },
            { label: "Officer", value: row.submittedByName },
            { label: "Submitted", value: formatDateTime(row.submittedAt) },
            {
              label: "Evidence",
              value: `${row.evidenceStatus}${row.evidenceVerified ? " · verified" : ""}`,
            },
          ]}
        />
      </DetailSection>

      <DetailSection title="Voter statistics">
        <DefinitionList
          items={[
            {
              label: "Registered voters",
              value: formatNumber(row.voterStatistics.registeredVoters),
            },
            {
              label: "Accredited voters",
              value: formatNumber(row.voterStatistics.accreditedVoters),
            },
            {
              label: "Ballot papers issued",
              value: formatNumber(row.voterStatistics.ballotPapersIssued),
            },
            {
              label: "Unused ballot papers",
              value: formatNumber(row.voterStatistics.unusedBallotPapers),
            },
            {
              label: "Spoilt ballot papers",
              value: formatNumber(row.voterStatistics.spoiltBallotPapers),
            },
            {
              label: "Rejected ballots",
              value: formatNumber(row.voterStatistics.rejectedBallots),
            },
            { label: "Total valid votes", value: formatNumber(row.totalValidVotes) },
            { label: "Total votes cast", value: formatNumber(row.totalVotesCast) },
          ]}
        />
      </DetailSection>

      <DetailSection title="Party results">
        <DataTable
          rows={row.partyVotes}
          columns={[
            {
              key: "party",
              header: "Political party",
              render: (vote) => `${vote.partyAcronym} — ${vote.partyName}`,
            },
            { key: "votes", header: "Votes", render: (vote) => formatNumber(vote.votes) },
          ]}
        />
      </DetailSection>

      <SubmissionEvidence submissionId={row.id} />

      <DetailSection title="Correction history">
        {history.length === 0 ? (
          <EmptyState title="No corrections yet" message="Administrative corrections will appear here." />
        ) : (
          <DataTable
            rows={history}
            columns={[
              { key: "operation", header: "Operation", render: (item) => item.operation },
              { key: "reason", header: "Reason", render: (item) => item.reason ?? "—" },
              {
                key: "at",
                header: "When",
                render: (item) => formatDateTime(item.createdAt),
              },
            ]}
          />
        )}
      </DetailSection>

      {deleteOpen ? (
        <div className="mt-4 max-w-xl space-y-3 border border-line p-4">
          <h2 className="text-lg font-semibold text-ink">Delete result submission</h2>
          <p className="text-sm text-muted">
            Super Admin deletion requires a reason and is audited. Historical records are preserved.
          </p>
          <TextareaField
            label="Deletion reason"
            value={deleteReason}
            onChange={(event) => setDeleteReason(event.target.value)}
          />
          <div className="flex gap-2">
            <Button type="button" variant="danger" onClick={() => void confirmDelete()} disabled={pending}>
              {pending ? "Deleting..." : "Delete"}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
