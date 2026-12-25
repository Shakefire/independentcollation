import { AppError } from "../../shared/errors";
import {
  expectedPollingUnitsForElection,
  loadCoverageConstraint,
} from "../publication/coverage-count";

type GeoScope = {
  level: string;
  regionId?: string;
  stateId?: string;
  lgaId?: string;
  wardId?: string;
  pollingUnitId?: string;
};

function locationFilters(location: GeoScope) {
  const where: string[] = [];
  const binds: unknown[] = [];
  if (location.level === "polling_unit" && location.pollingUnitId) {
    where.push("pu.id = ?");
    binds.push(location.pollingUnitId);
  } else if (location.level === "ward" && location.wardId) {
    where.push("w.id = ?");
    binds.push(location.wardId);
  } else if (location.level === "lga" && location.lgaId) {
    where.push("l.id = ?");
    binds.push(location.lgaId);
  } else if (location.level === "state" && location.stateId) {
    where.push("s.id = ?");
    binds.push(location.stateId);
  } else if (location.level === "region" && location.regionId) {
    where.push("s.region_id = ?");
    binds.push(location.regionId);
  }
  return { where, binds };
}

async function assertElectionContest(database: D1Database, electionId: string, contestId: string) {
  const row = await database
    .prepare(
      `SELECT e.id AS electionId, e.name AS electionName, e.status AS electionStatus,
              c.id AS contestId, c.name AS contestName
       FROM elections e
       JOIN election_contests c ON c.election_id = e.id
       WHERE e.id = ? AND c.id = ?`,
    )
    .bind(electionId, contestId)
    .first<{
      electionId: string;
      electionName: string;
      electionStatus: string;
      contestId: string;
      contestName: string;
    }>();
  if (!row) throw new AppError(404, "NOT_FOUND", "Election contest not found.");
  return row;
}

export async function collationSummary(database: D1Database, query: GeoScope & {
  electionId: string;
  contestId: string;
}) {
  const meta = await assertElectionContest(database, query.electionId, query.contestId);
  const { where, binds } = locationFilters(query);
  const geoWhere = where.length ? `AND ${where.join(" AND ")}` : "";

  const partyRows = await database
    .prepare(
      `SELECT pp.id AS partyId, pp.name AS partyName, pp.acronym AS partyAcronym,
              COALESCE(SUM(rpv.votes), 0) AS votes
       FROM result_submissions rs
       JOIN result_party_votes rpv ON rpv.submission_id = rs.id
       JOIN political_parties pp ON pp.id = rpv.party_id
       JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
       JOIN geo_wards w ON w.id = pu.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       JOIN geo_states s ON s.id = l.state_id
       WHERE rs.election_id = ? AND rs.contest_id = ?
         AND rs.status IN ('SUBMITTED', 'CORRECTED')
         ${geoWhere}
       GROUP BY pp.id
       ORDER BY votes DESC, pp.acronym COLLATE NOCASE ASC`,
    )
    .bind(query.electionId, query.contestId, ...binds)
    .all<{ partyId: string; partyName: string; partyAcronym: string; votes: number }>();

  const statsRow = await database
    .prepare(
      `SELECT COALESCE(SUM(rs.registered_voters), 0) AS registeredVoters,
              COALESCE(SUM(rs.accredited_voters), 0) AS accreditedVoters,
              COALESCE(SUM(rs.rejected_ballots), 0) AS rejectedBallots,
              COALESCE(SUM(rs.total_valid_votes), 0) AS totalValidVotes,
              COALESCE(SUM(rs.total_votes_cast), 0) AS totalVotesCast,
              COUNT(DISTINCT rs.polling_unit_id) AS submittedPollingUnits
       FROM result_submissions rs
       JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
       JOIN geo_wards w ON w.id = pu.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       JOIN geo_states s ON s.id = l.state_id
       WHERE rs.election_id = ? AND rs.contest_id = ?
         AND rs.status IN ('SUBMITTED', 'CORRECTED')
         ${geoWhere}`,
    )
    .bind(query.electionId, query.contestId, ...binds)
    .first<{
      registeredVoters: number;
      accreditedVoters: number;
      rejectedBallots: number;
      totalValidVotes: number;
      totalVotesCast: number;
      submittedPollingUnits: number;
    }>();

  let expected = (
    await expectedPollingUnitsForElection(database, query.electionId, query.contestId)
  ).expected;
  // Narrow expected PUs when a sub-national scope is selected.
  // Limited elections/contests only count polling units inside their coverage.
  if (query.level !== "national") {
    const { where, binds: scopeBinds } = locationFilters(query);
    const coverage = await loadCoverageConstraint(database, query.electionId, query.contestId);
    const scopeWhere = where.length ? `WHERE ${where.join(" AND ")}${coverage.sql}` : "";
    const scoped = await database
      .prepare(
        `SELECT COUNT(*) AS c
         FROM geo_polling_units pu
         JOIN geo_wards w ON w.id = pu.ward_id
         JOIN geo_lgas l ON l.id = w.lga_id
         JOIN geo_states s ON s.id = l.state_id
         ${scopeWhere}`,
      )
      .bind(...scopeBinds, ...coverage.binds)
      .first<{ c: number }>();
    expected = Number(scoped?.c ?? 0);
  }
  const submitted = Number(statsRow?.submittedPollingUnits ?? 0);
  const totalValid = Number(statsRow?.totalValidVotes ?? 0);
  const partyResults = (partyRows.results ?? []).map((row) => {
    const votes = Number(row.votes);
    return {
      partyId: row.partyId,
      partyName: row.partyName,
      partyAcronym: row.partyAcronym,
      votes,
      percentage: totalValid > 0 ? Math.round((votes / totalValid) * 1000) / 10 : 0,
    };
  });

  return {
    election: {
      id: meta.electionId,
      name: meta.electionName,
      status: meta.electionStatus,
    },
    contest: { id: meta.contestId, name: meta.contestName },
    location: {
      level: query.level,
      regionId: query.regionId ?? null,
      stateId: query.stateId ?? null,
      lgaId: query.lgaId ?? null,
      wardId: query.wardId ?? null,
      pollingUnitId: query.pollingUnitId ?? null,
    },
    partyResults,
    voterStatistics: {
      registeredVoters: Number(statsRow?.registeredVoters ?? 0),
      accreditedVoters: Number(statsRow?.accreditedVoters ?? 0),
      rejectedBallots: Number(statsRow?.rejectedBallots ?? 0),
      totalValidVotes: totalValid,
      totalVotesCast: Number(statsRow?.totalVotesCast ?? 0),
    },
    coverage: {
      expectedPollingUnits: expected,
      submittedPollingUnits: submitted,
      outstandingPollingUnits: Math.max(0, expected - submitted),
      coveragePercent: expected > 0 ? Math.round((submitted / expected) * 1000) / 10 : 0,
    },
  };
}

export async function collationOutstanding(
  database: D1Database,
  query: {
    electionId: string;
    contestId: string;
    stateId?: string;
    lgaId?: string;
    wardId?: string;
    page: number;
    pageSize: number;
  },
) {
  await assertElectionContest(database, query.electionId, query.contestId);
  const where = [
    "NOT EXISTS (\n      SELECT 1 FROM result_submissions rs\n      WHERE rs.polling_unit_id = pu.id\n        AND rs.election_id = ?\n        AND rs.contest_id = ?\n        AND rs.status IN ('SUBMITTED', 'CORRECTED')\n    )",
  ];
  const binds: unknown[] = [query.electionId, query.contestId];
  const coverage = await loadCoverageConstraint(database, query.electionId, query.contestId);
  if (coverage.sql) {
    where.push(coverage.sql.trim().replace(/^AND\s+/, ""));
    binds.push(...coverage.binds);
  }
  if (query.wardId) {
    where.push("w.id = ?");
    binds.push(query.wardId);
  } else if (query.lgaId) {
    where.push("l.id = ?");
    binds.push(query.lgaId);
  } else if (query.stateId) {
    where.push("s.id = ?");
    binds.push(query.stateId);
  }

  const countRow = await database
    .prepare(
      `SELECT COUNT(*) AS total
       FROM geo_polling_units pu
       JOIN geo_wards w ON w.id = pu.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       JOIN geo_states s ON s.id = l.state_id
       WHERE ${where.join(" AND ")}`,
    )
    .bind(...binds)
    .first<{ total: number }>();

  const offset = (query.page - 1) * query.pageSize;
  const rows = await database
    .prepare(
      `SELECT pu.id, pu.name, pu.code, w.id AS wardId, w.name AS wardName,
              l.id AS lgaId, l.name AS lgaName, s.id AS stateId, s.name AS stateName
       FROM geo_polling_units pu
       JOIN geo_wards w ON w.id = pu.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       JOIN geo_states s ON s.id = l.state_id
       WHERE ${where.join(" AND ")}
       ORDER BY s.name COLLATE NOCASE, l.name COLLATE NOCASE, w.name COLLATE NOCASE, pu.code
       LIMIT ? OFFSET ?`,
    )
    .bind(...binds, query.pageSize, offset)
    .all<{
      id: string;
      name: string;
      code: string;
      wardId: string;
      wardName: string;
      lgaId: string;
      lgaName: string;
      stateId: string;
      stateName: string;
    }>();

  return {
    total: Number(countRow?.total ?? 0),
    page: query.page,
    pageSize: query.pageSize,
    items: rows.results ?? [],
  };
}

/**
 * Child geography reporting breakdown for admin dashboards.
 * parentLevel=state → LGAs; lga → wards; ward → polling units.
 */
export async function collationBreakdown(
  database: D1Database,
  query: {
    electionId: string;
    contestId: string;
    parentLevel: "state" | "lga" | "ward";
    stateId?: string;
    lgaId?: string;
    wardId?: string;
    page: number;
    pageSize: number;
  },
) {
  await assertElectionContest(database, query.electionId, query.contestId);
  const coverage = await loadCoverageConstraint(database, query.electionId, query.contestId);

  if (query.parentLevel === "state") {
    if (!query.stateId) {
      throw new AppError(400, "STATE_REQUIRED", "stateId is required for state breakdown.");
    }
    const offset = (query.page - 1) * query.pageSize;
    const rows = await database
      .prepare(
        `SELECT l.id AS id, l.name AS name, l.code AS code,
                COUNT(pu.id) AS expected
         FROM geo_lgas l
         JOIN geo_wards w ON w.lga_id = l.id
         JOIN geo_polling_units pu ON pu.ward_id = w.id
         JOIN geo_states s ON s.id = l.state_id
         WHERE l.state_id = ?${coverage.sql}
         GROUP BY l.id
         ORDER BY l.name COLLATE NOCASE
         LIMIT ? OFFSET ?`,
      )
      .bind(query.stateId, ...coverage.binds, query.pageSize, offset)
      .all<{ id: string; name: string; code: string; expected: number }>();
    const countRow = await database
      .prepare(
        `SELECT COUNT(DISTINCT l.id) AS total
         FROM geo_lgas l
         JOIN geo_wards w ON w.lga_id = l.id
         JOIN geo_polling_units pu ON pu.ward_id = w.id
         JOIN geo_states s ON s.id = l.state_id
         WHERE l.state_id = ?${coverage.sql}`,
      )
      .bind(query.stateId, ...coverage.binds)
      .first<{ total: number }>();
    const submittedRows = await database
      .prepare(
        `SELECT w.lga_id AS id, COUNT(DISTINCT rs.polling_unit_id) AS submitted
         FROM result_submissions rs
         JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
         JOIN geo_wards w ON w.id = pu.ward_id
         JOIN geo_lgas l ON l.id = w.lga_id
         WHERE l.state_id = ?
           AND rs.election_id = ? AND rs.contest_id = ?
           AND rs.status IN ('SUBMITTED', 'CORRECTED')
         GROUP BY w.lga_id`,
      )
      .bind(query.stateId, query.electionId, query.contestId)
      .all<{ id: string; submitted: number }>();
    const subMap = new Map((submittedRows.results ?? []).map((r) => [r.id, Number(r.submitted)]));
    return mapBreakdown(
      query,
      Number(countRow?.total ?? 0),
      (rows.results ?? []).map((r) => ({ ...r, submitted: subMap.get(r.id) ?? 0 })),
    );
  }

  if (query.parentLevel === "lga") {
    if (!query.lgaId) {
      throw new AppError(400, "LGA_REQUIRED", "lgaId is required for LGA breakdown.");
    }
    const offset = (query.page - 1) * query.pageSize;
    const rows = await database
      .prepare(
        `SELECT w.id AS id, w.name AS name, w.code AS code,
                COUNT(pu.id) AS expected
         FROM geo_wards w
         JOIN geo_polling_units pu ON pu.ward_id = w.id
         JOIN geo_lgas l ON l.id = w.lga_id
         JOIN geo_states s ON s.id = l.state_id
         WHERE w.lga_id = ?${coverage.sql}
         GROUP BY w.id
         ORDER BY w.name COLLATE NOCASE
         LIMIT ? OFFSET ?`,
      )
      .bind(query.lgaId, ...coverage.binds, query.pageSize, offset)
      .all<{ id: string; name: string; code: string; expected: number }>();
    const countRow = await database
      .prepare(
        `SELECT COUNT(DISTINCT w.id) AS total
         FROM geo_wards w
         JOIN geo_polling_units pu ON pu.ward_id = w.id
         JOIN geo_lgas l ON l.id = w.lga_id
         JOIN geo_states s ON s.id = l.state_id
         WHERE w.lga_id = ?${coverage.sql}`,
      )
      .bind(query.lgaId, ...coverage.binds)
      .first<{ total: number }>();
    const submittedRows = await database
      .prepare(
        `SELECT pu.ward_id AS id, COUNT(DISTINCT rs.polling_unit_id) AS submitted
         FROM result_submissions rs
         JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
         JOIN geo_wards w ON w.id = pu.ward_id
         WHERE w.lga_id = ?
           AND rs.election_id = ? AND rs.contest_id = ?
           AND rs.status IN ('SUBMITTED', 'CORRECTED')
         GROUP BY pu.ward_id`,
      )
      .bind(query.lgaId, query.electionId, query.contestId)
      .all<{ id: string; submitted: number }>();
    const subMap = new Map((submittedRows.results ?? []).map((r) => [r.id, Number(r.submitted)]));
    return mapBreakdown(
      query,
      Number(countRow?.total ?? 0),
      (rows.results ?? []).map((r) => ({ ...r, submitted: subMap.get(r.id) ?? 0 })),
    );
  }

  // ward → polling units
  if (!query.wardId) {
    throw new AppError(400, "WARD_REQUIRED", "wardId is required for ward breakdown.");
  }
  const offset = (query.page - 1) * query.pageSize;
  const countRow = await database
    .prepare(
      `SELECT COUNT(*) AS total
       FROM geo_polling_units pu
       JOIN geo_wards w ON w.id = pu.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       JOIN geo_states s ON s.id = l.state_id
       WHERE pu.ward_id = ?${coverage.sql}`,
    )
    .bind(query.wardId, ...coverage.binds)
    .first<{ total: number }>();
  const rows = await database
    .prepare(
      `SELECT pu.id AS id, pu.name AS name, pu.code AS code,
              1 AS expected,
              (SELECT COUNT(*) FROM result_submissions rs
               WHERE rs.polling_unit_id = pu.id
                 AND rs.election_id = ? AND rs.contest_id = ?
                 AND rs.status IN ('SUBMITTED', 'CORRECTED')) AS submitted
       FROM geo_polling_units pu
       JOIN geo_wards w ON w.id = pu.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       JOIN geo_states s ON s.id = l.state_id
       WHERE pu.ward_id = ?${coverage.sql}
       ORDER BY pu.code COLLATE NOCASE, pu.name COLLATE NOCASE
       LIMIT ? OFFSET ?`,
    )
    .bind(query.electionId, query.contestId, query.wardId, ...coverage.binds, query.pageSize, offset)
    .all<{ id: string; name: string; code: string; expected: number; submitted: number }>();
  return mapBreakdown(query, Number(countRow?.total ?? 0), rows.results ?? []);
}

function mapBreakdown(
  query: { page: number; pageSize: number; parentLevel: string },
  total: number,
  rows: Array<{ id: string; name: string; code: string; expected: number; submitted: number }>,
) {
  return {
    parentLevel: query.parentLevel,
    total,
    page: query.page,
    pageSize: query.pageSize,
    items: rows.map((row) => {
      const expected = Number(row.expected ?? 0);
      const submitted = Math.min(Number(row.submitted ?? 0), expected || Number(row.submitted ?? 0));
      const outstanding = Math.max(0, expected - submitted);
      return {
        id: row.id,
        name: row.name,
        code: row.code,
        expectedPollingUnits: expected,
        submittedPollingUnits: submitted,
        outstandingPollingUnits: outstanding,
        coveragePercent: expected > 0 ? Math.round((submitted / expected) * 1000) / 10 : 0,
      };
    }),
  };
}
