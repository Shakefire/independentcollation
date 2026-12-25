"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { SystemMark } from "@/components/brand/system-mark";
import { MenuIcon, XIcon } from "@/components/icons/lucide-public";
import { AndroidDownloadPanel } from "@/features/download/android-download-panel";

export function SiteHeader() {
  const pathname = usePathname();
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isResults = pathname === "/" || pathname.startsWith("/results");
  const isLookup = pathname.startsWith("/search");

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-3"
            onClick={() => setMobileMenuOpen(false)}
          >
            <SystemMark />
            <span className="leading-tight">
              <span className="block font-serif text-base tracking-tight text-ink uppercase sm:text-lg">
                Independent Collation
              </span>
              <span className="hidden text-xs text-muted sm:block">
                Public Election Results Portal
              </span>
            </span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
            <Link
              href="/"
              className={`inline-flex min-h-10 items-center rounded px-3 text-sm font-medium transition-colors ${
                isResults
                  ? "bg-pine-soft text-pine font-semibold"
                  : "text-ink hover:bg-surface"
              }`}
            >
              Results
            </Link>
            <Link
              href="/search"
              className={`inline-flex min-h-10 items-center rounded px-3 text-sm font-medium transition-colors ${
                isLookup
                  ? "bg-pine-soft text-pine font-semibold"
                  : "text-ink hover:bg-surface"
              }`}
            >
              Polling Unit Lookup
            </Link>
            <button
              type="button"
              onClick={() => setDownloadOpen(true)}
              className="ml-2 inline-flex min-h-10 items-center justify-center rounded bg-pine px-4 text-sm font-semibold text-white hover:bg-[#183c2e]"
            >
              Download App
            </button>
          </nav>

          <div className="flex items-center gap-2 md:hidden">
            <button
              type="button"
              onClick={() => setDownloadOpen(true)}
              className="inline-flex min-h-10 items-center justify-center rounded bg-pine px-3 text-xs font-semibold text-white hover:bg-[#183c2e]"
            >
              Download App
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded border border-line bg-white text-ink"
            >
              {mobileMenuOpen ? <XIcon size={18} /> : <MenuIcon size={18} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-line bg-white px-4 py-3 md:hidden"
          >
            <div className="flex flex-col gap-1">
              <Link
                href="/"
                onClick={() => setMobileMenuOpen(false)}
                className={`inline-flex min-h-11 items-center rounded px-3 text-sm font-medium ${
                  isResults ? "bg-pine-soft font-semibold text-pine" : "text-ink hover:bg-surface"
                }`}
              >
                Results
              </Link>
              <Link
                href="/search"
                onClick={() => setMobileMenuOpen(false)}
                className={`inline-flex min-h-11 items-center rounded px-3 text-sm font-medium ${
                  isLookup ? "bg-pine-soft font-semibold text-pine" : "text-ink hover:bg-surface"
                }`}
              >
                Polling Unit Lookup
              </Link>
            </div>
          </nav>
        ) : null}
      </header>
      <AndroidDownloadPanel open={downloadOpen} onClose={() => setDownloadOpen(false)} />
    </>
  );
}
