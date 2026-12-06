const tones: Record<string, string> = {
  active: "bg-pine-soft text-pine",
  open: "bg-pine-soft text-pine",
  published: "bg-pine-soft text-pine",
  submitted: "bg-pine-soft text-pine",
  draft: "bg-[#f3f4f6] text-muted",
  inactive: "bg-[#f3f4f6] text-muted",
  unpublished: "bg-[#f3f4f6] text-muted",
  closed: "bg-[#f3f4f6] text-muted",
  withdrawn: "bg-[#fef3c7] text-warning",
  suspended: "bg-[#fef3c7] text-warning",
  edited: "bg-[#fef3c7] text-warning",
  corrected: "bg-[#fef3c7] text-warning",
  deleted: "bg-[#fee4e2] text-danger",
  verified: "bg-pine-soft text-pine",
  rejected: "bg-[#fee4e2] text-danger",
};

export function StatusBadge({ status }: { status: string }) {
  const key = status.toLowerCase();
  return (
    <span
      className={`inline-flex min-h-7 items-center rounded px-2 text-xs font-semibold uppercase tracking-wide ${
        tones[key] ?? "bg-[#f3f4f6] text-muted"
      }`}
    >
      {status}
    </span>
  );
}
