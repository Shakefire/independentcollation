import type {
  ExportableRole,
  Role,
  UserExportFilter,
  UserExportPreviewRow,
  UserExportScope,
  UserExportStats,
} from "@election/api-contracts";
import { AppError } from "../../shared/errors";

export type ExportUserRow = UserExportPreviewRow & {
  passwordHash?: never;
};

const roleLabels: Record<string, string> = {
  STATE_ADMIN: "State Admin",
  LGA_ADMIN: "LGA Admin",
  WARD_SUPERVISOR: "Ward Supervisor",
  POLLING_UNIT_OFFICER: "Polling Unit Officer",
  SUPER_ADMIN: "Super Admin",
};

export function defaultRolesForScope(scope: UserExportScope): ExportableRole[] {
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

export function normalizeRoles(
  scope: UserExportScope,
  roles: ExportableRole[] | "all" | undefined,
): ExportableRole[] {
  const allowed = defaultRolesForScope(scope);
  if (!roles || roles === "all") return allowed;
  const filtered = roles.filter((role) => allowed.includes(role));
  if (filtered.length === 0) {
    throw new AppError(400, "VALIDATION", "Select at least one eligible role for this export scope.");
  }
  return filtered;
}

export async function validateGeography(
  database: D1Database,
  filter: Pick<UserExportFilter, "scope" | "stateId" | "lgaId" | "wardId" | "pollingUnitId">,
): Promise<string> {
  const scope = filter.scope;
  if (scope === "all") return "National";

  if (!filter.stateId) {
    throw new AppError(400, "VALIDATION", "Select a valid state.");
  }
  const state = await database
    .prepare("SELECT id, name FROM geo_states WHERE id = ?")
    .bind(filter.stateId)
    .first<{ id: string; name: string }>();
  if (!state) throw new AppError(400, "VALIDATION", "Select a valid state.");

  if (scope === "state") return `${state.name} State`;

  if (!filter.lgaId) throw new AppError(400, "VALIDATION", "Select a valid LGA.");
  const lga = await database
    .prepare("SELECT id, name, state_id FROM geo_lgas WHERE id = ?")
    .bind(filter.lgaId)
    .first<{ id: string; name: string; state_id: string }>();
  if (!lga || lga.state_id !== state.id) {
    throw new AppError(400, "VALIDATION", "Select a valid LGA for the selected state.");
  }
  if (scope === "lga") return `${lga.name} LGA, ${state.name} State`;

  if (!filter.wardId) throw new AppError(400, "VALIDATION", "Select a valid ward.");
  const ward = await database
    .prepare("SELECT id, name, lga_id FROM geo_wards WHERE id = ?")
    .bind(filter.wardId)
    .first<{ id: string; name: string; lga_id: string }>();
  if (!ward || ward.lga_id !== lga.id) {
    throw new AppError(400, "VALIDATION", "Select a valid ward for the selected LGA.");
  }
  if (scope === "ward") return `${ward.name}, ${lga.name} LGA, ${state.name} State`;

  if (!filter.pollingUnitId) {
    throw new AppError(400, "VALIDATION", "Select a valid polling unit.");
  }
  const unit = await database
    .prepare("SELECT id, name, ward_id FROM geo_polling_units WHERE id = ?")
    .bind(filter.pollingUnitId)
    .first<{ id: string; name: string; ward_id: string }>();
  if (!unit || unit.ward_id !== ward.id) {
    throw new AppError(400, "VALIDATION", "Select a valid polling unit for the selected ward.");
  }
  return `${unit.name}, ${ward.name}, ${lga.name} LGA, ${state.name} State`;
}

type QueryParts = {
  whereSql: string;
  binds: unknown[];
};

function buildWhere(filter: UserExportFilter, roles: ExportableRole[]): QueryParts {
  const clauses: string[] = ["ur.role != 'SUPER_ADMIN'"];
  const binds: unknown[] = [];

  clauses.push(`ur.role IN (${roles.map(() => "?").join(", ")})`);
  binds.push(...roles);

  const status = filter.accountStatus ?? "all";
  if (status !== "all") {
    clauses.push("u.account_status = ?");
    binds.push(status);
  }

  switch (filter.scope) {
    case "all":
      break;
    case "state":
      clauses.push("u.state_id = ?");
      binds.push(filter.stateId);
      break;
    case "lga":
      clauses.push("u.lga_id = ?");
      binds.push(filter.lgaId);
      break;
    case "ward":
      clauses.push("u.ward_id = ?");
      binds.push(filter.wardId);
      break;
    case "polling_unit":
      clauses.push("u.polling_unit_id = ?");
      binds.push(filter.pollingUnitId);
      break;
  }

  const search = filter.search?.trim();
  if (search) {
    clauses.push(
      "(LOWER(u.full_name) LIKE ? OR LOWER(COALESCE(u.email, '')) LIKE ? OR LOWER(COALESCE(u.login_id, '')) LIKE ? OR COALESCE(u.phone, '') LIKE ?)",
    );
    const needle = `%${search.toLowerCase()}%`;
    binds.push(needle, needle, needle, `%${search}%`);
  }

  return { whereSql: clauses.join(" AND "), binds };
}

const selectSql = `
SELECT
  u.id,
  u.login_id AS loginId,
  u.full_name AS fullName,
  u.email,
  u.phone,
  ur.role AS role,
  s.name AS stateName,
  l.name AS lgaName,
  w.name AS wardName,
  p.name AS pollingUnitName,
  u.account_status AS accountStatus,
  u.created_at AS createdAt,
  u.last_login_at AS lastLoginAt
FROM users u
INNER JOIN user_roles ur ON ur.user_id = u.id
LEFT JOIN geo_states s ON s.id = u.state_id
LEFT JOIN geo_lgas l ON l.id = u.lga_id
LEFT JOIN geo_wards w ON w.id = u.ward_id
LEFT JOIN geo_polling_units p ON p.id = u.polling_unit_id
`;

export async function countExportUsers(
  database: D1Database,
  filter: UserExportFilter,
): Promise<number> {
  const roles = normalizeRoles(filter.scope, filter.roles);
  const { whereSql, binds } = buildWhere(filter, roles);
  const row = await database
    .prepare(
      `SELECT COUNT(DISTINCT u.id) AS total
       FROM users u
       INNER JOIN user_roles ur ON ur.user_id = u.id
       WHERE ${whereSql}`,
    )
    .bind(...binds)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

export async function listExportUsers(
  database: D1Database,
  filter: UserExportFilter,
): Promise<{ total: number; rows: ExportUserRow[] }> {
  const roles = normalizeRoles(filter.scope, filter.roles);
  await validateGeography(database, filter);
  const { whereSql, binds } = buildWhere(filter, roles);
  const page = Math.max(1, filter.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filter.pageSize ?? 20));
  const offset = (page - 1) * pageSize;

  const totalRow = await database
    .prepare(
      `SELECT COUNT(DISTINCT u.id) AS total
       FROM users u
       INNER JOIN user_roles ur ON ur.user_id = u.id
       WHERE ${whereSql}`,
    )
    .bind(...binds)
    .first<{ total: number }>();

  const result = await database
    .prepare(
      `${selectSql}
       WHERE ${whereSql}
       GROUP BY u.id
       ORDER BY u.full_name COLLATE NOCASE ASC, u.id ASC
       LIMIT ? OFFSET ?`,
    )
    .bind(...binds, pageSize, offset)
    .all<ExportUserRow>();

  return {
    total: totalRow?.total ?? 0,
    rows: (result.results ?? []).map((row) => ({
      ...row,
      role: row.role as Role,
      accountStatus: row.accountStatus as ExportUserRow["accountStatus"],
    })),
  };
}

export async function listAllExportUsers(
  database: D1Database,
  filter: UserExportFilter,
): Promise<ExportUserRow[]> {
  const roles = normalizeRoles(filter.scope, filter.roles);
  await validateGeography(database, filter);
  const { whereSql, binds } = buildWhere({ ...filter, search: undefined }, roles);
  const result = await database
    .prepare(
      `${selectSql}
       WHERE ${whereSql}
       GROUP BY u.id
       ORDER BY u.full_name COLLATE NOCASE ASC, u.id ASC`,
    )
    .bind(...binds)
    .all<ExportUserRow>();
  return (result.results ?? []).map((row) => ({
    ...row,
    role: row.role as Role,
    accountStatus: row.accountStatus as ExportUserRow["accountStatus"],
  }));
}

export async function getUserExportStats(database: D1Database): Promise<UserExportStats> {
  const stats = await database
    .prepare(
      `SELECT
         COUNT(DISTINCT u.id) AS totalUsers,
         COUNT(DISTINCT CASE WHEN u.account_status = 'active' THEN u.id END) AS activeUsers,
         COUNT(DISTINCT CASE WHEN u.account_status IN ('inactive', 'suspended') THEN u.id END) AS inactiveUsers
       FROM users u
       INNER JOIN user_roles ur ON ur.user_id = u.id
       WHERE ur.role != 'SUPER_ADMIN'`,
    )
    .first<{ totalUsers: number; activeUsers: number; inactiveUsers: number }>();

  return {
    totalUsers: stats?.totalUsers ?? 0,
    activeUsers: stats?.activeUsers ?? 0,
    inactiveUsers: stats?.inactiveUsers ?? 0,
  };
}

export function roleDisplayName(role: string): string {
  return roleLabels[role] ?? role;
}
