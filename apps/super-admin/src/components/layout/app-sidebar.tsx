"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ComponentType, type SVGProps } from "react";
import { Button } from "@/components/ui/button";
import {
  ChartNoAxesCombinedIcon,
  ClipboardListIcon,
  FlagIcon,
  GlobeIcon,
  HistoryIcon,
  LayoutDashboardIcon,
  MapIcon,
  MenuIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  SettingsIcon,
  UsersIcon,
  VoteIcon,
  XIcon,
} from "@/components/icons/lucide-nav";

type NavIcon = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;

type NavItem = {
  href: string;
  label: string;
  icon: NavIcon;
  exact?: boolean;
  children?: Array<{ href: string; label: string; exact?: boolean }>;
};

const items: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboardIcon, exact: true },
  {
    href: "/dashboard/users",
    label: "Users",
    icon: UsersIcon,
    children: [
      { href: "/dashboard/users", label: "All Users", exact: true },
      { href: "/dashboard/users/create", label: "Create User" },
      { href: "/dashboard/users/exports", label: "User Exports" },
    ],
  },
  { href: "/dashboard/geography", label: "Geography", icon: MapIcon },
  { href: "/dashboard/elections", label: "Elections", icon: VoteIcon },
  { href: "/dashboard/parties", label: "Political Parties", icon: FlagIcon },
  { href: "/dashboard/results", label: "Results", icon: ClipboardListIcon },
  { href: "/dashboard/collation", label: "Collation & Reports", icon: ChartNoAxesCombinedIcon },
  { href: "/dashboard/publication", label: "Publication", icon: GlobeIcon },
  { href: "/dashboard/audit", label: "Audit History", icon: HistoryIcon },
  {
    href: "/dashboard/settings",
    label: "Settings",
    icon: SettingsIcon,
    children: [
      { href: "/dashboard/settings", label: "System settings", exact: true },
      { href: "/dashboard/change-password", label: "Change password" },
    ],
  },
];

function isActive(pathname: string, href: string, exact?: boolean) {
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppSidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      <div className="flex items-center justify-between border-b border-line px-3 py-2 md:hidden">
        <p className="text-sm font-semibold text-ink">Main menu</p>
        <Button
          type="button"
          variant="secondary"
          className="gap-2"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((value) => !value)}
        >
          {mobileOpen ? <XIcon size={20} /> : <MenuIcon size={20} />}
          {mobileOpen ? "Close" : "Menu"}
        </Button>
      </div>
      <aside
        className={`border-b border-line bg-white md:border-b-0 md:border-r ${
          collapsed ? "md:w-[4.5rem]" : "md:w-60"
        } ${mobileOpen ? "block" : "hidden md:block"}`}
      >
        <div className="hidden items-center justify-between gap-2 px-3 py-3 md:flex">
          <div className={collapsed ? "sr-only" : "min-w-0"}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Main menu</p>
            <p className="truncate text-sm font-semibold text-ink">Super Admin</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            className="min-h-10 min-w-10 shrink-0 px-2 text-muted"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed((value) => !value)}
          >
            {collapsed ? <PanelLeftOpenIcon size={20} /> : <PanelLeftCloseIcon size={20} />}
          </Button>
        </div>
        <nav className="flex flex-col gap-1 px-2 py-2" aria-label="Administration">
          {items.map((item) => {
            const active = isActive(pathname, item.href, item.exact);
            const Icon = item.icon;
            const showChildren = Boolean(item.children) && !collapsed;
            return (
              <div key={item.href}>
                <Link
                  href={item.children?.[0]?.href ?? item.href}
                  title={item.label}
                  onClick={() => setMobileOpen(false)}
                  className={`inline-flex min-h-11 w-full items-center gap-3 rounded px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-pine-soft text-pine"
                      : "text-ink hover:bg-pine-soft/60"
                  } ${collapsed ? "md:justify-center md:px-2" : ""}`}
                  aria-current={active && !item.children ? "page" : undefined}
                >
                  <Icon
                    size={22}
                    className={active ? "text-pine" : "text-muted"}
                  />
                  <span className={collapsed ? "md:sr-only" : ""}>{item.label}</span>
                </Link>
                {showChildren ? (
                  <div className="mb-1 ml-4 mt-1 space-y-1 border-l border-line pl-3">
                    {item.children!.map((child) => {
                      const childActive = isActive(pathname, child.href, child.exact);
                      return (
                        <Link
                          key={child.href}
                          href={child.href}
                          onClick={() => setMobileOpen(false)}
                          className={`block rounded px-2 py-1.5 text-sm ${
                            childActive
                              ? "font-semibold text-pine"
                              : "text-muted hover:text-ink"
                          }`}
                          aria-current={childActive ? "page" : undefined}
                        >
                          {child.label}
                        </Link>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>
        <div className={`border-t border-line px-3 py-4 ${collapsed ? "md:hidden" : ""}`}>
          <p className="text-sm font-semibold text-ink">Super Admin</p>
          <p className="text-xs text-muted">Election Results Management</p>
        </div>
      </aside>
    </>
  );
}
