/**
 * Production API election simulation.
 * Creates clearly named SIM elections and submits through the real officer API.
 * Does not write result rows directly and does not touch the published Test Election.
 *
 * Usage: node scripts/aggressive-election-sim.mjs --target 100
 */
import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { promisify } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(here, "..");
const statePath = path.join(backendDir, "tmp-sim-state.json");
const reportPath = path.join(backendDir, "tmp-sim-report.json");
const API = "https://erms-api-production.hassankabeer8935.workers.dev";
const SIM_PASSWORD = "Sim9x2ab";
const PUBLISHED_TEST_ELECTION = "68163b2e-1b82-43a6-89d1-1e8b27555656";
const PUBLISHED_TEST_CONTEST = "120b8550-563e-4b49-a645-a6f822ae27b1";

const target = Number(process.argv.find((a, i) => process.argv[i - 1] === "--target") ?? 100);
const concurrency = Number(
  process.argv.find((a, i) => process.argv[i - 1] === "--concurrency") ?? 4,
);

function loadState() {
  if (!existsSync(statePath)) {
    return {
      elections: {},
      officers: {},
      accepted: [],
      attempted: 0,
      rejected: [],
      duplicates: 0,
      corrected: [],
      oracle: {},
      accounts: { state: [], lga: [], ward: [], officer: 0 },
    };
  }
  return JSON.parse(readFileSync(statePath, "utf8"));
}

function saveState(state) {
  writeFileSync(statePath, JSON.stringify(state));
}

async function api(method, urlPath, { token, body, raw = false } = {}) {
  const started = Date.now();
  const response = await fetch(`${API}${urlPath}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const ms = Date.now() - started;
  if (raw) {
    const bytes = Buffer.from(await response.arrayBuffer());
    return { status: response.status, ms, bytes, contentType: response.headers.get("content-type") };
  }
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text.slice(0, 400) };
  }
  return { status: response.status, ms, json };
}

function dataOf(result) {
  if (result.status >= 400) {
    const message = result.json?.error?.message ?? result.json?.message ?? JSON.stringify(result.json);
    const code = result.json?.error?.code ?? "HTTP_" + result.status;
    const error = new Error(`${code}: ${message}`);
    error.status = result.status;
    error.code = code;
    error.body = result.json;
    throw error;
  }
  return result.json?.data ?? result.json;
}

async function login(email, password) {
  const result = await api("POST", "/api/v1/auth/login", {
    body: { email, password },
  });
  const data = dataOf(result);
  return { token: data.accessToken, user: data.user, ms: result.ms };
}

async function d1(sql) {
  const { stdout } = await execFileAsync(
    "pnpm",
    ["exec", "wrangler", "d1", "execute", "erms-production-db", "--remote", "--json", "--command", sql],
    { cwd: backendDir, maxBuffer: 32 * 1024 * 1024, shell: true },
  );
  const parsed = JSON.parse(stdout);
  const set = Array.isArray(parsed) ? parsed[0] : parsed;
  return set.results ?? [];
}

function figure(puIndex, partyCount, pattern) {
  const registered = 120 + (puIndex % 40);
  const accredited = 70 + (puIndex % 30);
  const rejected = pattern === "zero" ? 0 : puIndex % 3;
  const issued = accredited;
  const votes = Array.from({ length: partyCount }, () => 0);
  const validPool = Math.max(0, accredited - rejected);
  if (pattern === "zero") {
    // explicit zeros
  } else if (pattern === "dominant") {
    votes[0] = validPool;
  } else if (pattern === "tie") {
    const half = Math.floor(validPool / 2);
    votes[0] = half;
    if (partyCount > 1) votes[1] = half;
  } else if (pattern === "narrow") {
    const lead = Math.max(0, validPool - 1);
    votes[0] = lead;
    if (partyCount > 1) votes[1] = validPool - lead;
  } else if (pattern === "regional") {
    const winner = puIndex % partyCount;
    votes[winner] = validPool;
  } else {
    let left = validPool;
    for (let i = 0; i < partyCount; i += 1) {
      const share = i === partyCount - 1 ? left : (left * ((i + puIndex) % 5 + 1)) / 15 | 0;
      votes[i] = Math.min(left, share);
      left -= votes[i];
    }
    votes[partyCount - 1] += left;
  }
  return {
    voterStatistics: {
      registeredVoters: registered,
      accreditedVoters: accredited,
      ballotPapersIssued: issued,
      unusedBallotPapers: 0,
      spoiltBallotPapers: 0,
      rejectedBallots: rejected,
    },
    votes,
  };
}

function patternFor(index) {
  return ["dominant", "close", "narrow", "tie", "zero", "regional", "spread", "spread", "dominant", "close"][
    index % 10
  ];
}

function addOracle(state, key, payload, parties) {
  if (!state.oracle[key]) {
    state.oracle[key] = {
      parties: {},
      registered: 0,
      accredited: 0,
      rejected: 0,
      valid: 0,
      cast: 0,
      accepted: 0,
    };
  }
  const bucket = state.oracle[key];
  bucket.accepted += 1;
  bucket.registered += payload.voterStatistics.registeredVoters;
  bucket.accredited += payload.voterStatistics.accreditedVoters;
  bucket.rejected += payload.voterStatistics.rejectedBallots;
  const valid = payload.partyVotes.reduce((sum, row) => sum + row.votes, 0);
  bucket.valid += valid;
  bucket.cast += valid + payload.voterStatistics.rejectedBallots;
  payload.partyVotes.forEach((row) => {
    bucket.parties[row.partyId] = (bucket.parties[row.partyId] ?? 0) + row.votes;
  });
  bucket.partyNames = Object.fromEntries(parties.map((p) => [p.id, p.acronym || p.name]));
}

async function pool(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return results;
}

async function main() {
  const seed = JSON.parse(readFileSync(path.join(backendDir, "tmp-prod-sa-seed.json"), "utf8"));
  const state = loadState();
  const report = {
    startedAt: new Date().toISOString(),
    target,
    testElectionBefore: null,
    testElectionAfter: null,
    timings: [],
  };

  const before = await api(
    "GET",
    `/api/v1/public/elections/${PUBLISHED_TEST_ELECTION}/contests/${PUBLISHED_TEST_CONTEST}/results?level=national`,
  );
  report.testElectionBefore = {
    status: before.status,
    ms: before.ms,
    partyResults: before.json?.data?.partyResults ?? before.json?.data?.parties ?? null,
    coverage: before.json?.data?.coverage ?? null,
  };

  const admin = await login(seed.email, seed.password);
  const partiesResult = await api("GET", "/api/v1/parties?page=1&pageSize=100", { token: admin.token });
  const parties = (dataOf(partiesResult).items ?? []).filter((p) => p.id);
  if (parties.length < 2) throw new Error("Need at least two parties already in production.");
  report.partyCountAvailable = parties.length;

  const states = await d1("SELECT id, name FROM geo_states ORDER BY name");
  const gombe = states.find((s) => String(s.name).toLowerCase() === "gombe");
  const bauchi = states.find((s) => String(s.name).toLowerCase() === "bauchi");
  if (!gombe || !bauchi) throw new Error("Gombe or Bauchi is missing from production geography.");

  const occupiedRows = await d1(
    "SELECT polling_unit_id AS id FROM users WHERE polling_unit_id IS NOT NULL",
  );
  const occupied = new Set(occupiedRows.map((r) => r.id).filter(Boolean));
  for (const officer of Object.values(state.officers)) occupied.add(officer.pollingUnitId);

  async function sampleState(stateId, limit) {
    return d1(
      `SELECT pu.id AS pollingUnitId, w.id AS wardId, l.id AS lgaId, s.id AS stateId, s.name AS stateName
       FROM geo_polling_units pu
       JOIN geo_wards w ON w.id = pu.ward_id
       JOIN geo_lgas l ON l.id = w.lga_id
       JOIN geo_states s ON s.id = l.state_id
       WHERE s.id = '${stateId}'
       ORDER BY pu.id
       LIMIT ${limit}`,
    );
  }

  const perState = Math.max(8, Math.ceil(target / states.length));
  let sampled = [];
  for (const row of states) {
    const rows = await sampleState(row.id, perState + 5);
    sampled.push(...rows.filter((r) => !occupied.has(r.pollingUnitId)));
  }
  const seen = new Set();
  sampled = sampled.filter((row) => {
    if (seen.has(row.pollingUnitId)) return false;
    seen.add(row.pollingUnitId);
    return true;
  });
  report.sampledPollingUnits = sampled.length;
  report.statesRepresented = new Set(sampled.map((r) => r.stateId)).size;

  const gombeUnits = sampled.filter((r) => r.stateId === gombe.id);
  const deviceUnit =
    sampled.find((r) => r.pollingUnitId === "pu-15-09-07-009") ??
    gombeUnits[0];
  if (!deviceUnit) throw new Error("No free Gombe polling unit for the device election.");

  function take(count, predicate = () => true) {
    const chosen = [];
    for (const row of sampled) {
      if (chosen.length >= count) break;
      if (!predicate(row)) continue;
      if (occupied.has(row.pollingUnitId)) continue;
      chosen.push(row);
      occupied.add(row.pollingUnitId);
    }
    return chosen;
  }

  const slice = (ids) => ids.map((p) => parties.find((x) => x.id === p.id) ?? p);

  async function ensureElection(key, body) {
    if (state.elections[key]?.id) return state.elections[key];
    const created = dataOf(
      await api("POST", "/api/v1/elections", { token: admin.token, body }),
    );
    if (created.id === PUBLISHED_TEST_ELECTION) {
      throw new Error("Refusing to use the published Test Election.");
    }
    const opened = dataOf(
      await api("POST", `/api/v1/elections/${created.id}/open`, { token: admin.token, body: {} }),
    );
    const record = {
      id: opened.id ?? created.id,
      name: body.name,
      contests: (opened.contests ?? created.contests).map((c) => ({
        id: c.id,
        name: c.name,
        partyIds: c.partyIds,
      })),
    };
    state.elections[key] = record;
    saveState(state);
    return record;
  }

  const two = parties.slice(0, 2);
  const three = parties.slice(0, 3);
  const five = parties.slice(0, 5);
  const ten = parties.slice(0, Math.min(10, parties.length));
  const fifteen = parties.slice(0, Math.min(15, parties.length));

  const deviceElection = await ensureElection("device", {
    name: "SIM 2026-12-12 Device Polling Unit",
    electionType: "Local Government Election",
    electionDate: "2026-12-20",
    description: "Synthetic device-only election. Not an official result.",
    coverageLevel: "polling_unit",
    coverage: [{ geoType: "polling_unit", geoId: deviceUnit.pollingUnitId }],
    contests: [
      {
        name: "Unit Delegate",
        position: "Unit Delegate",
        scopeLevel: "polling_unit",
        partyIds: two.map((p) => p.id),
      },
    ],
  });

  const wardUnit = gombeUnits.find((r) => r.pollingUnitId !== deviceUnit.pollingUnitId) ?? sampled[0];
  const wardElection = await ensureElection("ward", {
    name: "SIM 2026-12-12 Ward Councillor",
    electionType: "Local Government Election",
    electionDate: "2026-12-20",
    description: "Synthetic ward election. Not an official result.",
    coverageLevel: "ward",
    coverage: [{ geoType: "ward", geoId: wardUnit.wardId }],
    contests: [
      {
        name: "Councillor",
        position: "Councillor",
        scopeLevel: "ward",
        partyIds: fifteen.map((p) => p.id),
      },
    ],
  });

  const lgaElection = await ensureElection("lga", {
    name: "SIM 2026-12-12 LGA Chair",
    electionType: "Local Government Election",
    electionDate: "2026-12-20",
    description: "Synthetic local government election. Not an official result.",
    coverageLevel: "lga",
    coverage: [{ geoType: "lga", geoId: wardUnit.lgaId }],
    contests: [
      {
        name: "Chairman",
        position: "Chairman",
        scopeLevel: "lga",
        partyIds: three.map((p) => p.id),
      },
    ],
  });

  const govElection = await ensureElection("governorship", {
    name: "SIM 2026-12-12 Gombe Governorship",
    electionType: "Governorship Election",
    electionDate: "2026-12-20",
    description: "Synthetic governorship election. Not an official result.",
    coverageLevel: "state",
    coverage: [{ geoType: "state", geoId: gombe.id }],
    contests: [
      {
        name: "Governor",
        position: "Governor",
        scopeLevel: "state",
        partyIds: three.map((p) => p.id),
      },
    ],
  });

  const bauchiGov = await ensureElection("bauchi", {
    name: "SIM 2026-12-12 Bauchi Governorship",
    electionType: "Governorship Election",
    electionDate: "2026-12-20",
    description: "Synthetic Bauchi governorship election. Not an official result.",
    coverageLevel: "state",
    coverage: [{ geoType: "state", geoId: bauchi.id }],
    contests: [
      {
        name: "Governor",
        position: "Governor",
        scopeLevel: "state",
        partyIds: five.map((p) => p.id),
      },
    ],
  });

  const nass = await ensureElection("nass", {
    name: "SIM 2026-12-12 National Assembly",
    electionType: "National Assembly Election",
    electionDate: "2026-12-20",
    description: "Synthetic legislative election. Not an official result.",
    coverageLevel: "national",
    contests: [
      {
        name: "Senate Gombe",
        position: "Senator",
        constituency: "SIM Gombe Senatorial",
        scopeLevel: "constituency_label",
        partyIds: five.map((p) => p.id),
        coverage: [{ geoType: "state", geoId: gombe.id }],
      },
    ],
  });

  const assembly = await ensureElection("assembly", {
    name: "SIM 2026-12-12 State Assembly",
    electionType: "State Assembly Election",
    electionDate: "2026-12-20",
    description: "Synthetic state assembly election. Not an official result.",
    coverageLevel: "state",
    coverage: [{ geoType: "state", geoId: gombe.id }],
    contests: [
      {
        name: "State House of Assembly",
        position: "State House of Assembly",
        constituency: "SIM Gombe Constituency",
        scopeLevel: "constituency_label",
        partyIds: ten.map((p) => p.id),
      },
    ],
  });

  const multi = await ensureElection("multi", {
    name: "SIM 2026-12-12 Multi Contest",
    electionType: "Presidential Election",
    electionDate: "2026-12-20",
    description: "Synthetic multi-contest election. Not an official result.",
    coverageLevel: "national",
    contests: [
      {
        name: "President",
        position: "President",
        scopeLevel: "national",
        partyIds: ten.map((p) => p.id),
      },
      {
        name: "Senate Bauchi",
        position: "Senator",
        constituency: "SIM Bauchi Senatorial",
        scopeLevel: "constituency_label",
        partyIds: two.map((p) => p.id),
        coverage: [{ geoType: "state", geoId: bauchi.id }],
      },
    ],
  });

  const incomplete = await ensureElection("incomplete", {
    name: "SIM 2026-12-12 Incomplete Reporting",
    electionType: "Presidential Election",
    electionDate: "2026-12-20",
    description: "Synthetic low-reporting election. Not an official result.",
    coverageLevel: "national",
    contests: [
      {
        name: "President",
        position: "President",
        scopeLevel: "national",
        partyIds: fifteen.map((p) => p.id),
      },
    ],
  });

  const presidential = await ensureElection("presidential", {
    name: "SIM 2026-12-12 Presidential",
    electionType: "Presidential Election",
    electionDate: "2026-12-20",
    description: "Synthetic national election. Not an official result.",
    coverageLevel: "national",
    contests: [
      {
        name: "President",
        position: "President",
        scopeLevel: "national",
        partyIds: ten.map((p) => p.id),
      },
    ],
  });

  const correction = await ensureElection("correction", {
    name: "SIM 2026-12-12 Correction Cycle",
    electionType: "Local Government Election",
    electionDate: "2026-12-20",
    description: "Synthetic election for correction and publication. Not an official result.",
    coverageLevel: "ward",
    coverage: [{ geoType: "ward", geoId: wardUnit.wardId }],
    contests: [
      {
        name: "Councillor",
        position: "Councillor",
        scopeLevel: "ward",
        partyIds: two.map((p) => p.id),
      },
    ],
  });

  if (state.accounts.state.length === 0) {
    for (const [label, geo] of [
      ["Gombe", gombe],
      ["Bauchi", bauchi],
    ]) {
      const email = `sim-state-${label.toLowerCase()}@sim.erms.test`;
      try {
        const created = dataOf(
          await api("POST", "/api/v1/users", {
            token: admin.token,
            body: {
              fullName: `SIM TEST ${label} State Admin`,
              email,
              role: "STATE_ADMIN",
              stateId: geo.id,
            },
          }),
        );
        state.accounts.state.push({
          email,
          loginId: created.user.loginId,
          userId: created.user.id,
          stateId: geo.id,
        });
      } catch (error) {
        state.accounts.state.push({ email, error: error.code ?? error.message });
      }
    }
    saveState(state);
  }

  const already = new Set(state.accepted.map((row) => `${row.electionId}:${row.contestId}:${row.pollingUnitId}`));
  const plan = [];

  function planUnits(election, contestIndex, units, rate) {
    const contest = election.contests[contestIndex];
    const partyIds = contest.partyIds;
    const partyRows = partyIds.map((id) => parties.find((p) => p.id === id)).filter(Boolean);
    const keep = Math.max(1, Math.floor(units.length * rate));
    units.slice(0, keep).forEach((unit, index) => {
      const key = `${election.id}:${contest.id}:${unit.pollingUnitId}`;
      if (already.has(key)) return;
      plan.push({ election, contest, parties: partyRows, unit, index });
    });
  }

  const wardPus = sampled.filter((r) => r.wardId === wardUnit.wardId);
  const lgaPus = sampled.filter((r) => r.lgaId === wardUnit.lgaId);
  const gombeFree = sampled.filter((r) => r.stateId === gombe.id);
  const bauchiFree = sampled.filter((r) => r.stateId === bauchi.id);

  planUnits(wardElection, 0, wardPus, 1);
  planUnits(lgaElection, 0, lgaPus, 0.75);
  planUnits(govElection, 0, gombeFree, 0.9);
  planUnits(bauchiGov, 0, bauchiFree, 0.5);
  planUnits(nass, 0, gombeFree, 0.25);
  planUnits(assembly, 0, gombeFree, 0.5);
  planUnits(multi, 0, sampled, 0.1);
  planUnits(multi, 1, bauchiFree, 0.25);
  planUnits(incomplete, 0, sampled, 0.25);
  planUnits(presidential, 0, sampled, 1);
  planUnits(correction, 0, wardPus.slice(0, 3), 1);
  planUnits(deviceElection, 0, [deviceUnit], 0);

  const room = Math.max(0, target - state.accepted.length);
  const batch = plan.slice(0, room);
  report.plannedThisRun = batch.length;
  report.alreadyAccepted = state.accepted.length;

  const latencies = [];
  await pool(batch, concurrency, async (job) => {
    const email = `sim-${job.unit.pollingUnitId.replace(/[^a-z0-9]+/gi, "").slice(0, 24)}-${job.contest.id.slice(0, 8)}@sim.erms.test`;
    const officerKey = `${job.unit.pollingUnitId}`;
    let officer = state.officers[officerKey];
    try {
      if (!officer) {
        const fullName =
          state.accounts.officer < 2 ? "SIM TEST Ada North" : `SIM TEST Officer ${state.accounts.officer + 1}`;
        const created = dataOf(
          await api("POST", "/api/v1/users", {
            token: admin.token,
            body: {
              fullName,
              email,
              role: "POLLING_UNIT_OFFICER",
              pollingUnitId: job.unit.pollingUnitId,
            },
          }),
        );
        const temp = created.temporaryPassword;
        const first = await login(created.user.loginId ?? email, temp);
        await api("POST", "/api/v1/auth/change-password", {
          token: first.token,
          body: { currentPassword: temp, newPassword: SIM_PASSWORD },
        });
        const session = await login(created.user.loginId ?? email, SIM_PASSWORD);
        officer = {
          email,
          loginId: created.user.loginId,
          userId: created.user.id,
          fullName,
          pollingUnitId: job.unit.pollingUnitId,
          token: session.token,
        };
        state.officers[officerKey] = {
          email,
          loginId: officer.loginId,
          userId: officer.userId,
          fullName,
          pollingUnitId: job.unit.pollingUnitId,
        };
        state.accounts.officer += 1;
      } else if (!officer.token) {
        const session = await login(officer.loginId ?? officer.email, SIM_PASSWORD);
        officer = { ...officer, token: session.token };
      }

      const pattern = patternFor(job.index);
      const made = figure(job.index, job.parties.length, pattern === "close" ? "spread" : pattern);
      const partyVotes = job.parties.map((party, i) => ({
        partyId: party.id,
        votes: made.votes[i] ?? 0,
      }));
      const payload = {
        electionId: job.election.id,
        contestId: job.contest.id,
        idempotencyKey: `sim-${job.contest.id.slice(0, 8)}-${job.unit.pollingUnitId}`.slice(0, 120),
        voterStatistics: made.voterStatistics,
        partyVotes,
      };
      state.attempted += 1;
      const started = Date.now();
      const submitted = await api("POST", "/api/v1/results", {
        token: officer.token,
        body: payload,
      });
      latencies.push(Date.now() - started);
      if (submitted.status === 201 || submitted.status === 200) {
        const row = dataOf(submitted);
        state.accepted.push({
          id: row.id,
          reference: row.submissionReference,
          electionId: job.election.id,
          electionName: job.election.name,
          contestId: job.contest.id,
          pollingUnitId: job.unit.pollingUnitId,
          stateId: job.unit.stateId,
          pattern,
        });
        addOracle(state, `${job.election.id}:${job.contest.id}`, payload, job.parties);
      }
    } catch (error) {
      if (error.code === "RESULT_ALREADY_SUBMITTED" || error.code === "IDEMPOTENCY_KEY_REUSED") {
        state.duplicates += 1;
      } else {
        state.rejected.push({
          pollingUnitId: job.unit.pollingUnitId,
          election: job.election.name,
          code: error.code ?? "ERROR",
          message: String(error.message).slice(0, 240),
        });
      }
    }
    if ((state.accepted.length + state.rejected.length) % 25 === 0) saveState(state);
  });
  saveState(state);

  if (!state.edgeCasesDone && state.accepted[0]) {
    const sampleOfficer = Object.values(state.officers)[0];
    const session = sampleOfficer
      ? await login(sampleOfficer.loginId ?? sampleOfficer.email, SIM_PASSWORD)
      : null;
    const edge = [];
    if (session) {
      const contest = presidential.contests[0];
      const badPayloads = [
        {
          name: "missing-party",
          body: {
            electionId: presidential.id,
            contestId: contest.id,
            idempotencyKey: `sim-missing-${randomUUID()}`.slice(0, 40),
            voterStatistics: figure(1, 1, "zero").voterStatistics,
            partyVotes: [{ partyId: contest.partyIds[0], votes: 1 }],
          },
        },
        {
          name: "accredited-over-registered",
          body: {
            electionId: presidential.id,
            contestId: contest.id,
            idempotencyKey: `sim-over-${randomUUID()}`.slice(0, 40),
            voterStatistics: {
              registeredVoters: 1,
              accreditedVoters: 5,
              ballotPapersIssued: 1,
              unusedBallotPapers: 0,
              spoiltBallotPapers: 0,
              rejectedBallots: 0,
            },
            partyVotes: contest.partyIds.map((id) => ({ partyId: id, votes: 0 })),
          },
        },
      ];
      for (const item of badPayloads) {
        const result = await api("POST", "/api/v1/results", { token: session.token, body: item.body });
        edge.push({ name: item.name, status: result.status, code: result.json?.error?.code ?? null });
      }
      const first = state.accepted[0];
      const replayOfficer = state.officers[first.pollingUnitId];
      if (replayOfficer) {
        const replaySession = await login(replayOfficer.loginId, SIM_PASSWORD);
        const original = state.oracle[`${first.electionId}:${first.contestId}`];
        const replay = await api("POST", "/api/v1/results", {
          token: replaySession.token,
          body: {
            electionId: first.electionId,
            contestId: first.contestId,
            idempotencyKey: `sim-${first.contestId.slice(0, 8)}-${first.pollingUnitId}`.slice(0, 120),
            voterStatistics: {
              registeredVoters: 10,
              accreditedVoters: 1,
              ballotPapersIssued: 1,
              unusedBallotPapers: 0,
              spoiltBallotPapers: 0,
              rejectedBallots: 0,
            },
            partyVotes: Object.keys(original?.parties ?? {}).slice(0, 1).map((id) => ({
              partyId: id,
              votes: 1,
            })),
          },
        });
        edge.push({
          name: "conflicting-idempotency-or-duplicate",
          status: replay.status,
          code: replay.json?.error?.code ?? null,
        });
      }
    }
    state.edgeCasesDone = edge;
    saveState(state);
  }

  if (!state.corrected.length && state.elections.correction) {
    const rows = state.accepted.filter((row) => row.electionId === correction.id);
    if (rows[0]) {
      const contest = correction.contests[0];
      const correctedVotes = contest.partyIds.map((id, index) => ({
        partyId: id,
        votes: index === 0 ? 4 : 1,
      }));
      try {
        const corrected = dataOf(
          await api("POST", `/api/v1/results/${rows[0].id}/correct`, {
            token: admin.token,
            body: {
              reason: "SIM test correction of a synthetic result only.",
              voterStatistics: {
                registeredVoters: 20,
                accreditedVoters: 10,
                ballotPapersIssued: 10,
                unusedBallotPapers: 0,
                spoiltBallotPapers: 0,
                rejectedBallots: 1,
              },
              partyVotes: correctedVotes,
            },
          }),
        );
        state.corrected.push({ id: corrected.id, status: corrected.status, version: corrected.version });
        saveState(state);
      } catch (error) {
        state.corrected.push({ error: error.code ?? error.message });
        saveState(state);
      }
    }
  }

  const comparisons = [];
  for (const election of Object.values(state.elections)) {
    for (const contest of election.contests) {
      const key = `${election.id}:${contest.id}`;
      const expected = state.oracle[key];
      if (!expected) continue;
      const summary = await api(
        "GET",
        `/api/v1/collation/summary?electionId=${election.id}&contestId=${contest.id}&level=national`,
        { token: admin.token },
      );
      const actual = summary.status < 400 ? dataOf(summary) : { error: summary.json };
      const actualParties = {};
      for (const row of actual.partyResults ?? []) {
        actualParties[row.partyId] = row.votes ?? row.totalVotes ?? row.total;
      }
      const mismatches = [];
      for (const [partyId, votes] of Object.entries(expected.parties)) {
        if (Number(actualParties[partyId] ?? 0) !== votes) {
          mismatches.push({ partyId, expected: votes, actual: Number(actualParties[partyId] ?? 0) });
        }
      }
      if ((actual.voterStatistics?.totalValidVotes ?? null) !== expected.valid && !state.corrected.length) {
        mismatches.push({
          field: "totalValidVotes",
          expected: expected.valid,
          actual: actual.voterStatistics?.totalValidVotes ?? null,
        });
      }
      comparisons.push({
        election: election.name,
        contest: contest.name,
        expectedAccepted: expected.accepted,
        actualSubmitted: actual.coverage?.submittedPollingUnits ?? null,
        expectedUnits: actual.coverage?.expectedPollingUnits ?? null,
        outstanding: actual.coverage?.outstandingPollingUnits ?? null,
        coveragePercent: actual.coverage?.coveragePercent ?? null,
        mismatches,
        ms: summary.ms,
      });
    }
  }

  const exports = {};
  const small = state.elections.ward;
  if (small) {
    for (const format of ["csv", "xlsx", "pdf"]) {
      const file = await api(
        "GET",
        `/api/v1/exports/results?electionId=${small.id}&format=${format}&limit=500`,
        { token: admin.token, raw: true },
      );
      exports[format] = {
        status: file.status,
        bytes: file.bytes?.length ?? 0,
        contentType: file.contentType,
        ms: file.ms,
      };
    }
  }

  let publication = state.publication ?? null;
  if (!publication && correction && state.accepted.some((row) => row.electionId === correction.id)) {
    try {
      const published = dataOf(
        await api("POST", "/api/v1/publications", {
          token: admin.token,
          body: {
            electionId: correction.id,
            contestId: correction.contests[0].id,
            includeReportingProgress: true,
            includePublicEvidence: false,
          },
        }),
      );
      const publicList = await api("GET", "/api/v1/public/elections");
      const visible = JSON.stringify(publicList.json).includes(correction.id);
      const withdrawn = dataOf(
        await api("POST", `/api/v1/publications/${published.id}/withdraw`, {
          token: admin.token,
          body: { reason: "SIM test withdraw. This was not an official result." },
        }),
      );
      const publicAfter = await api("GET", "/api/v1/public/elections");
      publication = {
        publishedId: published.id,
        visibleWhilePublished: visible,
        withdrawnStatus: withdrawn.status,
        visibleAfterWithdraw: JSON.stringify(publicAfter.json).includes(correction.id),
      };
      state.publication = publication;
      saveState(state);
    } catch (error) {
      publication = { error: error.code ?? error.message };
      state.publication = publication;
      saveState(state);
    }
  }

  const after = await api(
    "GET",
    `/api/v1/public/elections/${PUBLISHED_TEST_ELECTION}/contests/${PUBLISHED_TEST_CONTEST}/results?level=national`,
  );
  report.testElectionAfter = {
    status: after.status,
    ms: after.ms,
    partyResults: after.json?.data?.partyResults ?? null,
    coverage: after.json?.data?.coverage ?? null,
  };
  report.accepted = state.accepted.length;
  report.attempted = state.attempted;
  report.rejected = state.rejected.length;
  report.duplicates = state.duplicates;
  report.corrected = state.corrected;
  report.edge = state.edgeCasesDone ?? [];
  report.comparisons = comparisons;
  report.exports = exports;
  report.publication = publication;
  report.elections = Object.fromEntries(
    Object.entries(state.elections).map(([key, value]) => [key, { id: value.id, name: value.name, contests: value.contests.length }]),
  );
  report.accounts = state.accounts;
  report.deviceElection = {
    id: deviceElection.id,
    pollingUnitId: deviceUnit.pollingUnitId,
    contestId: deviceElection.contests[0].id,
  };
  report.latency = summarize(latencies);
  report.statesInAccepted = new Set(state.accepted.map((row) => row.stateId)).size;
  report.finishedAt = new Date().toISOString();
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({
    accepted: report.accepted,
    attempted: report.attempted,
    rejected: report.rejected,
    duplicates: report.duplicates,
    plannedThisRun: report.plannedThisRun,
    statesRepresented: report.statesRepresented,
    latency: report.latency,
    publication: report.publication,
    mismatchContests: comparisons.filter((row) => row.mismatches.length > 0).map((row) => row.election),
  }));
}

function summarize(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
  return {
    count: sorted.length,
    min: sorted[0],
    p50: at(0.5),
    p95: at(0.95),
    max: sorted[sorted.length - 1],
  };
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
