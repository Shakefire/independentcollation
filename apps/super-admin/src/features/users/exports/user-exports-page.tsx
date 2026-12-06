"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { UserExportRecord, UserExportScope, UserExportStats } from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageLoading } from "@/components/ui/loading";
import { SelectField } from "@/components/ui/select-field";
import { scopeLabel, scopeOptions } from "./export-labels";

export function UserExportsPage() {
  const router = useRouter();
  const [stats, setStats] = useState<UserExportStats | null>(null);
  const [recent, setRecent] = useState<UserExportRecord[]>([]);
  const [scope, setScope] = useState<UserExportScope>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [statsRes, historyRes] = await Promise.all([
          fetch("/api/user-exports/stats"),
          fetch("/api/user-exports?page=1&pageSize=5"),
        ]);
        const statsBody = await statsRes.json();
        const historyBody = await historyRes.json();
        if (!statsRes.ok) throw new Error(statsBody?.error?.message ?? "Unable to load statistics.");
        if (!historyRes.ok) throw new Error(historyBody?.error?.message ?? "Unable to load exports.");
        if (cancelled) return;
        setStats(statsBody.data);
        setRecent(historyBody.data.items ?? []);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to load user exports.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <PageLoading label="Retrieving user export information..." />;
  if (error) {
    return (
      <ErrorState
        title="Unable to load User Exports"
        message={error}
        onRetry={() => window.location.reload()}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title="User Exports"
        description="Export user records and account access details."
      />

      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <Stat label="Total users" value={stats?.totalUsers ?? 0} />
        <Stat label="Active users" value={stats?.activeUsers ?? 0} />
        <Stat label="Inactive users" value={stats?.inactiveUsers ?? 0} />
      </div>

      <section className="mb-10 border border-line p-5">
        <h2 className="text-base font-semibold text-ink">Create new export</h2>
        <p className="mt-1 text-sm text-muted">Choose which users you want to export.</p>
        <div className="mt-4 max-w-md">
          <SelectField
            label="Export scope"
            value={scope}
            onChange={(event) => setScope(event.target.value as UserExportScope)}
            options={scopeOptions.map((item) => ({ value: item.value, label: item.label }))}
          />
        </div>
        <div className="mt-5 flex justify-end">
          <Button type="button" onClick={() => router.push(`/dashboard/users/exports/new?scope=${scope}`)}>
            Continue
          </Button>
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-ink">Recent exports</h2>
          <Link href="/dashboard/users/exports/history" className="text-sm font-medium text-pine">
            View all exports
          </Link>
        </div>
        {recent.length === 0 ? (
          <EmptyState
            title="No exports have been created"
            message="Generated user registers will appear here."
          />
        ) : (
          <DataTable
            columns={[
              { key: "file", header: "File name", render: (row) => row.fileName },
              { key: "scope", header: "Scope", render: (row) => scopeLabel(row.scope) },
              { key: "users", header: "Users", render: (row) => String(row.userCount) },
              {
                key: "date",
                header: "Date",
                render: (row) => new Date(row.createdAt).toLocaleDateString(),
              },
              { key: "status", header: "Status", render: (row) => row.status },
              {
                key: "actions",
                header: "Actions",
                render: (row) => (
                  <Link href={`/dashboard/users/exports/${row.id}`} className="text-sm font-medium text-pine">
                    View details
                  </Link>
                ),
              },
            ]}
            rows={recent}
          />
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="border border-line px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-ink">{value.toLocaleString()}</p>
    </div>
  );
}
