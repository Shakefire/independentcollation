/** Central semantic status labels for Super Admin UI. Never show raw enums alone. */

export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";

export type StatusVisual = {
  label: string;
  tone: StatusTone;
  className: string;
};

const toneClasses: Record<StatusTone, string> = {
  success: "bg-pine-soft text-pine",
  warning: "bg-[#fef3c7] text-warning",
  danger: "bg-[#fee4e2] text-danger",
  info: "bg-[#e8eef9] text-[#1d4ed8]",
  neutral: "bg-[#f3f4f6] text-muted",
};

const kindMap: Record<string, { label: string; tone: StatusTone }> = {
  draft: { label: "Draft", tone: "neutral" },
  pending: { label: "Pending", tone: "warning" },
  pending_sync: { label: "Waiting to sync", tone: "info" },
  waiting_to_sync: { label: "Waiting to sync", tone: "info" },
  syncing: { label: "Syncing", tone: "info" },
  submitting: { label: "Syncing", tone: "info" },
  processing: { label: "Processing", tone: "info" },
  verifying: { label: "Processing", tone: "info" },
  confirmed: { label: "Confirmed", tone: "success" },
  submitted: { label: "Submitted", tone: "success" },
  corrected: { label: "Corrected", tone: "warning" },
  published: { label: "Published", tone: "success" },
  active: { label: "Active", tone: "success" },
  open: { label: "Open", tone: "success" },
  inactive: { label: "Inactive", tone: "neutral" },
  closed: { label: "Closed", tone: "neutral" },
  unpublished: { label: "Unpublished", tone: "neutral" },
  failed: { label: "Failed", tone: "danger" },
  rejected: { label: "Rejected", tone: "danger" },
  suspended: { label: "Suspended", tone: "danger" },
  withdrawn: { label: "Withdrawn", tone: "danger" },
  deleted: { label: "Deleted", tone: "danger" },
  expired: { label: "Expired", tone: "neutral" },
  verified: { label: "Verified", tone: "success" },
  edited: { label: "Edited", tone: "warning" },
};

export function fromRawStatus(raw: string): StatusVisual {
  const key = raw.trim().toLowerCase().replace(/\s+/g, "_");
  const mapped = kindMap[key];
  if (!mapped) {
    return {
      label: raw.trim() || "Status",
      tone: "neutral",
      className: toneClasses.neutral,
    };
  }
  return {
    label: mapped.label,
    tone: mapped.tone,
    className: toneClasses[mapped.tone],
  };
}
