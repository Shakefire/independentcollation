"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { DefinitionList, DetailSection } from "@/components/ui/detail-section";
import { ErrorState } from "@/components/ui/error-state";
import { PageLoading } from "@/components/ui/loading";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { formatDateTime } from "@/lib/format";

type AuditEvent = {
  id: string;
  actorUserId: string | null;
  actorName: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  scope: unknown;
  outcome: string | null;
  detail: unknown;
  createdAt: string;
};

export function AuditDetailPage({ auditId }: { auditId: string }) {
  const router = useRouter();
  const [record, setRecord] = useState<AuditEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRecord(await adminApi<AuditEvent>(`audit/${auditId}`));
    } catch (err) {
      setError(adminErrorMessage(err));
      setRecord(null);
    } finally {
      setLoading(false);
    }
  }, [auditId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <PageLoading label="Loading audit event..." />;
  if (error || !record) {
    return (
      <ErrorState
        title="Audit event not found"
        message={error ?? "This audit record is not available."}
        onRetry={() => router.push("/dashboard/audit")}
      />
    );
  }

  return (
    <div>
      <PageHeader title={record.action} description="Read-only audit event" />
      <DetailSection title="Event">
        <DefinitionList
          items={[
            { label: "Administrator", value: record.actorName ?? "—" },
            { label: "Actor ID", value: record.actorUserId ?? "—" },
            { label: "Action", value: record.action },
            { label: "Module", value: record.resourceType ?? "—" },
            { label: "Record", value: record.resourceId ?? "—" },
            { label: "Outcome", value: record.outcome ?? "—" },
            { label: "Timestamp", value: formatDateTime(record.createdAt) },
          ]}
        />
      </DetailSection>
      <DetailSection title="Detail">
        <pre className="overflow-x-auto whitespace-pre-wrap rounded border border-line bg-[#fafafa] p-3 text-xs text-ink">
          {JSON.stringify({ scope: record.scope, detail: record.detail }, null, 2)}
        </pre>
      </DetailSection>
    </div>
  );
}
