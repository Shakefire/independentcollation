import Link from "next/link";

export function SessionExpired() {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-xl font-semibold">Session expired</h1>
      <p className="text-sm text-muted">Sign in again to continue.</p>
      <Link
        href="/login"
        className="inline-flex min-h-11 items-center rounded bg-pine px-4 text-sm font-semibold text-white hover:bg-[#183c2e]"
      >
        Sign in
      </Link>
    </div>
  );
}
