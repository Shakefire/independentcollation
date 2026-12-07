"use client";

import Link from "next/link";
import { useState } from "react";
import { SystemMark } from "@/components/brand/system-mark";
import { AndroidDownloadPanel } from "@/features/download/android-download-panel";

export function SiteHeader() {
  const [downloadOpen, setDownloadOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" className="inline-flex min-h-11 items-center gap-3">
            <SystemMark />
            <span className="font-serif text-lg tracking-tight text-ink uppercase sm:text-xl">
              Independent Collation
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setDownloadOpen(true)}
            className="inline-flex min-h-11 items-center justify-center rounded bg-pine px-4 text-sm font-semibold text-white hover:bg-[#183c2e]"
          >
            Download App
          </button>
        </div>
      </header>
      <AndroidDownloadPanel
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        autoStart
      />
    </>
  );
}
