import type { ExportableRole, UserExportScope } from "@election/api-contracts";

export const scopeOptions: Array<{ value: UserExportScope; label: string }> = [
  { value: "all", label: "All Users" },
  { value: "state", label: "By State" },
  { value: "lga", label: "By LGA" },
  { value: "ward", label: "By Ward" },
  { value: "polling_unit", label: "By Polling Unit" },
];

export const roleOptions: Array<{ value: ExportableRole; label: string }> = [
  { value: "STATE_ADMIN", label: "State Admins" },
  { value: "LGA_ADMIN", label: "LGA Admins" },
  { value: "WARD_SUPERVISOR", label: "Ward Supervisors" },
  { value: "POLLING_UNIT_OFFICER", label: "Polling Unit Officers" },
];

export function defaultRoles(scope: UserExportScope): ExportableRole[] {
  switch (scope) {
    case "all":
    case "state":
      return ["STATE_ADMIN", "LGA_ADMIN", "WARD_SUPERVISOR", "POLLING_UNIT_OFFICER"];
    case "lga":
      return ["LGA_ADMIN", "WARD_SUPERVISOR", "POLLING_UNIT_OFFICER"];
    case "ward":
      return ["WARD_SUPERVISOR", "POLLING_UNIT_OFFICER"];
    case "polling_unit":
      return ["POLLING_UNIT_OFFICER"];
  }
}

export function scopeLabel(scope: UserExportScope): string {
  return scopeOptions.find((item) => item.value === scope)?.label ?? scope;
}
