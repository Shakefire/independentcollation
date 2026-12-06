import Link from "next/link";

export function AccessDenied({ href = "/dashboard" }: { href?: string }) {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-xl font-semibold">Access denied</h1>
      <p className="text-sm text-muted">You cannot access this page.</p>
      <Link
        href={href}
        className="inline-flex min-h-11 items-center rounded bg-pine px-4 text-sm font-semibold text-white hover:bg-[#183c2e]"
      >
        Go back
      </Link>
    </div>
  );
}
