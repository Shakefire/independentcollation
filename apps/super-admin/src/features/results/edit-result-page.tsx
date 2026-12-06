"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  CorrectResultRequest,
  ResultSubmissionDto,
  ResultVoterStatistics,
} from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { PageLoading } from "@/components/ui/loading";
import { TextareaField } from "@/components/ui/textarea-field";
import { useSuccessToast } from "@/components/ui/success-toast";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";

export function EditResultPage({ resultId }: { resultId: string }) {
  const router = useRouter();
  const { showSuccess } = useSuccessToast();
  const [row, setRow] = useState<ResultSubmissionDto | null>(null);
  const [voterStatistics, setVoterStatistics] = useState<ResultVoterStatistics | null>(null);
  const [partyVotes, setPartyVotes] = useState<Array<{ partyId: string; label: string; votes: number }>>(
    [],
  );
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const submission = await adminApi<ResultSubmissionDto>(`results/${resultId}`);
      setRow(submission);
      setVoterStatistics(submission.voterStatistics);
      setPartyVotes(
        submission.partyVotes.map((vote) => ({
          partyId: vote.partyId,
          label: `${vote.partyAcronym} — ${vote.partyName}`,
          votes: vote.votes,
        })),
      );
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

  async function onSave() {
    if (!row || !voterStatistics || pending) return;
    if (reason.trim().length < 8) {
      setError("Enter a correction reason (at least 8 characters).");
      return;
    }
    setPending(true);
    setError("");
    try {
      const body: CorrectResultRequest = {
        reason: reason.trim(),
        voterStatistics,
        partyVotes: partyVotes.map((vote) => ({ partyId: vote.partyId, votes: vote.votes })),
      };
      await adminApi(`results/${row.id}/correct`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      showSuccess("Result corrected with audit trail.");
      router.push(`/dashboard/results/${row.id}`);
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  if (loading) return <PageLoading label="Loading result..." />;
  if (!row || !voterStatistics) {
    return (
      <ErrorState
        title="Result not found"
        message={error || "This submission is not available."}
        onRetry={() => router.push("/dashboard/results")}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title="Correct result"
        description={`${row.submissionReference} · original values remain in history`}
      />
      <div className="mx-auto max-w-3xl space-y-6">
        <section className="grid gap-4 border border-line p-4 sm:grid-cols-2">
          {(
            [
              ["registeredVoters", "Registered voters"],
              ["accreditedVoters", "Accredited voters"],
              ["ballotPapersIssued", "Ballot papers issued"],
              ["unusedBallotPapers", "Unused ballot papers"],
              ["spoiltBallotPapers", "Spoilt ballot papers"],
              ["rejectedBallots", "Rejected ballots"],
            ] as const
          ).map(([key, label]) => (
            <Input
              key={key}
              label={label}
              type="number"
              min={0}
              value={String(voterStatistics[key])}
              onChange={(event) =>
                setVoterStatistics((current) =>
                  current
                    ? { ...current, [key]: Number(event.target.value.replace(/\D/g, "")) || 0 }
                    : current,
                )
              }
            />
          ))}
        </section>

        <section className="space-y-3 border border-line p-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Party votes</h2>
          {partyVotes.map((vote) => (
            <Input
              key={vote.partyId}
              label={vote.label}
              type="number"
              min={0}
              value={String(vote.votes)}
              onChange={(event) =>
                setPartyVotes((current) =>
                  current.map((item) =>
                    item.partyId === vote.partyId
                      ? { ...item, votes: Number(event.target.value.replace(/\D/g, "")) || 0 }
                      : item,
                  ),
                )
              }
            />
          ))}
        </section>

        <TextareaField
          label="Correction reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          error={error || undefined}
        />

        <div className="flex gap-2">
          <Button type="button" onClick={() => void onSave()} disabled={pending}>
            {pending ? "Saving..." : "Save correction"}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => router.push(`/dashboard/results/${row.id}`)}
          >
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
