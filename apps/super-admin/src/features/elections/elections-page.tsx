"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { ElectionList, ElectionType } from "@election/api-contracts";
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
import { StatusBadge } from "@/components/ui/status-badge";
import { ELECTION_TYPES } from "@/data/election-types";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { formatDate } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";

const pageSize = 25;

export function ElectionsPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 350);
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ElectionList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
    if (debouncedQuery.trim()) params.set("search", debouncedQuery.trim());
    if (type) params.set("electionType", type);
    if (status) params.set("status", status);
    try {
      setData(await adminApi<ElectionList>(`elections?${params.toString()}`));
    } catch (err) {
      setError(adminErrorMessage(err));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, page, status, type]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      <PageHeader
        title="Elections"
        description="Create elections, configure contests and manage open/closed cycles."
        actions={
          <Button type="button" onClick={() => router.push("/dashboard/elections/create")}>
            Create election
          </Button>
        }
      />

      <FilterBar>
        <SearchInput
          label="Search"
          value={query}
          onChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
          placeholder="Search by name"
        />
        <SelectField
          label="Type"
          value={type}
          allowEmpty
          emptyLabel="All types"
          onChange={(event) => {
            setType(event.target.value);
            setPage(1);
          }}
          options={ELECTION_TYPES.map((item) => ({
            value: item,
            label: item,
          }))}
        />
        <SelectField
          label="Status"
          value={status}
          allowEmpty
          emptyLabel="All statuses"
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          options={[
            { value: "DRAFT", label: "Draft" },
            { value: "OPEN", label: "Open" },
            { value: "CLOSED", label: "Closed" },
          ]}
        />
      </FilterBar>

      {loading ? <PageLoading label="Loading elections..." /> : null}
      {!loading && error ? (
        <ErrorState title="Unable to load elections" message={error} onRetry={() => void load()} />
      ) : null}
      {!loading && !error && data && data.items.length === 0 ? (
        <EmptyState
          title="No elections match"
          message="Adjust filters or create a new election to get started."
        />
      ) : null}
      {!loading && !error && data && data.items.length > 0 ? (
        <>
          <DataTable
            rows={data.items}
            onRowClick={(row) => router.push(`/dashboard/elections/${row.id}`)}
            columns={[
              {
                key: "name",
                header: "Election",
                render: (row) => (
                  <Link
                    href={`/dashboard/elections/${row.id}`}
                    className="font-semibold text-pine hover:underline"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {row.name}
                  </Link>
                ),
              },
              {
                key: "type",
                header: "Type",
                render: (row) => row.electionType as ElectionType,
              },
              { key: "year", header: "Year", render: (row) => row.year },
              {
                key: "date",
                header: "Date",
                render: (row) => formatDate(row.electionDate),
              },
              {
                key: "coverage",
                header: "Coverage",
                render: (row) => row.coverageLevel,
              },
              {
                key: "contests",
                header: "Contests",
                render: (row) => row.contestCount,
              },
              {
                key: "status",
                header: "Status",
                render: (row) => <StatusBadge status={row.status} />,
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
