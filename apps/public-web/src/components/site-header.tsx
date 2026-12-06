import Link from "next/link";
import { SystemMark } from "@/components/brand/system-mark";
import { SearchIcon } from "@/components/icons/lucide-public";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
      <nav
        className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6"
        aria-label="Public results"
      >
        <Link href="/" className="inline-flex min-h-11 items-center gap-3">
          <SystemMark />
          <span className="font-serif text-lg tracking-tight text-ink">
            Election Results Portal
          </span>
        </Link>
        <Link
          href="/search"
          className="inline-flex min-h-11 items-center gap-2 rounded border border-line px-3 text-sm font-medium text-ink hover:border-pine hover:text-pine"
        >
          <SearchIcon size={16} />
          <span className="hidden sm:inline">Search results</span>
          <span className="sm:hidden">Search</span>
        </Link>
      </nav>
    </header>
  );
}
