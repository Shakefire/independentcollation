"use client";

import Link from "next/link";
import { useState } from "react";
import { SystemMark } from "@/components/brand/system-mark";
import { AndroidDownloadPanel } from "@/features/download/android-download-panel";

export function SiteHeader() {
  const [downloadOpen, setDownloadOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-40 bg-pine text-white shadow-sm">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="inline-flex min-h-10 min-w-0 items-center gap-3">
            <span className="inline-flex shrink-0 rounded bg-white p-0.5">
              <SystemMark />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-serif text-base font-semibold tracking-tight text-white uppercase sm:text-lg">
                Independent Collation
              </span>
              <span className="block truncate text-[11px] text-white/80 sm:text-xs">
                Public Election Results Portal
              </span>
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setDownloadOpen(true)}
            className="inline-flex min-h-9 shrink-0 items-center justify-center rounded border border-white/30 bg-white/10 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 sm:px-4 sm:text-sm"
          >
            Download App
          </button>
        </div>
      </header>
      <AndroidDownloadPanel open={downloadOpen} onClose={() => setDownloadOpen(false)} />
    </>
  );
}
