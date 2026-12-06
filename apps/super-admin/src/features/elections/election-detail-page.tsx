"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { ElectionDto } from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable } from "@/components/ui/data-table";
import { DefinitionList, DetailSection } from "@/components/ui/detail-section";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageLoading } from "@/components/ui/loading";
import { StatusBadge } from "@/components/ui/status-badge";
import { TextareaField } from "@/components/ui/textarea-field";
import { useSuccessToast } from "@/components/ui/success-toast";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { formatDate, formatDateTime } from "@/lib/format";

type ConfirmAction = "open" | "close" | "reopen" | "delete" | null;

export function ElectionDetailPage({ electionId }: { electionId: string }) {
  const router = useRouter();
  const { showSuccess } = useSuccessToast();
  const [election, setElection] = useState<ElectionDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmAction>(null);
  const [reopenReason, setReopenReason] = useState("");
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setElection(await adminApi<ElectionDto>(`elections/${electionId}`));
    } catch (err) {
      setError(adminErrorMessage(err));
      setElection(null);
    } finally {
      setLoading(false);
    }
  }, [electionId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runLifecycle(action: Exclude<ConfirmAction, null>) {
    if (!election || pending) return;
    setPending(true);
    setError(null);
    try {
      if (action === "delete") {
        await adminApi(`elections/${election.id}`, { method: "DELETE" });
        showSuccess("Draft election deleted.");
        router.push("/dashboard/elections");
        return;
      }
      if (action === "reopen") {
        if (reopenReason.trim().length < 8) {
          setError("Enter a reopen reason (at least 8 characters).");
          setPending(false);
          return;
        }
        const updated = await adminApi<ElectionDto>(`elections/${election.id}/reopen`, {
          method: "POST",
          body: JSON.stringify({ reason: reopenReason.trim() }),
        });
        setElection(updated);
        showSuccess("Election reopened.");
      } else {
        const updated = await adminApi<ElectionDto>(`elections/${election.id}/${action}`, {
          method: "POST",
        });
        setElection(updated);
        showSuccess(action === "open" ? "Election opened." : "Election closed.");
      }
      setConfirm(null);
      setReopenReason("");
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  if (loading) return <PageLoading label="Loading election..." />;
  if (error && !election) {
    return (
      <ErrorState
        title="Election not found"
        message={error}
        onRetry={() => router.push("/dashboard/elections")}
      />
    );
  }
  if (!election) return null;

  return (
    <div>
      <PageHeader
        title={election.name}
        description={`${election.electionType} · ${formatDate(election.electionDate)}`}
        actions={
          <>
            {election.status === "DRAFT" ? (
              <>
                <Button type="button" onClick={() => setConfirm("open")}>
                  Open election
                </Button>
                <Button type="button" variant="danger" onClick={() => setConfirm("delete")}>
                  Delete draft
                </Button>
              </>
            ) : null}
            {election.status === "OPEN" ? (
              <Button type="button" variant="secondary" onClick={() => setConfirm("close")}>
                Close election
              </Button>
            ) : null}
            {election.status === "CLOSED" ? (
              <Button type="button" variant="secondary" onClick={() => setConfirm("reopen")}>
                Reopen election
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

      <DetailSection title="Overview">
        <DefinitionList
          items={[
            { label: "Status", value: <StatusBadge status={election.status} /> },
            { label: "Type", value: election.electionType },
            { label: "Date", value: formatDate(election.electionDate) },
            { label: "Year", value: String(election.year) },
            { label: "Coverage level", value: election.coverageLevel },
            {
              label: "Coverage items",
              value:
                election.coverage.length === 0
                  ? "National / none listed"
                  : `${election.coverage.length} geo item(s)`,
            },
            { label: "Description", value: election.description ?? "—" },
            { label: "Created", value: formatDateTime(election.createdAt) },
            { label: "Updated", value: formatDateTime(election.updatedAt) },
          ]}
        />
      </DetailSection>

      <DetailSection title="Contests">
        {election.contests.length === 0 ? (
          <EmptyState title="No contests" message="Add contests while the election is in draft." />
        ) : (
          <DataTable
            rows={election.contests}
            columns={[
              { key: "name", header: "Contest", render: (row) => row.name },
              { key: "position", header: "Position", render: (row) => row.position },
              {
                key: "scope",
                header: "Scope",
                render: (row) => row.scopeLevel,
              },
              {
                key: "constituency",
                header: "Constituency",
                render: (row) => row.constituency ?? "—",
              },
              {
                key: "parties",
                header: "Parties",
                render: (row) => `${row.partyIds.length} assigned`,
              },
            ]}
          />
        )}
      </DetailSection>

      <ConfirmDialog
        open={confirm === "open"}
        title="Open election"
        message="Opening runs backend preflight checks. If configuration is incomplete, the API will reject the request."
        confirmLabel={pending ? "Opening..." : "Open"}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void runLifecycle("open")}
      />
      <ConfirmDialog
        open={confirm === "close"}
        title="Close election"
        message="Close this election to stop accepting new submissions?"
        confirmLabel={pending ? "Closing..." : "Close"}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void runLifecycle("close")}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        title="Delete draft election"
        message="Only draft elections can be deleted. This cannot be undone."
        confirmLabel={pending ? "Deleting..." : "Delete"}
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={() => void runLifecycle("delete")}
      />
      {confirm === "reopen" ? (
        <div className="mt-4 max-w-xl space-y-3 border border-line p-4">
          <h2 className="text-lg font-semibold text-ink">Reopen election</h2>
          <p className="text-sm text-muted">Provide a mandatory reason. The reopen is audited.</p>
          <TextareaField
            label="Reopen reason"
            value={reopenReason}
            onChange={(event) => setReopenReason(event.target.value)}
          />
          <div className="flex gap-2">
            <Button type="button" onClick={() => void runLifecycle("reopen")} disabled={pending}>
              {pending ? "Reopening..." : "Reopen"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setConfirm(null);
                setReopenReason("");
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
