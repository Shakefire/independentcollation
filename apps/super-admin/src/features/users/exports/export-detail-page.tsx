"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { UserExportRecord } from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { PageLoading } from "@/components/ui/loading";
import { scopeLabel } from "./export-labels";

export function ExportDetailPage({ exportId }: { exportId: string }) {
  const searchParams = useSearchParams();
  const created = searchParams.get("created") === "1";
  const [record, setRecord] = useState<UserExportRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(`/api/user-exports/${exportId}`);
        const body = await response.json();
        if (!response.ok) throw new Error(body?.error?.message ?? "Unable to load export.");
        if (!cancelled) setRecord(body.data);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load export.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [exportId]);

  if (loading) return <PageLoading label="Loading export details..." />;
  if (error || !record) {
    return (
      <ErrorState
        title="Unable to load export details"
        message={error ?? "Export not found."}
        onRetry={() => window.location.reload()}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={created ? "Export completed" : "Export details"}
        description={
          created
            ? "Your user export is ready."
            : "Review export metadata. Temporary passwords are never shown on this page."
        }
      />

      <section className="max-w-3xl space-y-4 border border-line p-5 text-sm">
        <Detail label="Export reference" value={record.reference} />
        <Detail label="File" value={record.fileName} />
        <Detail label="Created" value={new Date(record.createdAt).toLocaleString()} />
        <Detail label="Created by" value={record.createdByName ?? record.createdByUserId} />
        <Detail label="Export scope" value={scopeLabel(record.scope)} />
        <Detail label="Selected geography" value={record.geographyLabel || "National"} />
        <Detail label="Number of users" value={String(record.userCount)} />
        <Detail
          label="Included roles"
          value={
            Array.isArray(record.roles) ? record.roles.join(", ") : String(record.roles)
          }
        />
        <Detail label="Account status filter" value={record.accountStatusFilter} />
        <Detail label="File format" value={record.format.toUpperCase()} />
        <Detail
          label="Temporary credentials"
          value={record.includesTemporaryPasswords ? "Issued" : "Not issued"}
        />
        <Detail label="Download status" value={record.status} />
        {record.expiresAt ? (
          <Detail label="Expires" value={new Date(record.expiresAt).toLocaleString()} />
        ) : null}
        {record.failureReason ? (
          <Detail label="Failure reason" value={record.failureReason} />
        ) : null}

        <div className="flex flex-wrap gap-3 pt-4">
          {record.downloadAvailable ? (
            <a href={`/api/user-exports/${record.id}/download`}>
              <Button type="button">Download export</Button>
            </a>
          ) : (
            <p className="text-muted">
              {record.status === "expired"
                ? "This export has expired. Generate a new export."
                : "Download is not available for this export."}
            </p>
          )}
          <Link href="/dashboard/users/exports/history">
            <Button type="button" variant="secondary">
              Back to export history
            </Button>
          </Link>
          <Link href="/dashboard/users/exports">
            <Button type="button" variant="secondary">
              Return to User Exports
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-muted">{label}</p>
      <p className="font-medium text-ink">{value}</p>
    </div>
  );
}
