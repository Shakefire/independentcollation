"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { UserExportRecord } from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { FilterBar } from "@/components/ui/filter-bar";
import { PageLoading } from "@/components/ui/loading";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { SelectField } from "@/components/ui/select-field";
import { scopeLabel, scopeOptions } from "./export-labels";

export function ExportHistoryPage() {
  const [items, setItems] = useState<UserExportRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState("all");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const pageSize = 20;

  async function load(nextPage = page) {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: String(pageSize),
      });
      if (search.trim()) params.set("search", search.trim());
      if (scope !== "all") params.set("scope", scope);
      if (status !== "all") params.set("status", status);
      const response = await fetch(`/api/user-exports?${params}`);
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error?.message ?? "Unable to load history.");
      setItems(body.data.items ?? []);
      setTotal(body.data.total ?? 0);
      setPage(nextPage);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load history.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading && items.length === 0) {
    return <PageLoading label="Loading export history..." />;
  }
  if (error && items.length === 0) {
    return <ErrorState title="Unable to load export history" message={error} onRetry={() => void load(1)} />;
  }

  return (
    <div>
      <PageHeader title="User Export History" description="Search and review previously generated exports." />
      <FilterBar>
        <SearchInput
          label="Search"
          value={search}
          onChange={setSearch}
          placeholder="Search by reference or file name"
        />
        <SelectField
          label="Scope"
          value={scope}
          onChange={(event) => setScope(event.target.value)}
          options={[
            { value: "all", label: "All scopes" },
            ...scopeOptions.map((item) => ({ value: item.value, label: item.label })),
          ]}
        />
        <SelectField
          label="Status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          options={[
            { value: "all", label: "All statuses" },
            { value: "completed", label: "Completed" },
            { value: "failed", label: "Failed" },
            { value: "expired", label: "Expired" },
            { value: "processing", label: "Processing" },
          ]}
        />
        <div className="flex items-end">
          <Button type="button" onClick={() => void load(1)}>
            Apply filters
          </Button>
        </div>
      </FilterBar>

      {items.length === 0 ? (
        <EmptyState
          title="No matching exports"
          message="Try a different search term or clear your filters."
        />
      ) : (
        <>
          <DataTable
            columns={[
              { key: "ref", header: "Reference", render: (row) => row.reference },
              { key: "file", header: "File name", render: (row) => row.fileName },
              { key: "scope", header: "Scope", render: (row) => scopeLabel(row.scope) },
              { key: "users", header: "Users", render: (row) => String(row.userCount) },
              { key: "format", header: "Format", render: (row) => row.format.toUpperCase() },
              {
                key: "created",
                header: "Created",
                render: (row) => new Date(row.createdAt).toLocaleString(),
              },
              {
                key: "expiry",
                header: "Expiry",
                render: (row) =>
                  row.expiresAt ? new Date(row.expiresAt).toLocaleString() : "—",
              },
              { key: "status", header: "Status", render: (row) => row.status },
              {
                key: "actions",
                header: "Actions",
                render: (row) => (
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/dashboard/users/exports/${row.id}`} className="text-pine">
                      View details
                    </Link>
                    {row.downloadAvailable ? (
                      <a href={`/api/user-exports/${row.id}/download`} className="text-pine">
                        Download
                      </a>
                    ) : null}
                  </div>
                ),
              },
            ]}
            rows={items}
          />
          <Pagination page={page} pageSize={pageSize} total={total} onPageChange={(next) => void load(next)} />
        </>
      )}
    </div>
  );
}
