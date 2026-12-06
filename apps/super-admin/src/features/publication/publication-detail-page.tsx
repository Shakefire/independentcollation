"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { ResultPublicationDto } from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { DefinitionList, DetailSection } from "@/components/ui/detail-section";
import { ErrorState } from "@/components/ui/error-state";
import { PageLoading } from "@/components/ui/loading";
import { StatusBadge } from "@/components/ui/status-badge";
import { TextareaField } from "@/components/ui/textarea-field";
import { useSuccessToast } from "@/components/ui/success-toast";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { formatDateTime, formatNumber } from "@/lib/format";

type Detail = ResultPublicationDto & {
  events: Array<{
    id: string;
    action: string;
    actorUserId: string;
    actorName: string | null;
    reason: string | null;
    createdAt: string;
  }>;
};

export function PublicationDetailPage({ publicationId }: { publicationId: string }) {
  const router = useRouter();
  const { showSuccess } = useSuccessToast();
  const [record, setRecord] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRecord(await adminApi<Detail>(`publications/${publicationId}`));
    } catch (err) {
      setError(adminErrorMessage(err));
      setRecord(null);
    } finally {
      setLoading(false);
    }
  }, [publicationId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function updatePublication() {
    if (!record || pending) return;
    if (reason.trim().length < 8) {
      setError("Enter a reason of at least 8 characters.");
      return;
    }
    setPending(true);
    try {
      await adminApi(`publications/${record.id}/update`, {
        method: "POST",
        body: JSON.stringify({ reason: reason.trim() }),
      });
      showSuccess("Publication updated.");
      setReason("");
      await load();
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  async function withdraw() {
    if (!record || pending) return;
    if (reason.trim().length < 8) {
      setError("Enter a withdraw reason of at least 8 characters.");
      return;
    }
    setPending(true);
    try {
      await adminApi(`publications/${record.id}/withdraw`, {
        method: "POST",
        body: JSON.stringify({ reason: reason.trim() }),
      });
      showSuccess("Publication withdrawn. Public pages will no longer expose these results.");
      setReason("");
      await load();
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  if (loading) return <PageLoading label="Loading publication..." />;
  if (error && !record) {
    return (
      <ErrorState
        title="Publication not found"
        message={error}
        onRetry={() => router.push("/dashboard/publication")}
      />
    );
  }
  if (!record) return null;

  return (
    <div>
      <PageHeader
        title={record.electionName}
        description={`${record.contestName} · version ${record.version}`}
        actions={
          record.status === "PUBLISHED" ? (
            <>
              <Button type="button" variant="secondary" onClick={() => void updatePublication()} disabled={pending}>
                Update publication
              </Button>
              <Button type="button" variant="danger" onClick={() => void withdraw()} disabled={pending}>
                Withdraw
              </Button>
            </>
          ) : null
        }
      />

      {error ? (
        <p className="mb-4 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <DetailSection title="Publication">
        <DefinitionList
          items={[
            { label: "Status", value: <StatusBadge status={record.status} /> },
            { label: "Election", value: record.electionName },
            { label: "Contest", value: record.contestName },
            {
              label: "Submitted / expected",
              value: `${formatNumber(record.submittedPollingUnits)} / ${formatNumber(record.expectedPollingUnits ?? 0)}`,
            },
            {
              label: "Reporting progress public",
              value: record.includeReportingProgress ? "Yes" : "No",
            },
            {
              label: "Public evidence",
              value: record.includePublicEvidence ? "EC8A images allowed" : "Disabled",
            },
            { label: "Published", value: formatDateTime(record.publishedAt) },
            { label: "Updated", value: formatDateTime(record.updatedAt) },
            { label: "Withdrawn", value: formatDateTime(record.withdrawnAt) },
            { label: "Withdraw reason", value: record.withdrawReason ?? "—" },
          ]}
        />
      </DetailSection>

      {record.status === "PUBLISHED" ? (
        <DetailSection title="Reason for update or withdrawal">
          <TextareaField
            label="Reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </DetailSection>
      ) : null}

      <DetailSection title="History">
        <DataTable
          rows={record.events}
          columns={[
            { key: "action", header: "Action", render: (row) => row.action },
            { key: "actor", header: "Administrator", render: (row) => row.actorName ?? "—" },
            { key: "reason", header: "Reason", render: (row) => row.reason ?? "—" },
            { key: "at", header: "When", render: (row) => formatDateTime(row.createdAt) },
          ]}
        />
      </DetailSection>
    </div>
  );
}
