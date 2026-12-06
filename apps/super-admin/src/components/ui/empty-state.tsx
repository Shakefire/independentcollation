export function EmptyState({
  title = "No records found",
  message = "Records will appear here when available.",
}: {
  title?: string;
  message?: string;
}) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center gap-2 border border-line bg-white px-6 py-10 text-center">
      <p className="text-base font-semibold text-ink">{title}</p>
      <p className="max-w-md text-sm text-muted">{message}</p>
    </div>
  );
}
