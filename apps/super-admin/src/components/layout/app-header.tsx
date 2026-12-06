import { SystemMark } from "@/components/brand/system-mark";
import { NotificationBell } from "@/components/layout/notification-bell";
import { SignOutButton } from "@/features/auth/sign-out-button";

export function AppHeader({
  fullName,
  roleLabel = "Super Admin",
}: {
  fullName: string;
  roleLabel?: string;
}) {
  return (
    <header className="flex items-center justify-between gap-4 bg-header px-4 py-3 text-white sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <SystemMark />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-wide">
            Election Results Management System
          </p>
          <p className="truncate text-xs text-white/75">SUPER ADMINISTRATION</p>
        </div>
      </div>
      <div className="flex items-center gap-2 sm:gap-3">
        <NotificationBell />
        <div className="hidden text-right sm:block">
          <p className="text-sm font-medium">{fullName}</p>
          <p className="text-xs uppercase tracking-wide text-white/80">{roleLabel}</p>
        </div>
        <span className="rounded bg-white/15 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide sm:hidden">
          {roleLabel}
        </span>
        <SignOutButton />
      </div>
    </header>
  );
}
