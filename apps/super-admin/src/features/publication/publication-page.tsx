"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { ElectionList, ResultPublicationList } from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { FilterBar } from "@/components/ui/filter-bar";
import { PageLoading } from "@/components/ui/loading";
import { Pagination } from "@/components/ui/pagination";
import { SelectField } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { useSuccessToast } from "@/components/ui/success-toast";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { formatDateTime, formatNumber } from "@/lib/format";

export function PublicationPage() {
  const router = useRouter();
  const { showSuccess } = useSuccessToast();
  const [status, setStatus] = useState("PUBLISHED");
  const [electionId, setElectionId] = useState("");
  const [contestId, setContestId] = useState("");
  const [elections, setElections] = useState<ElectionList["items"]>([]);
  const [contests, setContests] = useState<Array<{ id: string; name: string }>>([]);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ResultPublicationList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [publishPending, setPublishPending] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const list = await adminApi<ElectionList>("elections?page=1&pageSize=100");
        setElections(list.items);
      } catch {
        /* filters degrade */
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
    const params = new URLSearchParams({ page: String(page), pageSize: "25" });
    if (status) params.set("status", status);
    try {
      setData(await adminApi<ResultPublicationList>(`publications?${params}`));
    } catch (err) {
      setError(adminErrorMessage(err));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [page, status]);

  useEffect(() => {
    void load();
  }, [load]);

  async function publish() {
    if (!electionId || !contestId || publishPending) return;
    setPublishPending(true);
    setError(null);
    try {
      const created = await adminApi(`publications`, {
        method: "POST",
        body: JSON.stringify({
          electionId,
          contestId,
          includeReportingProgress: true,
          includePublicEvidence: false,
        }),
      });
      showSuccess("Contest results published.");
      void created;
      await load();
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setPublishPending(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Publication"
        description="Publish, update or withdraw official contest results for the public website. Submitting or closing an election does not publish."
      />

      <div className="mb-6 max-w-3xl space-y-4 border border-line p-4">
        <h2 className="text-sm font-semibold text-ink">Publish a contest</h2>
        <FilterBar>
          <SelectField
            label="Election"
            value={electionId}
            allowEmpty
            emptyLabel="Select election"
            onChange={(event) => {
              setElectionId(event.target.value);
              setContestId("");
            }}
            options={elections.map((item) => ({ value: item.id, label: item.name }))}
          />
          <SelectField
            label="Contest"
            value={contestId}
            allowEmpty
            emptyLabel="Select contest"
            onChange={(event) => setContestId(event.target.value)}
            options={contests.map((item) => ({ value: item.id, label: item.name }))}
          />
        </FilterBar>
        <Button type="button" onClick={() => void publish()} disabled={!electionId || !contestId || publishPending}>
          {publishPending ? "Publishing..." : "Publish results"}
        </Button>
      </div>

      <FilterBar>
        <SelectField
          label="Status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          options={[
            { value: "PUBLISHED", label: "Published" },
            { value: "WITHDRAWN", label: "Withdrawn" },
            { value: "all", label: "All" },
          ]}
        />
      </FilterBar>

      {loading ? <PageLoading label="Loading publications..." /> : null}
      {!loading && error ? (
        <ErrorState title="Unable to load publications" message={error} onRetry={() => void load()} />
      ) : null}
      {!loading && !error && data && data.items.length === 0 ? (
        <EmptyState
          title="No publications"
          message="Publish a contest above to make its results available on the public website."
        />
      ) : null}
      {!loading && !error && data && data.items.length > 0 ? (
        <>
          <DataTable
            rows={data.items}
            onRowClick={(row) => router.push(`/dashboard/publication/${row.id}`)}
            columns={[
              {
                key: "election",
                header: "Election",
                render: (row) => (
                  <Link
                    href={`/dashboard/publication/${row.id}`}
                    className="font-semibold text-pine hover:underline"
                  >
                    {row.electionName}
                  </Link>
                ),
              },
              { key: "contest", header: "Contest", render: (row) => row.contestName },
              {
                key: "status",
                header: "Status",
                render: (row) => <StatusBadge status={row.status} />,
              },
              {
                key: "coverage",
                header: "Submitted / expected",
                render: (row) =>
                  `${formatNumber(row.submittedPollingUnits)} / ${formatNumber(row.expectedPollingUnits ?? 0)}`,
              },
              {
                key: "published",
                header: "Published",
                render: (row) => formatDateTime(row.publishedAt),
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
