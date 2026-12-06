import type { AccountStatus, ManagedRole } from "@election/api-contracts";

export const managedRoleLabels: Record<ManagedRole, string> = {
  STATE_ADMIN: "State Admin",
  LGA_ADMIN: "LGA Admin",
  WARD_SUPERVISOR: "Ward Supervisor",
  POLLING_UNIT_OFFICER: "Polling Unit Officer",
};

export const managedRoleOptions = (Object.keys(managedRoleLabels) as ManagedRole[]).map(
  (value) => ({ value, label: managedRoleLabels[value] }),
);

export function labelForRole(role: ManagedRole | string): string {
  return managedRoleLabels[role as ManagedRole] ?? role;
}

export function roleFromLabel(label: string): ManagedRole | null {
  const entry = Object.entries(managedRoleLabels).find(([, v]) => v === label);
  return (entry?.[0] as ManagedRole | undefined) ?? null;
}

export const accountStatusLabels: Record<AccountStatus, string> = {
  active: "Active",
  inactive: "Inactive",
  suspended: "Suspended",
  deleted: "Deleted",
};

export function jurisdictionLabel(user: {
  stateName?: string | null;
  lgaName?: string | null;
  wardName?: string | null;
  pollingUnitName?: string | null;
}): string {
  return (
    [user.stateName, user.lgaName, user.wardName, user.pollingUnitName]
      .filter(Boolean)
      .join(" · ") || "—"
  );
}
