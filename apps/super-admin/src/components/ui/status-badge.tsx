import { fromRawStatus } from "@/lib/status-tokens";

/** Status chip with label + colour (never colour alone). */
export function StatusBadge({ status }: { status: string }) {
  const visual = fromRawStatus(status);
  return (
    <span
      className={`inline-flex min-h-7 items-center rounded px-2 text-xs font-semibold tracking-wide ${visual.className}`}
      title={visual.label}
    >
      {visual.label}
    </span>
  );
}
