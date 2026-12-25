"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { ElectionList } from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { CoverageMeter, LineChart } from "@/components/ui/charts";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { FilterBar } from "@/components/ui/filter-bar";
import { PageLoading } from "@/components/ui/loading";
import { SelectField } from "@/components/ui/select-field";
import { StatCard } from "@/components/ui/stat-card";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { formatCoverageLabel } from "@/lib/coverage";
import { formatDateTime, formatNumber } from "@/lib/format";

type DashboardOverview = {
  users: {
    total: number;
    active: number;
    inactive: number;
    suspended: number;
    deleted: number;
  };
  geography: {
    states: number;
    lgas: number;
    wards: number;
    pollingUnits: number;
  };
  elections: {
    total: number;
    byStatus: { DRAFT: number; OPEN: number; CLOSED: number };
    byType?: Record<string, number>;
  };
  publications?: {
    published: number;
    withdrawn: number;
  };
  evidence?: {
    byUploadStatus: Record<string, number>;
    verified: number;
    pending: number;
    failed: number;
    completeSubmissions: number;
    pendingSubmissions: number;
  };
  submissions: {
    electionId: string | null;
    total: number;
    submittedPollingUnits?: number;
    byStatus: Record<string, number>;
    expectedPollingUnits: number;
    outstandingPollingUnits: number;
    coveragePercent: number;
    coverageNote: string;
    timeline: Array<{ day: string; count: number }>;
  };
  submissionsByElection?: Array<{
    electionId: string;
    electionName: string;
    electionType: string;
    status: string;
    coverageLevel: string;
    submissionCount: number;
    submittedPollingUnits: number;
    publishedContests: number;
  }>;
  submissionsByState?: Array<{
    stateId: string;
    stateName: string;
    stateCode: string;
    submissionCount: number;
    submittedPollingUnits: number;
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    resourceType: string | null;
    resourceId: string | null;
    outcome: string | null;
    createdAt: string;
    actorName: string | null;
  }>;
};

export default function DashboardPage() {
  const [electionId, setElectionId] = useState("");
  const [elections, setElections] = useState<ElectionList["items"]>([]);
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [electionList, data] = await Promise.all([
        adminApi<ElectionList>("elections?page=1&pageSize=100"),
        adminApi<DashboardOverview>(
          electionId
            ? `dashboard/overview?electionId=${encodeURIComponent(electionId)}`
            : "dashboard/overview",
        ),
      ]);
      setElections(electionList.items);
      setOverview(data);
    } catch (err) {
      setError(adminErrorMessage(err));
      setOverview(null);
    } finally {
      setLoading(false);
    }
  }, [electionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const submittedUnits =
    overview?.submissions.submittedPollingUnits ?? overview?.submissions.total ?? 0;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Authoritative overview of users, geography, elections, incoming submissions, evidence, and publication status."
      />

      <FilterBar>
        <SelectField
          label="Election (coverage scope)"
          value={electionId}
          allowEmpty
          emptyLabel="All elections / national geography"
          onChange={(event) => setElectionId(event.target.value)}
          options={elections.map((election) => ({
            value: election.id,
            label: `${election.name} (${election.status})`,
          }))}
        />
      </FilterBar>

      {loading ? <PageLoading label="Loading dashboard..." /> : null}
      {!loading && error ? (
        <ErrorState title="Unable to load dashboard" message={error} onRetry={() => void load()} />
      ) : null}
      {!loading && !error && overview ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total Users"
              value={formatNumber(overview.users.total)}
              hint={`${formatNumber(overview.users.active)} active · ${formatNumber(overview.users.suspended)} suspended`}
              href="/dashboard/users"
            />
            <StatCard
              label="Open Elections"
              value={formatNumber(overview.elections.byStatus.OPEN)}
              hint={`${formatNumber(overview.elections.total)} total · ${formatNumber(overview.elections.byStatus.CLOSED)} closed`}
              href="/dashboard/elections"
            />
            <StatCard
              label="Submissions"
              value={formatNumber(overview.submissions.total)}
              hint={`${formatNumber(submittedUnits)} PUs reported · ${formatNumber(overview.submissions.outstandingPollingUnits)} outstanding`}
              href="/dashboard/results"
            />
            <StatCard
              label="Published Contests"
              value={formatNumber(overview.publications?.published ?? 0)}
              hint={`${formatNumber(overview.publications?.withdrawn ?? 0)} withdrawn · ${formatNumber(overview.evidence?.verified ?? 0)} verified evidence`}
              href="/dashboard/publication"
            />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <div className="border border-line p-4">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
                Submission coverage
              </h2>
              <p className="mt-2 text-sm text-muted">{overview.submissions.coverageNote}</p>
              <div className="mt-4">
                <CoverageMeter
                  submitted={submittedUnits}
                  expected={overview.submissions.expectedPollingUnits}
                />
              </div>
              <p className="mt-3 text-sm text-ink">
                Coverage:{" "}
                <strong>
                  {formatCoverageLabel(overview.submissions.coveragePercent, submittedUnits)}
                </strong>
                {overview.evidence ? (
                  <span className="ml-3 text-muted">
                    Evidence complete: {formatNumber(overview.evidence.completeSubmissions)} ·
                    pending: {formatNumber(overview.evidence.pendingSubmissions)}
                  </span>
                ) : null}
              </p>
            </div>
            <div className="border border-line p-4">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
                Submissions over time
              </h2>
              {overview.submissions.timeline.length === 0 ? (
                <EmptyState title="No submissions yet" message="Timeline will appear after results arrive." />
              ) : (
                <div className="mt-4">
                  <LineChart
                    points={overview.submissions.timeline.map((item) => ({
                      label: item.day,
                      count: item.count,
                    }))}
                  />
                </div>
              )}
            </div>
          </div>

          {overview.elections.byType && Object.keys(overview.elections.byType).length > 0 ? (
            <div className="mt-6 border border-line p-4">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
                Elections by type
              </h2>
              <div className="mt-3 flex flex-wrap gap-3">
                {Object.entries(overview.elections.byType).map(([type, count]) => (
                  <div
                    key={type}
                    className="rounded border border-line bg-surface px-3 py-2 text-sm"
                  >
                    <span className="text-muted">{type}: </span>
                    <strong className="text-ink">{formatNumber(count)}</strong>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {overview.submissionsByElection && overview.submissionsByElection.length > 0 ? (
            <div className="mt-6">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  Submissions by election
                </h2>
                <Link href="/dashboard/collation" className="text-sm font-semibold text-pine hover:underline">
                  Open collation
                </Link>
              </div>
              <DataTable
                rows={overview.submissionsByElection}
                columns={[
                  {
                    key: "election",
                    header: "Election",
                    render: (row) => (
                      <Link
                        href={`/dashboard/elections/${row.electionId}`}
                        className="font-semibold text-pine hover:underline"
                      >
                        {row.electionName}
                      </Link>
                    ),
                  },
                  { key: "type", header: "Type", render: (row) => row.electionType },
                  { key: "status", header: "Status", render: (row) => row.status },
                  {
                    key: "submissions",
                    header: "Submissions",
                    render: (row) => formatNumber(row.submissionCount),
                  },
                  {
                    key: "pus",
                    header: "Polling Units",
                    render: (row) => formatNumber(row.submittedPollingUnits),
                  },
                  {
                    key: "published",
                    header: "Published Contests",
                    render: (row) => formatNumber(row.publishedContests),
                  },
                ]}
              />
            </div>
          ) : null}

          {overview.submissionsByState && overview.submissionsByState.length > 0 ? (
            <div className="mt-6">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  Submissions by state
                </h2>
                <Link href="/dashboard/results" className="text-sm font-semibold text-pine hover:underline">
                  Browse results
                </Link>
              </div>
              <DataTable
                rows={overview.submissionsByState}
                columns={[
                  {
                    key: "state",
                    header: "State",
                    render: (row) => `${row.stateName} (${row.stateCode})`,
                  },
                  {
                    key: "submissions",
                    header: "Submissions",
                    render: (row) => formatNumber(row.submissionCount),
                  },
                  {
                    key: "pus",
                    header: "Submitted PUs",
                    render: (row) => formatNumber(row.submittedPollingUnits),
                  },
                ]}
              />
            </div>
          ) : null}

          <div className="mt-6">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
                Recent administrative activity
              </h2>
              <Link href="/dashboard/audit" className="text-sm font-semibold text-pine hover:underline">
                View audit history
              </Link>
            </div>
            {overview.recentActivity.length === 0 ? (
              <EmptyState title="No recent activity" message="Audit events will appear here." />
            ) : (
              <DataTable
                rows={overview.recentActivity}
                columns={[
                  {
                    key: "actor",
                    header: "Administrator",
                    render: (row) => row.actorName ?? "—",
                  },
                  { key: "action", header: "Action", render: (row) => row.action },
                  {
                    key: "target",
                    header: "Target",
                    render: (row) =>
                      row.resourceType
                        ? `${row.resourceType}${row.resourceId ? ` · ${row.resourceId}` : ""}`
                        : "—",
                  },
                  {
                    key: "at",
                    header: "When",
                    render: (row) => formatDateTime(row.createdAt),
                  },
                ]}
              />
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
