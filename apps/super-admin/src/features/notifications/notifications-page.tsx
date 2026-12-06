"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageLoading } from "@/components/ui/loading";
import { Pagination } from "@/components/ui/pagination";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { formatDateTime } from "@/lib/format";

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
};

type NotificationList = {
  total: number;
  page: number;
  pageSize: number;
  items: NotificationItem[];
};

const pageSize = 20;

export function NotificationsPage() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<NotificationList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [unreadTotal, setUnreadTotal] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      const [list, unread] = await Promise.all([
        adminApi<NotificationList>(`notifications?${params.toString()}`),
        adminApi<{ unread: number }>("notifications/unread-count"),
      ]);
      setData(list);
      setUnreadTotal(unread.unread);
    } catch (err) {
      setError(adminErrorMessage(err));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void load();
  }, [load]);

  async function markRead(id: string) {
    try {
      await adminApi(`notifications/${encodeURIComponent(id)}/read`, { method: "POST" });
      void load();
    } catch (err) {
      setError(adminErrorMessage(err));
    }
  }

  async function markAllRead() {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      await adminApi("notifications/read-all", { method: "POST" });
      if (page !== 1) {
        setPage(1);
      } else {
        void load();
      }
    } catch (err) {
      setError(adminErrorMessage(err));
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Notifications"
        description="In-app alerts for your Super Admin account. Email and push delivery are not configured."
        actions={
          unreadTotal > 0 ? (
            <Button type="button" variant="secondary" disabled={markingAll} onClick={() => void markAllRead()}>
              {markingAll ? "Updating..." : "Mark all as read"}
            </Button>
          ) : null
        }
      />

      {loading && !data ? <PageLoading label="Loading notifications..." /> : null}
      {!loading && error && !data ? (
        <ErrorState title="Unable to load notifications" message={error} onRetry={() => void load()} />
      ) : null}

      {!loading && error && data ? (
        <p className="mb-4 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}

      {data && data.items.length === 0 ? (
        <EmptyState title="No notifications" message="You have no alerts at this time." />
      ) : null}

      {data && data.items.length > 0 ? (
        <>
          <ul className="divide-y divide-line border border-line">
            {data.items.map((item) => {
              const unread = !item.readAt;
              return (
                <li
                  key={item.id}
                  className={`px-4 py-3 ${unread ? "bg-pine-soft/40" : "bg-white"}`}
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">{item.title}</p>
                      <p className="mt-1 text-sm text-muted">{item.body}</p>
                      <p className="mt-2 text-xs text-muted">
                        {formatDateTime(item.createdAt)}
                        {item.type ? (
                          <span className="ml-2 uppercase tracking-wide">{item.type}</span>
                        ) : null}
                      </p>
                    </div>
                    {unread ? (
                      <Button
                        type="button"
                        variant="secondary"
                        className="shrink-0"
                        onClick={() => void markRead(item.id)}
                      >
                        Mark read
                      </Button>
                    ) : (
                      <span className="shrink-0 text-xs font-medium uppercase tracking-wide text-muted">
                        Read
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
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