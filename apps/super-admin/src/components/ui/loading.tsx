export function PageLoading({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex min-h-48 items-center justify-center" role="status" aria-live="polite">
      <div className="flex items-center gap-3 text-sm text-muted">
        <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-line border-t-pine" />
        {label}
      </div>
    </div>
  );
}

export function InlineLoading({ label = "Signing in..." }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
      {label}
    </span>
  );
}
