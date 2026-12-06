export function LoadingBlock({ label = "Loading published results…" }: { label?: string }) {
  return (
    <div className="animate-pulse space-y-4 p-6" role="status" aria-live="polite">
      <div className="h-7 w-48 rounded bg-stone-100" />
      <div className="h-4 w-full max-w-md rounded bg-stone-100" />
      <div className="h-40 rounded border border-line bg-surface" />
      <p className="text-sm text-muted">{label}</p>
    </div>
  );
}
