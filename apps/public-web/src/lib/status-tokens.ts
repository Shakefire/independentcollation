/** Central semantic status labels for Public Results UI. */

export type StatusTone = "published" | "muted" | "warning" | "danger";

export type StatusVisual = {
  label: string;
  tone: StatusTone;
  className: string;
};

const toneClasses: Record<StatusTone, string> = {
  published: "bg-pine-soft text-pine",
  muted: "bg-stone-100 text-muted",
  warning: "bg-amber-50 text-amber-900",
  danger: "bg-[#fee4e2] text-danger",
};

export function fromRawStatus(raw: string): StatusVisual {
  const key = raw.trim().toLowerCase().replace(/\s+/g, "_");
  switch (key) {
    case "published":
    case "submitted":
    case "confirmed":
    case "open":
    case "active":
    case "verified":
      return { label: humanize(raw, "Published"), tone: "published", className: toneClasses.published };
    case "pending":
    case "processing":
    case "corrected":
    case "withdrawn":
    case "suspended":
      return { label: humanize(raw, "Pending"), tone: "warning", className: toneClasses.warning };
    case "failed":
    case "rejected":
    case "deleted":
      return { label: humanize(raw, "Unavailable"), tone: "danger", className: toneClasses.danger };
    default:
      return { label: humanize(raw, "Status"), tone: "muted", className: toneClasses.muted };
  }
}

function humanize(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  return trimmed
    .toLowerCase()
    .split(/[_\s]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
