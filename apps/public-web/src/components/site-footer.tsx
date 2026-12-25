import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="min-w-0">
          <p className="font-medium text-ink">
            Independent Collation{" "}
            <span className="font-normal text-muted">· Public Election Results Portal</span>
          </p>
          <p className="mt-0.5 text-xs text-muted">
            Displays officially published election results and polling-unit coverage.
          </p>
        </div>
        <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-4 text-xs font-medium">
          <Link href="/" className="text-pine hover:underline">
            Election Results
          </Link>
          <Link href="/search" className="text-pine hover:underline">
            Search Locations
          </Link>
        </nav>
      </div>
    </footer>
  );
}
