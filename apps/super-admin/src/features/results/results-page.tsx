"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { ElectionList, ResultSubmissionList } from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { FilterBar } from "@/components/ui/filter-bar";
import { Input } from "@/components/ui/input";
import { PageLoading } from "@/components/ui/loading";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { SelectField } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { downloadBackendFile } from "@/lib/download-backend-file";
import { formatDateTime } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useGeoCascade } from "@/lib/use-geo-cascade";

const pageSize = 25;

export function ResultsPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 350);
  const [electionId, setElectionId] = useState("");
  const [contestId, setContestId] = useState("");
  const [stateId, setStateId] = useState("");
  const [lgaId, setLgaId] = useState("");
  const [wardId, setWardId] = useState("");
  const [status, setStatus] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [elections, setElections] = useState<ElectionList["items"]>([]);
  const [contests, setContests] = useState<Array<{ id: string; name: string }>>([]);
  const [data, setData] = useState<ResultSubmissionList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  async function exportResults(format: "csv" | "xlsx" | "pdf") {
    if (!electionId) {
      setExportError("Select an election before exporting.");
      return;
    }
    setExporting(format);
    setExportError(null);
    try {
      const params = new URLSearchParams({
        electionId,
        format,
        ...(contestId ? { contestId } : {}),
        ...(stateId ? { stateId } : {}),
        ...(lgaId ? { lgaId } : {}),
        ...(wardId ? { wardId } : {}),
      });
      await downloadBackendFile(`exports/results?${params.toString()}`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExporting(null);
    }
  }

  const geo = useGeoCascade({ stateId, lgaId, wardId });

  useEffect(() => {
    void (async () => {
      try {
        const list = await adminApi<ElectionList>("elections?page=1&pageSize=100");
        setElections(list.items);
      } catch {
        /* list filters degrade without election options */
      }
    })();
  }, []);

  useEffect(() => {
    if (!electionId) {
      setContests([]);
      setContestId("");
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const election = await adminApi<{ contests: Array<{ id: string; name: string }> }>(
          `elections/${electionId}`,
        );
        if (!cancelled) setContests(election.contests);
      } catch {
        if (!cancelled) setContests([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [electionId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
    if (debouncedQuery.trim()) params.set("search", debouncedQuery.trim());
    if (electionId) params.set("electionId", electionId);
    if (contestId) params.set("contestId", contestId);
    if (stateId) params.set("stateId", stateId);
    if (lgaId) params.set("lgaId", lgaId);
    if (wardId) params.set("wardId", wardId);
    if (status) params.set("status", status);
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);
    try {
      setData(await adminApi<ResultSubmissionList>(`results/admin?${params.toString()}`));
    } catch (err) {
      setError(adminErrorMessage(err));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [
    contestId,
    dateFrom,
    dateTo,
    debouncedQuery,
    electionId,
    lgaId,
    page,
    stateId,
    status,
    wardId,
  ]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      <PageHeader
        title="Results"
        description="Browse, inspect and correct result submissions using the submission engine."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={!!exporting || !electionId}
              onClick={() => void exportResults("csv")}
            >
              {exporting === "csv" ? "Exporting…" : "CSV"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={!!exporting || !electionId}
              onClick={() => void exportResults("xlsx")}
            >
              {exporting === "xlsx" ? "Exporting…" : "XLSX"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={!!exporting || !electionId}
              onClick={() => void exportResults("pdf")}
            >
              {exporting === "pdf" ? "Exporting…" : "PDF"}
            </Button>
          </div>
        }
      />
      {exportError ? <p className="mb-3 text-sm text-danger">{exportError}</p> : null}

      <FilterBar>
        <SearchInput
          label="Search"
          value={query}
          onChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
          placeholder="Reference, officer or polling unit"
        />
        <SelectField
          label="Election"
          value={electionId}
          allowEmpty
          emptyLabel="All elections"
          onChange={(event) => {
            setElectionId(event.target.value);
            setContestId("");
            setPage(1);
          }}
          options={elections.map((item) => ({ value: item.id, label: item.name }))}
        />
        <SelectField
          label="Contest"
          value={contestId}
          allowEmpty
          emptyLabel="All contests"
          onChange={(event) => {
            setContestId(event.target.value);
            setPage(1);
          }}
          options={contests.map((item) => ({ value: item.id, label: item.name }))}
        />
        <SelectField
          label="State"
          value={stateId}
          allowEmpty
          emptyLabel="All states"
          onChange={(event) => {
            setStateId(event.target.value);
            setLgaId("");
            setWardId("");
            setPage(1);
          }}
          options={geo.states.map((item) => ({ value: item.id, label: item.name }))}
        />
        <SelectField
          label="LGA"
          value={lgaId}
          allowEmpty
          emptyLabel="All LGAs"
          onChange={(event) => {
            setLgaId(event.target.value);
            setWardId("");
            setPage(1);
          }}
          options={geo.lgas.map((item) => ({ value: item.id, label: item.name }))}
        />
        <SelectField
          label="Ward"
          value={wardId}
          allowEmpty
          emptyLabel="All wards"
          onChange={(event) => {
            setWardId(event.target.value);
            setPage(1);
          }}
          options={geo.wards.map((item) => ({ value: item.id, label: item.name }))}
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
            { value: "SUBMITTED", label: "Submitted" },
            { value: "CORRECTED", label: "Corrected" },
            { value: "DELETED", label: "Deleted" },
          ]}
        />
        <Input
          label="From"
          type="date"
          value={dateFrom}
          onChange={(event) => {
            setDateFrom(event.target.value);
            setPage(1);
          }}
        />
        <Input
          label="To"
          type="date"
          value={dateTo}
          onChange={(event) => {
            setDateTo(event.target.value);
            setPage(1);
          }}
        />
      </FilterBar>

      {loading ? <PageLoading label="Loading results..." /> : null}
      {!loading && error ? (
        <ErrorState title="Unable to load results" message={error} onRetry={() => void load()} />
      ) : null}
      {!loading && !error && data && data.items.length === 0 ? (
        <EmptyState title="No submissions match" message="Try clearing filters or choosing another election." />
      ) : null}
      {!loading && !error && data && data.items.length > 0 ? (
        <>
          <DataTable
            rows={data.items}
            onRowClick={(row) => router.push(`/dashboard/results/${row.id}`)}
            columns={[
              {
                key: "ref",
                header: "Reference",
                render: (row) => (
                  <Link
                    href={`/dashboard/results/${row.id}`}
                    className="font-semibold text-pine hover:underline"
                  >
                    {row.submissionReference}
                  </Link>
                ),
              },
              { key: "election", header: "Election", render: (row) => row.electionName },
              { key: "contest", header: "Contest", render: (row) => row.contestName },
              {
                key: "location",
                header: "Polling unit",
                render: (row) => `${row.pollingUnitName} · ${row.wardName}, ${row.lgaName}`,
              },
              { key: "officer", header: "Officer", render: (row) => row.submittedByName },
              {
                key: "status",
                header: "Status",
                render: (row) => <StatusBadge status={row.status} />,
              },
              {
                key: "submitted",
                header: "Submitted",
                render: (row) => formatDateTime(row.submittedAt),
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
