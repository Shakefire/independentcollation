"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { PoliticalPartyList } from "@election/api-contracts";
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
import { InlineLoading } from "@/components/ui/loading";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { downloadBackendFile } from "@/lib/download-backend-file";
import { useDebouncedValue } from "@/lib/use-debounced-value";

const pageSize = 25;

export function PartiesPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 350);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PoliticalPartyList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
    if (debouncedQuery.trim()) params.set("search", debouncedQuery.trim());
    if (status) params.set("status", status);
    try {
      setData(await adminApi<PoliticalPartyList>(`parties?${params.toString()}`));
    } catch (err) {
      setError(adminErrorMessage(err));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, page, status]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onExportCsv() {
    if (exporting) return;
    setExporting(true);
    try {
      await downloadBackendFile("exports/parties?format=csv");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Political parties"
        description="Register parties, upload logos and review participation history."
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={exporting}
              onClick={() => void onExportCsv()}
            >
              {exporting ? <InlineLoading label="Exporting..." /> : "Export CSV"}
            </Button>
            <Button type="button" onClick={() => router.push("/dashboard/parties/create")}>
              Register party
            </Button>
          </>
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
          placeholder="Search by name or abbreviation"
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
            { value: "ACTIVE", label: "Active" },
            { value: "INACTIVE", label: "Inactive" },
          ]}
        />
      </FilterBar>

      {loading ? <PageLoading label="Loading parties..." /> : null}
      {!loading && error ? (
        <ErrorState title="Unable to load parties" message={error} onRetry={() => void load()} />
      ) : null}
      {!loading && !error && data && data.items.length === 0 ? (
        <EmptyState title="No parties match" message="Try another search or register a new party." />
      ) : null}
      {!loading && !error && data && data.items.length > 0 ? (
        <>
          <DataTable
            rows={data.items}
            onRowClick={(row) => router.push(`/dashboard/parties/${row.id}`)}
            columns={[
              {
                key: "acronym",
                header: "Acronym",
                render: (row) => (
                  <Link
                    href={`/dashboard/parties/${row.id}`}
                    className="font-semibold text-pine hover:underline"
                  >
                    {row.acronym}
                  </Link>
                ),
              },
              { key: "name", header: "Name", render: (row) => row.name },
              {
                key: "status",
                header: "Status",
                render: (row) => <StatusBadge status={row.status} />,
              },
              {
                key: "logo",
                header: "Logo",
                render: (row) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/backend/parties/${row.id}/logo`}
                    alt={`${row.acronym} logo`}
                    width={32}
                    height={32}
                    className="h-8 w-8 rounded bg-surface object-contain"
                  />
                ),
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
