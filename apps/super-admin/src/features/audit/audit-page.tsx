"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { FilterBar } from "@/components/ui/filter-bar";
import { Input } from "@/components/ui/input";
import { PageLoading } from "@/components/ui/loading";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { formatDateTime } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";

type AuditList = {
  total: number;
  page: number;
  pageSize: number;
  items: Array<{
    id: string;
    actorUserId: string | null;
    actorName: string | null;
    action: string;
    resourceType: string | null;
    resourceId: string | null;
    outcome: string | null;
    createdAt: string;
  }>;
};

const pageSize = 25;

export function AuditPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 350);
  const [resourceType, setResourceType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AuditList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
    if (debouncedQuery.trim()) params.set("action", debouncedQuery.trim());
    if (resourceType.trim()) params.set("resourceType", resourceType.trim());
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    try {
      setData(await adminApi<AuditList>(`audit?${params.toString()}`));
    } catch (err) {
      setError(adminErrorMessage(err));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, from, page, resourceType, to]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      <PageHeader
        title="Audit history"
        description="Read-only log of administrative actions across the platform."
      />

      <FilterBar>
        <SearchInput
          label="Action"
          value={query}
          onChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
          placeholder="Filter by action name"
        />
        <Input
          label="Module / resource type"
          value={resourceType}
          onChange={(event) => {
            setResourceType(event.target.value);
            setPage(1);
          }}
          placeholder="e.g. user, election, result"
        />
        <Input
          label="From"
          type="date"
          value={from}
          onChange={(event) => {
            setFrom(event.target.value);
            setPage(1);
          }}
        />
        <Input
          label="To"
          type="date"
          value={to}
          onChange={(event) => {
            setTo(event.target.value);
            setPage(1);
          }}
        />
      </FilterBar>

      {loading ? <PageLoading label="Loading audit events..." /> : null}
      {!loading && error ? (
        <ErrorState title="Unable to load audit history" message={error} onRetry={() => void load()} />
      ) : null}
      {!loading && !error && data && data.items.length === 0 ? (
        <EmptyState title="No audit events" message="Try clearing filters to browse the full log." />
      ) : null}
      {!loading && !error && data && data.items.length > 0 ? (
        <>
          <DataTable
            rows={data.items}
            onRowClick={(row) => router.push(`/dashboard/audit/${row.id}`)}
            columns={[
              {
                key: "actor",
                header: "Administrator",
                render: (row) => row.actorName ?? "—",
              },
              {
                key: "action",
                header: "Action",
                render: (row) => (
                  <Link
                    href={`/dashboard/audit/${row.id}`}
                    className="font-semibold text-pine hover:underline"
                  >
                    {row.action}
                  </Link>
                ),
              },
              {
                key: "target",
                header: "Target",
                render: (row) =>
                  row.resourceType
                    ? `${row.resourceType}${row.resourceId ? ` · ${row.resourceId}` : ""}`
                    : "—",
              },
              {
                key: "outcome",
                header: "Outcome",
                render: (row) => row.outcome ?? "—",
              },
              {
                key: "at",
                header: "When",
                render: (row) => formatDateTime(row.createdAt),
              },
            ]}
          />
          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onPageChange={setPage}
          />
        </>
      ) : null}
    </div>
  );
}
