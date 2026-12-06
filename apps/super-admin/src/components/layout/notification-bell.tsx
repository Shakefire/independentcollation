"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BellIcon } from "@/components/icons/lucide-nav";
import { adminApi } from "@/lib/admin-api";

const pollMs = 60_000;

export function NotificationBell() {
  const [unread, setUnread] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const data = await adminApi<{ unread: number }>("notifications/unread-count");
      setUnread(data.unread);
    } catch {
      // Ignore transient errors; badge clears on next successful poll.
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), pollMs);
    return () => window.clearInterval(id);
  }, [refresh]);

  const label =
    unread > 0
      ? `${unread} unread notification${unread === 1 ? "" : "s"}`
      : "Notifications";

  return (
    <Link
      href="/dashboard/notifications"
      className="relative inline-flex min-h-10 min-w-10 items-center justify-center rounded text-white hover:bg-white/10"
      aria-label={label}
      title={label}
    >
      <BellIcon size={22} className="text-white" />
      {unread > 0 ? (
        <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-white">
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}