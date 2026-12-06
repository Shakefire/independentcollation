export type AdminRole =
  | "State Admin"
  | "LGA Admin"
  | "Ward Supervisor"
  | "Polling Unit Officer";

export type PrivilegeId =
  | "users.view"
  | "users.create"
  | "users.edit"
  | "users.assign_jurisdiction"
  | "users.reset_password"
  | "users.activate"
  | "users.suspend"
  | "users.delete"
  | "results.view"
  | "results.view_evidence"
  | "results.download_evidence"
  | "results.edit"
  | "results.delete"
  | "results.view_history"
  | "elections.view"
  | "elections.monitor"
  | "elections.coverage"
  | "elections.stats"
  | "elections.party_performance"
  | "elections.export"
  | "reports.view"
  | "reports.party_performance"
  | "reports.geo_summaries"
  | "reports.export_pdf"
  | "reports.export_spreadsheet"
  | "field.view_officers"
  | "field.monitor_activity"
  | "field.missing_submissions"
  | "field.view_evidence";

export type PrivilegeGroup = {
  id: string;
  label: string;
  permissions: Array<{ id: PrivilegeId; label: string }>;
};

export const privilegeGroups: PrivilegeGroup[] = [
  {
    id: "users",
    label: "User management",
    permissions: [
      { id: "users.view", label: "View users within jurisdiction" },
      { id: "users.create", label: "Create lower-level users" },
      { id: "users.edit", label: "Edit lower-level user accounts" },
      { id: "users.assign_jurisdiction", label: "Assign user jurisdiction" },
      { id: "users.reset_password", label: "Reset lower-level passwords" },
      { id: "users.activate", label: "Activate or deactivate users" },
      { id: "users.suspend", label: "Suspend users" },
      { id: "users.delete", label: "Delete eligible lower-level accounts" },
    ],
  },
  {
    id: "results",
    label: "Results management",
    permissions: [
      { id: "results.view", label: "View submitted results" },
      { id: "results.view_evidence", label: "View evidence" },
      { id: "results.download_evidence", label: "Download evidence" },
      { id: "results.edit", label: "Edit submitted results" },
      { id: "results.delete", label: "Delete result submissions" },
      { id: "results.view_history", label: "View result change history" },
    ],
  },
  {
    id: "monitoring",
    label: "Election monitoring",
    permissions: [
      { id: "elections.view", label: "View election information" },
      { id: "elections.monitor", label: "Monitor submissions" },
      { id: "elections.coverage", label: "View reporting coverage" },
      { id: "elections.stats", label: "View election statistics" },
      { id: "elections.party_performance", label: "View party performance" },
      { id: "elections.export", label: "Export reports" },
    ],
  },
  {
    id: "reports",
    label: "Reporting and collation",
    permissions: [
      { id: "reports.view", label: "View reports" },
      { id: "reports.party_performance", label: "View party performance reports" },
      { id: "reports.geo_summaries", label: "View geographical summaries" },
      { id: "reports.export_pdf", label: "Export PDF reports" },
      { id: "reports.export_spreadsheet", label: "Export Excel/CSV" },
    ],
  },
  {
    id: "field",
    label: "Field operations",
    permissions: [
      { id: "field.view_officers", label: "View assigned officers" },
      { id: "field.monitor_activity", label: "Monitor officer activity" },
      { id: "field.missing_submissions", label: "View missing submissions" },
      { id: "field.view_evidence", label: "View submission evidence" },
    ],
  },
];

const eligibility: Record<AdminRole, PrivilegeId[]> = {
  "State Admin": privilegeGroups.flatMap((group) => group.permissions.map((item) => item.id)),
  "LGA Admin": privilegeGroups.flatMap((group) => group.permissions.map((item) => item.id)),
  "Ward Supervisor": [
    "users.view",
    "users.create",
    "users.edit",
    "users.reset_password",
    "users.activate",
    "results.view",
    "results.view_evidence",
    "results.download_evidence",
    "results.edit",
    "results.view_history",
    "elections.view",
    "elections.monitor",
    "elections.coverage",
    "elections.stats",
    "elections.party_performance",
    "reports.view",
    "reports.party_performance",
    "reports.geo_summaries",
    "reports.export_pdf",
    "reports.export_spreadsheet",
    "field.view_officers",
    "field.monitor_activity",
    "field.missing_submissions",
    "field.view_evidence",
  ],
  "Polling Unit Officer": [
    "results.view",
    "results.view_evidence",
    "elections.monitor",
    "field.view_evidence",
  ],
};

const defaults: Record<AdminRole, PrivilegeId[]> = {
  "State Admin": [
    "users.view",
    "users.create",
    "users.edit",
    "users.assign_jurisdiction",
    "users.reset_password",
    "users.activate",
    "users.suspend",
    "results.view",
    "results.view_evidence",
    "results.download_evidence",
    "results.view_history",
    "elections.view",
    "elections.monitor",
    "elections.coverage",
    "elections.stats",
    "elections.party_performance",
    "reports.view",
    "reports.party_performance",
    "reports.geo_summaries",
    "field.view_officers",
    "field.monitor_activity",
    "field.missing_submissions",
    "field.view_evidence",
  ],
  "LGA Admin": [
    "users.view",
    "users.create",
    "users.edit",
    "users.assign_jurisdiction",
    "users.reset_password",
    "users.activate",
    "results.view",
    "results.view_evidence",
    "results.download_evidence",
    "results.view_history",
    "elections.view",
    "elections.monitor",
    "elections.coverage",
    "elections.stats",
    "elections.party_performance",
    "reports.view",
    "reports.party_performance",
    "reports.geo_summaries",
    "field.view_officers",
    "field.monitor_activity",
    "field.missing_submissions",
    "field.view_evidence",
  ],
  "Ward Supervisor": [
    "users.view",
    "results.view",
    "results.view_evidence",
    "elections.view",
    "elections.monitor",
    "elections.coverage",
    "field.view_officers",
    "field.monitor_activity",
    "field.missing_submissions",
    "field.view_evidence",
  ],
  "Polling Unit Officer": [
    "results.view",
    "results.view_evidence",
    "elections.monitor",
    "field.view_evidence",
  ],
};

export function eligiblePrivileges(role: AdminRole) {
  return eligibility[role];
}

export function defaultPrivileges(role: AdminRole) {
  return [...defaults[role]];
}

export function privilegeLabel(id: PrivilegeId) {
  for (const group of privilegeGroups) {
    const match = group.permissions.find((item) => item.id === id);
    if (match) return match.label;
  }
  return id;
}

export function summarizePrivileges(ids: PrivilegeId[]) {
  if (ids.length === 0) return "None";
  const elevated = ids.filter((id) =>
    ["results.edit", "results.delete", "users.delete", "reports.export_pdf", "reports.export_spreadsheet"].includes(id),
  );
  if (elevated.length === 0) return `Standard (${ids.length})`;
  return `Elevated (${elevated.length}) · ${ids.length} total`;
}
