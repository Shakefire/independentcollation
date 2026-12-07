import { fromRawStatus } from "@/lib/status-tokens";

export function StatusBadge({
  label,
  tone,
}: {
  label: string;
  tone?: "published" | "muted" | "warning";
}) {
  const visual = fromRawStatus(label);
  const className =
    tone === "published"
      ? "bg-pine-soft text-pine"
      : tone === "warning"
        ? "bg-amber-50 text-amber-900"
        : tone === "muted"
          ? "bg-stone-100 text-muted"
          : visual.className;

  return (
    <span
      className={`inline-flex min-h-8 items-center rounded px-2.5 text-xs font-semibold tracking-wide ${className}`}
      title={visual.label}
    >
      {visual.label}
    </span>
  );
}
