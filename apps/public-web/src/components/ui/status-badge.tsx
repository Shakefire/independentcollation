export function StatusBadge({
  label,
  tone = "published",
}: {
  label: string;
  tone?: "published" | "muted" | "warning";
}) {
  const classes =
    tone === "published"
      ? "bg-pine-soft text-pine"
      : tone === "warning"
        ? "bg-amber-50 text-amber-900"
        : "bg-stone-100 text-muted";

  return (
    <span className={`inline-flex min-h-8 items-center rounded px-2.5 text-xs font-semibold tracking-wide ${classes}`}>
      {label}
    </span>
  );
}
