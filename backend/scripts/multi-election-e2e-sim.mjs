/**
 * Comprehensive Multi-Election, Multi-State Results Simulation & End-to-End Verification.
 *
 * Uses the real production Worker API, D1 database, R2 evidence bucket, Cloudflare Queue
 * verification pipeline, collation services, and publication workflow.
 *
 * Strictly preserves the original published Test Election (68163b2e-1b82-43a6-89d1-1e8b27555656).
 * All synthetic elections and accounts are unmistakably labelled as synthetic test data.
 *
 * Usage: node scripts/multi-election-e2e-sim.mjs
 */
import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(here, "..");
const statePath = path.join(backendDir, "tmp-multi-sim-state.json");
const reportPath = path.join(backendDir, "tmp-multi-sim-report.json");

const API = "https://erms-api-production.hassankabeer8935.workers.dev";
const SIM_PASSWORD = "Sim26!9x";
const PUBLISHED_TEST_ELECTION = "68163b2e-1b82-43a6-89d1-1e8b27555656";
const PUBLISHED_TEST_CONTEST = "120b8550-563e-4b49-a645-a6f822ae27b1";
const RUN_TAG = "2026-12-25";

// 10 diverse states covering all 6 geopolitical zones of Nigeria
const TARGET_STATES = [
  "FCT",
  "Benue",
  "Gombe",
  "Bauchi",
  "Kano",
  "Kaduna",
  "Enugu",
  "Rivers",
  "Lagos",
  "Oyo",
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function sha256Hex(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

// Valid minimal synthetic media payloads passing magic-byte sniffing & SHA-256 verification
function makeSyntheticJpeg(label) {
  // Valid minimal 1x1 JPEG + comment marker with synthetic tag
  const comment = Buffer.from(`SYNTHETIC TEST EC8A ${label}`, "utf8");
  const comLen = comment.length + 2;
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]),
    Buffer.from([0xff, 0xfe, (comLen >> 8) & 0xff, comLen & 0xff]),
    comment,
    Buffer.from([0xff, 0xdb, 0x00, 0x43, 0x00]),
    Buffer.alloc(64, 16),
    Buffer.from([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00]),
    Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0xff, 0xd9]),
  ]);
}

function makeSyntheticMp4(label) {
  // Valid ISO BMFF MP4 ftyp header + free box containing synthetic tag
  const ftyp = Buffer.from([
    0x00, 0x00, 0x00, 0x18,
    0x66, 0x74, 0x79, 0x70, // 'ftyp'
    0x69, 0x73, 0x6f, 0x6d, // 'isom'
    0x00, 0x00, 0x02, 0x00,
    0x69, 0x73, 0x6f, 0x6d,
    0x6d, 0x70, 0x34, 0x31,
  ]);
  const payload = Buffer.from(`SYNTHETIC TEST DECLARATION VIDEO ${label}`.padEnd(256, "."), "utf8");
  const freeLen = payload.length + 8;
  const freeHeader = Buffer.alloc(8);
  freeHeader.writeUInt32BE(freeLen, 0);
  freeHeader.write("free", 4, "ascii");
  return Buffer.concat([ftyp, freeHeader, payload]);
}

function makeSyntheticPdf(label) {
  return Buffer.from(
    `%PDF-1.4\n% SYNTHETIC TEST SUPPORTING DOCUMENT ${label}\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n`,
    "utf8",
  );
}

function loadState() {
  if (!existsSync(statePath)) {
    return {
      geo: null,
      elections: {},
      officers: {},
      admins: {},
      submissions: {}, // key: `${electionKey}:${contestIndex}:${puId}` -> record
      deletedSubmissionIds: [],
      correctedSubmissions: [],
      negativeChecks: [],
      evidenceChecks: [],
      isolationChecks: [],
      publications: {},
      withdrawnCheck: null,
      unpublishedCheck: null,
    };
  }
  return JSON.parse(readFileSync(statePath, "utf8"));
}

function saveState(state) {
  writeFileSync(statePath, JSON.stringify(state, null, 2));
}

async function fetchWithRetry(url, init = {}, retries = 4) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(30_000),
      });
      if (response.status >= 502 && response.status <= 504 && attempt < retries) {
        await sleep(500 * (attempt + 1));
        continue;
      }
      return response;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await sleep(600 * (attempt + 1));
      }
    }
  }
  throw lastErr;
}

async function api(method, urlPath, { token, body, headers = {} } = {}) {
  const started = Date.now();
  const response = await fetchWithRetry(`${API}${urlPath}`, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const ms = Date.now() - started;
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text.slice(0, 400) };
  }
  return {
    status: response.status,
    ms,
    json,
    xCache: response.headers.get("x-cache"),
  };
}

function dataOf(res, ctx = "") {
  if (res.status >= 400) {
    const code = res.json?.error?.code ?? `HTTP_${res.status}`;
    const msg = res.json?.error?.message ?? JSON.stringify(res.json);
    const err = new Error(`${ctx ? `[${ctx}] ` : ""}${code}: ${msg}`);
    err.status = res.status;
    err.code = code;
    err.body = res.json;
    throw err;
  }
  return res.json?.data ?? res.json;
}

async function login(emailOrLoginId, password) {
  const res = await api("POST", "/api/v1/auth/login", {
    body: { email: emailOrLoginId, password },
  });
  const data = dataOf(res, `login:${emailOrLoginId}`);
  return { token: data.accessToken, user: data.user, ms: res.ms };
}

async function d1(sql) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const { stdout } = await execFileAsync(
        "pnpm",
        ["exec", "wrangler", "d1", "execute", "erms-production-db", "--remote", "--json", "--command", sql],
        { cwd: backendDir, maxBuffer: 32 * 1024 * 1024, shell: true },
      );
      const parsed = JSON.parse(stdout);
      const set = Array.isArray(parsed) ? parsed[0] : parsed;
      return set.results ?? [];
    } catch (err) {
      if (attempt === 2) throw err;
      await sleep(1000 * (attempt + 1));
    }
  }
  return [];
}

async function pool(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const i = cursor++;
      results[i] = await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, () => run()));
  return results;
}

function generateVotes(seedIdx, partyIds, pattern) {
  const registered = 240 + ((seedIdx * 37) % 360); // 240..599
  const accredited = Math.min(registered, 90 + ((seedIdx * 23) % 140)); // 90..229
  const unused = registered - accredited;
  const spoilt = pattern === "all_zero" ? 0 : seedIdx % 3;
  const rejected = pattern === "all_zero" ? 0 : (seedIdx * 7) % 6;
  const validPool = pattern === "all_zero" ? 0 : Math.max(0, accredited - rejected - spoilt);
  const votes = new Array(partyIds.length).fill(0);

  if (pattern === "all_zero") {
    // all zeros valid votes
  } else if (pattern === "dominant") {
    votes[0] = Math.floor(validPool * 0.65);
    if (partyIds.length > 1) votes[1] = Math.floor(validPool * 0.25);
    if (partyIds.length > 2) votes[2] = validPool - votes[0] - votes[1];
    else if (partyIds.length > 1) votes[1] += validPool - votes[0] - votes[1];
    else votes[0] = validPool;
    // remaining parties stay explicitly 0
  } else if (pattern === "tie" && partyIds.length >= 2) {
    const half = Math.floor(validPool / 2);
    votes[0] = half;
    votes[1] = half;
    // any odd remainder goes to party 2 or rejected
    if (validPool - half * 2 > 0 && partyIds.length > 2) {
      votes[2] = validPool - half * 2;
    }
  } else if (pattern === "zero_tail" && partyIds.length >= 3) {
    // half the parties get votes, the rest get explicit 0
    const active = Math.max(2, Math.floor(partyIds.length / 2));
    let left = validPool;
    for (let i = 0; i < active; i += 1) {
      const share = i === active - 1 ? left : Math.floor((left * ((seedIdx + i) % 4 + 2)) / 9);
      votes[i] = share;
      left -= share;
    }
  } else if (pattern === "close" && partyIds.length >= 2) {
    const lead = Math.floor(validPool * 0.44);
    const runner = Math.floor(validPool * 0.42);
    votes[0] = lead;
    votes[1] = runner;
    let left = validPool - lead - runner;
    for (let i = 2; i < partyIds.length && left > 0; i += 1) {
      const share = i === partyIds.length - 1 ? left : Math.floor(left / 2);
      votes[i] = share;
      left -= share;
    }
    if (left > 0) votes[0] += left;
  } else {
    // varied multi-party spread with rotated leader
    const leader = seedIdx % partyIds.length;
    const leaderShare = Math.floor(validPool * 0.48);
    votes[leader] = leaderShare;
    let left = validPool - leaderShare;
    for (let i = 0; i < partyIds.length && left > 0; i += 1) {
      if (i === leader) continue;
      const share = Math.min(left, Math.max(1, Math.floor((validPool * ((i + seedIdx) % 3 + 1)) / (partyIds.length * 4))));
      votes[i] += share;
      left -= share;
    }
    votes[leader] += left;
  }

  return {
    voterStatistics: {
      registeredVoters: registered,
      accreditedVoters: accredited,
      ballotPapersIssued: accredited,
      unusedBallotPapers: Math.min(accredited, spoilt), // unused <= issued
      spoiltBallotPapers: spoilt,
      rejectedBallots: rejected,
    },
    partyVotes: partyIds.map((partyId, i) => ({ partyId, votes: votes[i] })),
  };
}

function statsSummary(latencies) {
  if (!latencies.length) return { count: 0, minMs: 0, p50Ms: 0, p95Ms: 0, maxMs: 0, avgMs: 0 };
  const s = [...latencies].sort((a, b) => a - b);
  return {
    count: s.length,
    minMs: s[0],
    p50Ms: s[Math.floor(s.length * 0.5)],
    p95Ms: s[Math.min(s.length - 1, Math.floor(s.length * 0.95))],
    maxMs: s[s.length - 1],
    avgMs: Math.round(s.reduce((a, b) => a + b, 0) / s.length),
  };
}

async function main() {
  console.log("=== Independent Collation Multi-Election, Multi-State E2E Simulation ===");
  const seed = JSON.parse(readFileSync(path.join(backendDir, "tmp-prod-sa-seed.json"), "utf8"));
  const state = loadState();
  const report = {
    runTag: RUN_TAG,
    startedAt: new Date().toISOString(),
    apiBase: API,
    originalTestElectionBefore: null,
    originalTestElectionAfter: null,
    geographySummary: null,
    electionsCreated: [],
    accountsSummary: null,
    submissionMetrics: null,
    negativeTests: [],
    evidenceTests: [],
    isolationTests: [],
    publicationChecks: [],
    reconciliation: [],
    databaseVerification: null,
    dashboardVerification: null,
    concurrencyBenchmarks: [],
    allChecksPassed: false,
  };

  // -------------------------------------------------------------------------
  // STAGE 0: Baseline Snapshot of Original Published Test Election
  // -------------------------------------------------------------------------
  console.log("[Stage 0] Capturing original Test Election baseline...");
  const origBeforeRes = await api(
    "GET",
    `/api/v1/public/elections/${PUBLISHED_TEST_ELECTION}/contests/${PUBLISHED_TEST_CONTEST}/results?level=national`,
  );
  const origBefore = dataOf(origBeforeRes, "originalTestBefore");
  report.originalTestElectionBefore = {
    status: origBeforeRes.status,
    publishedPollingUnits: origBefore.coverage?.publishedPollingUnits,
    expectedPollingUnits: origBefore.coverage?.expectedPollingUnits,
    totalValidVotes: origBefore.voterStatistics?.totalValidVotes,
    totalVotesCast: origBefore.voterStatistics?.totalVotesCast,
    leadingParty: origBefore.leadingParty?.partyAcronym,
    leadingVotes: origBefore.leadingParty?.votes,
  };
  console.log("  Original Test Election baseline:", JSON.stringify(report.originalTestElectionBefore));

  // Authenticate Super Admin
  const admin = await login(seed.email, seed.password);
  const partiesData = dataOf(
    await api("GET", "/api/v1/parties?page=1&pageSize=100", { token: admin.token }),
    "listParties",
  );
  const parties = (partiesData.items ?? []).filter((p) => p.status === "ACTIVE");
  if (parties.length < 10) throw new Error(`Expected >= 10 active parties, got ${parties.length}`);
  console.log(`  Active parties loaded: ${parties.length}`);

  // -------------------------------------------------------------------------
  // STAGE 1: Sample Official Geography Across 10 States (All 6 Zones)
  // -------------------------------------------------------------------------
  if (!state.geo) {
    console.log("[Stage 1] Sampling official geography across 10 states in all 6 zones...");
    const allStates = await d1("SELECT id, name, code, region_id AS regionId FROM geo_states ORDER BY name");
    const occupiedRows = await d1("SELECT polling_unit_id AS id FROM users WHERE polling_unit_id IS NOT NULL");
    const occupied = new Set(occupiedRows.map((r) => r.id));

    const statesByKey = {};
    for (const targetName of TARGET_STATES) {
      const match = allStates.find(
        (s) => s.name.toLowerCase() === targetName.toLowerCase() || s.name.toLowerCase().includes(targetName.toLowerCase()),
      );
      if (!match) throw new Error(`State not found in official geography: ${targetName}`);

      // Pick 2 LGAs per state, 2 wards per LGA, up to 4 free PUs per ward (total up to 16 PUs/state, but we take 8-14 free PUs/state)
      const lgas = await d1(
        `SELECT id, name, code FROM geo_lgas WHERE state_id = '${match.id}' ORDER BY code LIMIT 3`,
      );
      const pickedLgas = [];
      for (const lga of lgas.slice(0, 2)) {
        const wards = await d1(
          `SELECT id, name, code FROM geo_wards WHERE lga_id = '${lga.id}' ORDER BY code LIMIT 2`,
        );
        const pickedWards = [];
        for (const ward of wards) {
          const pus = await d1(
            `SELECT id, name, code FROM geo_polling_units WHERE ward_id = '${ward.id}' ORDER BY code LIMIT 12`,
          );
          const freePus = pus.filter((pu) => !occupied.has(pu.id));
          if (freePus.length > 0) {
            pickedWards.push({
              ...ward,
              totalPusInWard: pus.length,
              pus: freePus.slice(0, targetName === "Gombe" || targetName === "Lagos" ? 6 : 4),
            });
          }
        }
        if (pickedWards.length > 0) {
          pickedLgas.push({ ...lga, wards: pickedWards });
        }
      }
      statesByKey[targetName] = {
        ...match,
        lgas: pickedLgas,
      };
    }
    state.geo = statesByKey;
    saveState(state);
  }

  // Helper to flatten PUs for a state / lga / ward
  function pusOfState(stateKey) {
    const st = state.geo[stateKey];
    const out = [];
    for (const lga of st.lgas) {
      for (const ward of lga.wards) {
        for (const pu of ward.pus) {
          out.push({
            pollingUnitId: pu.id,
            pollingUnitName: pu.name,
            pollingUnitCode: pu.code,
            wardId: ward.id,
            wardName: ward.name,
            lgaId: lga.id,
            lgaName: lga.name,
            stateId: st.id,
            stateName: st.name,
            stateCode: st.code,
            regionId: st.regionId,
          });
        }
      }
    }
    return out;
  }

  const allSampledPus = TARGET_STATES.flatMap((k) => pusOfState(k));
  const uniqueLgas = new Set(allSampledPus.map((p) => p.lgaId));
  const uniqueWards = new Set(allSampledPus.map((p) => p.wardId));
  const uniqueRegions = new Set(allSampledPus.map((p) => p.regionId));
  console.log(
    `  Sampled geography: ${TARGET_STATES.length} states (${uniqueRegions.size} zones), ${uniqueLgas.size} LGAs, ${uniqueWards.size} wards, ${allSampledPus.length} free polling units.`,
  );

  // -------------------------------------------------------------------------
  // STAGE 2: Create & Open 16 Diverse Synthetic Elections (18 Contests)
  // -------------------------------------------------------------------------
  console.log("[Stage 2] Creating and opening 16 diverse synthetic elections...");
  const p = (start, count) => parties.slice(start, start + count).map((x) => x.id);

  async function ensureElection(key, payload) {
    if (state.elections[key]?.id) return state.elections[key];
    const created = dataOf(
      await api("POST", "/api/v1/elections", { token: admin.token, body: payload }),
      `createElection:${key}`,
    );
    if (created.id === PUBLISHED_TEST_ELECTION) {
      throw new Error("Safety abort: created election matched original Test Election ID.");
    }
    const opened = dataOf(
      await api("POST", `/api/v1/elections/${created.id}/open`, { token: admin.token, body: {} }),
      `openElection:${key}`,
    );
    const rec = {
      key,
      id: opened.id,
      name: opened.name,
      electionType: opened.electionType,
      coverageLevel: opened.coverageLevel,
      status: opened.status,
      contests: opened.contests.map((c) => ({
        id: c.id,
        name: c.name,
        position: c.position,
        constituency: c.constituency,
        scopeLevel: c.scopeLevel,
        partyIds: c.partyIds,
        coverage: c.coverage,
      })),
    };
    state.elections[key] = rec;
    saveState(state);
    return rec;
  }

  const lagos = state.geo.Lagos;
  const kano = state.geo.Kano;
  const rivers = state.geo.Rivers;
  const enugu = state.geo.Enugu;
  const kaduna = state.geo.Kaduna;
  const oyo = state.geo.Oyo;
  const benue = state.geo.Benue;
  const bauchi = state.geo.Bauchi;
  const fct = state.geo.FCT;
  const gombe = state.geo.Gombe;

  const electionSpecs = [
    {
      key: "pres_main",
      publish: true,
      includePublicEvidence: true,
      body: {
        name: `[SYNTHETIC TEST] 2026 Presidential Election (Multi-State)`,
        electionType: "Presidential Election",
        electionDate: RUN_TAG,
        description: "Synthetic nationwide multi-state test election covering all 6 geopolitical zones. Not an official result.",
        coverageLevel: "national",
        contests: [
          {
            name: "President of the Federal Republic (Synthetic)",
            position: "President",
            scopeLevel: "national",
            partyIds: p(0, 10),
          },
        ],
      },
    },
    {
      key: "pres_partial",
      publish: true,
      includePublicEvidence: false,
      body: {
        name: `[SYNTHETIC TEST] 2026 Presidential Partial Coverage`,
        electionType: "Presidential Election",
        electionDate: RUN_TAG,
        description: "Synthetic partial-coverage presidential test across 4 states. Not an official result.",
        coverageLevel: "national",
        contests: [
          {
            name: "President (Partial Coverage Test)",
            position: "President",
            scopeLevel: "national",
            partyIds: p(2, 8),
          },
        ],
      },
    },
    {
      key: "gov_lagos",
      publish: true,
      includePublicEvidence: true,
      body: {
        name: `[SYNTHETIC TEST] 2026 Lagos Governorship Election`,
        electionType: "Governorship Election",
        electionDate: RUN_TAG,
        description: "Synthetic Lagos State governorship test election. Not an official result.",
        coverageLevel: "state",
        coverage: [{ geoType: "state", geoId: lagos.id }],
        contests: [
          {
            name: "Lagos State Governor (Synthetic)",
            position: "Governor",
            scopeLevel: "state",
            partyIds: p(0, 6),
          },
        ],
      },
    },
    {
      key: "gov_kano",
      publish: true,
      includePublicEvidence: false,
      body: {
        name: `[SYNTHETIC TEST] 2026 Kano Governorship Election`,
        electionType: "Governorship Election",
        electionDate: RUN_TAG,
        description: "Synthetic Kano State governorship test election. Not an official result.",
        coverageLevel: "state",
        coverage: [{ geoType: "state", geoId: kano.id }],
        contests: [
          {
            name: "Kano State Governor (Synthetic)",
            position: "Governor",
            scopeLevel: "state",
            partyIds: p(1, 5),
          },
        ],
      },
    },
    {
      key: "gov_rivers",
      publish: true,
      includePublicEvidence: false,
      body: {
        name: `[SYNTHETIC TEST] 2026 Rivers Governorship Election`,
        electionType: "Governorship Election",
        electionDate: RUN_TAG,
        description: "Synthetic Rivers State governorship test election. Not an official result.",
        coverageLevel: "state",
        coverage: [{ geoType: "state", geoId: rivers.id }],
        contests: [
          {
            name: "Rivers State Governor (Synthetic)",
            position: "Governor",
            scopeLevel: "state",
            partyIds: p(3, 4),
          },
        ],
      },
    },
    {
      key: "senate_multi",
      publish: true,
      includePublicEvidence: true,
      body: {
        name: `[SYNTHETIC TEST] 2026 Senate Elections (Enugu & Kaduna)`,
        electionType: "National Assembly Election",
        electionDate: RUN_TAG,
        description: "Synthetic multi-contest Senatorial election across Enugu and Kaduna. Not an official result.",
        coverageLevel: "national",
        contests: [
          {
            name: "Enugu Senatorial District (Synthetic)",
            position: "Senator",
            constituency: `${enugu.lgas.map((l) => l.name).join(" / ")} Senatorial Zone`,
            scopeLevel: "constituency_label",
            partyIds: p(0, 5),
            coverage: enugu.lgas.map((l) => ({ geoType: "lga", geoId: l.id })),
          },
          {
            name: "Kaduna Senatorial District (Synthetic)",
            position: "Senator",
            constituency: `${kaduna.lgas.map((l) => l.name).join(" / ")} Senatorial Zone`,
            scopeLevel: "constituency_label",
            partyIds: p(4, 4),
            coverage: kaduna.lgas.map((l) => ({ geoType: "lga", geoId: l.id })),
          },
        ],
      },
    },
    {
      key: "hor_multi",
      publish: true,
      includePublicEvidence: false,
      body: {
        name: `[SYNTHETIC TEST] 2026 House of Representatives Elections`,
        electionType: "National Assembly Election",
        electionDate: RUN_TAG,
        description: "Synthetic multi-contest House of Representatives election across Oyo and Benue. Not an official result.",
        coverageLevel: "national",
        contests: [
          {
            name: `HoR ${oyo.lgas[0].name} Federal Constituency (Synthetic)`,
            position: "House of Representatives",
            constituency: `${oyo.lgas[0].name} Federal Constituency`,
            scopeLevel: "constituency_label",
            partyIds: p(0, 5),
            coverage: [{ geoType: "lga", geoId: oyo.lgas[0].id }],
          },
          {
            name: `HoR ${benue.lgas.map((l) => l.name).join("/")} Federal Constituency (Synthetic)`,
            position: "House of Representatives",
            constituency: `${benue.lgas.map((l) => l.name).join(" / ")} Federal Constituency`,
            scopeLevel: "constituency_label",
            partyIds: p(5, 4),
            coverage: benue.lgas.map((l) => ({ geoType: "lga", geoId: l.id })),
          },
        ],
      },
    },
    {
      key: "sha_oyo",
      publish: true,
      includePublicEvidence: false,
      body: {
        name: `[SYNTHETIC TEST] 2026 Oyo State House of Assembly`,
        electionType: "State Assembly Election",
        electionDate: RUN_TAG,
        description: "Synthetic Oyo State House of Assembly constituency test. Not an official result.",
        coverageLevel: "state",
        coverage: [{ geoType: "state", geoId: oyo.id }],
        contests: [
          {
            name: `${oyo.lgas[1]?.name ?? oyo.lgas[0].name} State Constituency (Synthetic)`,
            position: "State House of Assembly",
            constituency: `${oyo.lgas[1]?.name ?? oyo.lgas[0].name} State Constituency`,
            scopeLevel: "constituency_label",
            partyIds: p(0, 6),
            coverage: [{ geoType: "lga", geoId: (oyo.lgas[1] ?? oyo.lgas[0]).id }],
          },
        ],
      },
    },
    {
      key: "sha_kaduna",
      publish: true,
      includePublicEvidence: false,
      body: {
        name: `[SYNTHETIC TEST] 2026 Kaduna State House of Assembly`,
        electionType: "State Assembly Election",
        electionDate: RUN_TAG,
        description: "Synthetic Kaduna State House of Assembly constituency test. Not an official result.",
        coverageLevel: "state",
        coverage: [{ geoType: "state", geoId: kaduna.id }],
        contests: [
          {
            name: `${kaduna.lgas[0].name} State Constituency (Synthetic)`,
            position: "State House of Assembly",
            constituency: `${kaduna.lgas[0].name} State Constituency`,
            scopeLevel: "constituency_label",
            partyIds: p(2, 5),
            coverage: [{ geoType: "lga", geoId: kaduna.lgas[0].id }],
          },
        ],
      },
    },
    {
      key: "lga_bauchi",
      publish: true,
      includePublicEvidence: false,
      body: {
        name: `[SYNTHETIC TEST] 2026 ${bauchi.lgas[0].name} LGA Chairmanship (Bauchi)`,
        electionType: "Local Government Election",
        electionDate: RUN_TAG,
        description: "Synthetic Local Government Chairman election in Bauchi State. Not an official result.",
        coverageLevel: "lga",
        coverage: [{ geoType: "lga", geoId: bauchi.lgas[0].id }],
        contests: [
          {
            name: `${bauchi.lgas[0].name} LGA Chairman (Synthetic)`,
            position: "Chairman",
            scopeLevel: "lga",
            partyIds: p(0, 4),
          },
        ],
      },
    },
    {
      key: "lga_enugu",
      publish: true,
      includePublicEvidence: false,
      body: {
        name: `[SYNTHETIC TEST] 2026 ${enugu.lgas[0].name} LGA Chairmanship (Enugu)`,
        electionType: "Local Government Election",
        electionDate: RUN_TAG,
        description: "Synthetic Local Government Chairman election in Enugu State. Not an official result.",
        coverageLevel: "lga",
        coverage: [{ geoType: "lga", geoId: enugu.lgas[0].id }],
        contests: [
          {
            name: `${enugu.lgas[0].name} LGA Chairman (Synthetic)`,
            position: "Chairman",
            scopeLevel: "lga",
            partyIds: p(1, 5),
          },
        ],
      },
    },
    {
      key: "fct_chair",
      publish: true,
      includePublicEvidence: false,
      body: {
        name: `[SYNTHETIC TEST] 2026 ${fct.lgas[0].name} Area Council Chairmanship (FCT)`,
        electionType: "FCT Area Council Election",
        electionDate: RUN_TAG,
        description: "Synthetic FCT Area Council Chairperson election. Not an official result.",
        coverageLevel: "lga",
        coverage: [{ geoType: "lga", geoId: fct.lgas[0].id }],
        contests: [
          {
            name: `${fct.lgas[0].name} Area Council Chairperson (Synthetic)`,
            position: "Area Council Chairperson",
            scopeLevel: "lga",
            partyIds: p(0, 4),
          },
        ],
      },
    },
    {
      key: "ward_gombe",
      publish: true,
      includePublicEvidence: true,
      body: {
        name: `[SYNTHETIC TEST] 2026 ${gombe.lgas[0].wards[0].name} Ward Councillor (Gombe)`,
        electionType: "Local Government Election",
        electionDate: RUN_TAG,
        description: "Synthetic Ward Councillor election in Gombe State. Not an official result.",
        coverageLevel: "ward",
        coverage: [{ geoType: "ward", geoId: gombe.lgas[0].wards[0].id }],
        contests: [
          {
            name: `${gombe.lgas[0].wards[0].name} Ward Councillor (Synthetic)`,
            position: "Councillor",
            scopeLevel: "ward",
            partyIds: p(0, 6),
          },
        ],
      },
    },
    {
      key: "ward_lagos",
      publish: true,
      includePublicEvidence: false,
      body: {
        name: `[SYNTHETIC TEST] 2026 ${lagos.lgas[0].wards[0].name} Ward Councillor (Lagos Correction Test)`,
        electionType: "Local Government Election",
        electionDate: RUN_TAG,
        description: "Synthetic Ward Councillor election exercising correction and deletion reconciliation. Not an official result.",
        coverageLevel: "ward",
        coverage: [{ geoType: "ward", geoId: lagos.lgas[0].wards[0].id }],
        contests: [
          {
            name: `${lagos.lgas[0].wards[0].name} Ward Councillor (Synthetic)`,
            position: "Councillor",
            scopeLevel: "ward",
            partyIds: p(0, 4),
          },
        ],
      },
    },
    {
      key: "ctrl_unpublished",
      publish: false,
      includePublicEvidence: false,
      body: {
        name: `[SYNTHETIC TEST] 2026 Unpublished Control Election (Bauchi)`,
        electionType: "Governorship Election",
        electionDate: RUN_TAG,
        description: "Synthetic control election that MUST remain unpublished and hidden from the public portal.",
        coverageLevel: "state",
        coverage: [{ geoType: "state", geoId: bauchi.id }],
        contests: [
          {
            name: "Bauchi Governor Control (Unpublished)",
            position: "Governor",
            scopeLevel: "state",
            partyIds: p(0, 3),
          },
        ],
      },
    },
    {
      key: "ctrl_withdrawn",
      publish: "withdraw",
      includePublicEvidence: false,
      body: {
        name: `[SYNTHETIC TEST] 2026 Withdrawn Control Election (Rivers LGA)`,
        electionType: "Local Government Election",
        electionDate: RUN_TAG,
        description: "Synthetic control election published then withdrawn to verify public portal removal.",
        coverageLevel: "lga",
        coverage: [{ geoType: "lga", geoId: rivers.lgas[0].id }],
        contests: [
          {
            name: `${rivers.lgas[0].name} Chairman Control (Withdrawn)`,
            position: "Chairman",
            scopeLevel: "lga",
            partyIds: p(0, 3),
          },
        ],
      },
    },
  ];

  for (const spec of electionSpecs) {
    await ensureElection(spec.key, spec.body);
  }
  console.log(`  Ready: ${Object.keys(state.elections).length} synthetic elections.`);

  // -------------------------------------------------------------------------
  // STAGE 3: Provision Field Admin Hierarchy & Polling Unit Officers
  // -------------------------------------------------------------------------
  console.log("[Stage 3] Provisioning field admin roles and polling unit officers...");

  async function ensureAdmin(key, body) {
    if (state.admins[key]?.userId) {
      const sess = await login(state.admins[key].loginId, SIM_PASSWORD);
      return { ...state.admins[key], token: sess.token };
    }
    const created = dataOf(
      await api("POST", "/api/v1/users", { token: admin.token, body }),
      `createAdmin:${key}`,
    );
    const first = await login(created.user.loginId, created.temporaryPassword);
    dataOf(
      await api("POST", "/api/v1/auth/change-password", {
        token: first.token,
        body: { currentPassword: created.temporaryPassword, newPassword: SIM_PASSWORD },
      }),
      `changePw:${key}`,
    );
    const next = await login(created.user.loginId, SIM_PASSWORD);
    state.admins[key] = {
      userId: created.user.id,
      loginId: created.user.loginId,
      email: body.email,
      role: body.role,
      fullName: body.fullName,
      stateId: body.stateId ?? null,
      lgaId: body.lgaId ?? null,
      wardId: body.wardId ?? null,
    };
    saveState(state);
    return { ...state.admins[key], token: next.token };
  }

  const stateAdminLagos = await ensureAdmin("state_lagos", {
    fullName: "SIM TEST Lagos State Admin",
    email: `sim2026-sa-lagos-${RUN_TAG}@sim2026.erms.test`,
    role: "STATE_ADMIN",
    stateId: lagos.id,
  });
  const stateAdminKano = await ensureAdmin("state_kano", {
    fullName: "SIM TEST Kano State Admin",
    email: `sim2026-sa-kano-${RUN_TAG}@sim2026.erms.test`,
    role: "STATE_ADMIN",
    stateId: kano.id,
  });
  const lgaAdminLagos = await ensureAdmin("lga_lagos", {
    fullName: "SIM TEST Lagos LGA Admin",
    email: `sim2026-la-lagos-${RUN_TAG}@sim2026.erms.test`,
    role: "LGA_ADMIN",
    lgaId: lagos.lgas[0].id,
  });
  const wardSupLagos = await ensureAdmin("ward_lagos", {
    fullName: "SIM TEST Lagos Ward Supervisor",
    email: `sim2026-ws-lagos-${RUN_TAG}@sim2026.erms.test`,
    role: "WARD_SUPERVISOR",
    wardId: lagos.lgas[0].wards[0].id,
  });
  const wardSupGombe = await ensureAdmin("ward_gombe", {
    fullName: "SIM TEST Gombe Ward Supervisor",
    email: `sim2026-ws-gombe-${RUN_TAG}@sim2026.erms.test`,
    role: "WARD_SUPERVISOR",
    wardId: gombe.lgas[0].wards[0].id,
  });

  // Plan exact submissions per election/contest
  const byState = Object.fromEntries(TARGET_STATES.map((k) => [k, pusOfState(k)]));
  const byLga = (stateKey, lgaIdx) => {
    const lgaId = state.geo[stateKey].lgas[lgaIdx]?.id;
    return byState[stateKey].filter((u) => u.lgaId === lgaId);
  };
  const byWard = (stateKey, lgaIdx, wardIdx) => {
    const wardId = state.geo[stateKey].lgas[lgaIdx]?.wards[wardIdx]?.id;
    return byState[stateKey].filter((u) => u.wardId === wardId);
  };

  // Build submission jobs across ALL 16 elections / 18 contests
  const jobs = [];
  const patterns = ["dominant", "close", "spread", "zero_tail", "tie", "spread", "dominant", "close", "zero_tail", "all_zero"];
  function addJobs(electionKey, contestIndex, units) {
    const el = state.elections[electionKey];
    const contest = el.contests[contestIndex];
    units.forEach((unit, idx) => {
      jobs.push({
        jobKey: `${electionKey}:${contestIndex}:${unit.pollingUnitId}`,
        electionKey,
        contestIndex,
        electionId: el.id,
        contestId: contest.id,
        partyIds: contest.partyIds,
        unit,
        pattern: patterns[(jobs.length + idx) % patterns.length],
        seedIdx: jobs.length + 1,
      });
    });
  }

  // 1. Presidential Main: 5 PUs per state across all 10 states = 50 PUs!
  addJobs("pres_main", 0, TARGET_STATES.flatMap((k) => byState[k].slice(0, 5)));
  // 2. Presidential Partial: 3 PUs in 4 states = 12 PUs
  addJobs("pres_partial", 0, ["Lagos", "Kano", "Enugu", "FCT"].flatMap((k) => byState[k].slice(0, 3)));
  // 3-5. Governorships: Lagos (12), Kano (10), Rivers (8)
  addJobs("gov_lagos", 0, byState.Lagos.slice(0, 12));
  addJobs("gov_kano", 0, byState.Kano.slice(0, 10));
  addJobs("gov_rivers", 0, byState.Rivers.slice(0, 8));
  // 6. Senate Multi-State: Enugu (8 across 2 LGAs) + Kaduna (8 across 2 LGAs)
  addJobs("senate_multi", 0, byState.Enugu.slice(0, 8));
  addJobs("senate_multi", 1, byState.Kaduna.slice(0, 8));
  // 7. HoR Multi-State: Oyo LGA 0 (6) + Benue 2 LGAs (8)
  addJobs("hor_multi", 0, byLga("Oyo", 0).slice(0, 6));
  addJobs("hor_multi", 1, byState.Benue.slice(0, 8));
  // 8-9. State House of Assembly: Oyo LGA 1 (6) + Kaduna LGA 0 (6)
  addJobs("sha_oyo", 0, byLga("Oyo", Math.min(1, oyo.lgas.length - 1)).slice(0, 6));
  addJobs("sha_kaduna", 0, byLga("Kaduna", 0).slice(0, 6));
  // 10-12. Local Government Chairman & FCT Area Council: Bauchi LGA 0 (6), Enugu LGA 0 (6), FCT LGA 0 (6)
  addJobs("lga_bauchi", 0, byLga("Bauchi", 0).slice(0, 6));
  addJobs("lga_enugu", 0, byLga("Enugu", 0).slice(0, 6));
  addJobs("fct_chair", 0, byLga("FCT", 0).slice(0, 6));
  // 13-14. Ward Councillor: Gombe Ward 0 (6), Lagos Ward 0 (6)
  addJobs("ward_gombe", 0, byWard("Gombe", 0, 0).slice(0, 6));
  addJobs("ward_lagos", 0, byWard("Lagos", 0, 0).slice(0, 6));
  // 15-16. Control elections: Unpublished (4), Withdrawn (4)
  addJobs("ctrl_unpublished", 0, byState.Bauchi.slice(0, 4));
  addJobs("ctrl_withdrawn", 0, byLga("Rivers", 0).slice(0, 4));

  // Provision unique Polling Unit Officers for every distinct PU needed in jobs
  const neededPusMap = new Map();
  for (const job of jobs) neededPusMap.set(job.unit.pollingUnitId, job.unit);
  const neededPus = [...neededPusMap.values()];
  console.log(`  Total planned submissions: ${jobs.length} across ${neededPus.length} unique polling units.`);

  const officerTokens = new Map();
  let identicalCounter = 0;
  await pool(neededPus, 4, async (unit, idx) => {
    let rec = state.officers[unit.pollingUnitId];
    if (!rec) {
      // First 2 officers in Lagos Ward 0 get IDENTICAL full names to test strict account isolation!
      let fullName = `SIM TEST PU Officer ${idx + 1} (${unit.stateCode})`;
      if (unit.wardId === lagos.lgas[0].wards[0].id && identicalCounter < 2) {
        identicalCounter += 1;
        fullName = "SIM TEST Identical Officer";
      }
      const slug = unit.pollingUnitId.replace(/[^a-z0-9]/gi, "").toLowerCase();
      const email = `sim2026-pu-${slug}@sim2026.erms.test`;
      const created = dataOf(
        await api("POST", "/api/v1/users", {
          token: admin.token,
          body: {
            fullName,
            email,
            role: "POLLING_UNIT_OFFICER",
            pollingUnitId: unit.pollingUnitId,
          },
        }),
        `createOfficer:${unit.pollingUnitId}`,
      );
      const first = await login(created.user.loginId, created.temporaryPassword);
      dataOf(
        await api("POST", "/api/v1/auth/change-password", {
          token: first.token,
          body: { currentPassword: created.temporaryPassword, newPassword: SIM_PASSWORD },
        }),
        `changePwOfficer:${unit.pollingUnitId}`,
      );
      const sess = await login(created.user.loginId, SIM_PASSWORD);
      rec = {
        userId: created.user.id,
        loginId: created.user.loginId,
        email,
        fullName,
        pollingUnitId: unit.pollingUnitId,
        wardId: unit.wardId,
        lgaId: unit.lgaId,
        stateId: unit.stateId,
        stateName: unit.stateName,
      };
      state.officers[unit.pollingUnitId] = rec;
      officerTokens.set(unit.pollingUnitId, sess.token);
      if (Object.keys(state.officers).length % 15 === 0) saveState(state);
    } else {
      const sess = await login(rec.loginId, SIM_PASSWORD);
      officerTokens.set(unit.pollingUnitId, sess.token);
    }
  });
  saveState(state);
  console.log(`  Provisioned & authenticated ${Object.keys(state.officers).length} PU officers + 5 field admins.`);

  // -------------------------------------------------------------------------
  // STAGE 4: Execute Concurrent Multi-Election Submissions
  // -------------------------------------------------------------------------
  console.log("[Stage 4] Executing concurrent submissions across elections and states...");
  const submissionLatencies = [];
  let newlySubmitted = 0;
  let failedSubmissions = 0;
  const submitStarted = Date.now();

  const pendingJobs = jobs.filter((j) => !state.submissions[j.jobKey]);
  await pool(pendingJobs, 6, async (job) => {
    const token = officerTokens.get(job.unit.pollingUnitId);
    const officer = state.officers[job.unit.pollingUnitId];
    const generated = generateVotes(job.seedIdx, job.partyIds, job.pattern);
    const idempotencyKey = `sim2026-${job.electionKey}-${job.contestIndex}-${job.unit.pollingUnitId}`.slice(0, 120);
    const payload = {
      electionId: job.electionId,
      contestId: job.contestId,
      idempotencyKey,
      voterStatistics: generated.voterStatistics,
      partyVotes: generated.partyVotes,
    };
    const res = await api("POST", "/api/v1/results", { token, body: payload });
    submissionLatencies.push(res.ms);
    if (res.status === 201 || res.status === 200) {
      const created = dataOf(res, `submit:${job.jobKey}`);
      state.submissions[job.jobKey] = {
        id: created.id,
        submissionReference: created.submissionReference,
        status: created.status,
        version: created.version,
        electionKey: job.electionKey,
        contestIndex: job.contestIndex,
        electionId: job.electionId,
        contestId: job.contestId,
        pollingUnitId: job.unit.pollingUnitId,
        wardId: job.unit.wardId,
        lgaId: job.unit.lgaId,
        stateId: job.unit.stateId,
        regionId: job.unit.regionId,
        submittedByUserId: officer.userId,
        submittedByLoginId: officer.loginId,
        idempotencyKey,
        pattern: job.pattern,
        voterStatistics: generated.voterStatistics,
        partyVotes: generated.partyVotes,
        totalValidVotes: created.totalValidVotes,
        totalVotesCast: created.totalVotesCast,
      };
      newlySubmitted += 1;
      if (newlySubmitted % 20 === 0) saveState(state);
    } else {
      failedSubmissions += 1;
      console.error(`  FAILED submit ${job.jobKey}: HTTP ${res.status}`, res.json);
    }
  });
  saveState(state);
  const submitWallMs = Date.now() - submitStarted;
  console.log(
    `  Submissions complete: ${Object.keys(state.submissions).length} accepted (${newlySubmitted} new this run, ${failedSubmissions} failed) in ${submitWallMs}ms.`,
  );

  // -------------------------------------------------------------------------
  // STAGE 4B: Negative Validation, Duplicate/Idempotency, Correction & Soft-Delete
  // -------------------------------------------------------------------------
  console.log("[Stage 4B] Running validation rejections, idempotency, correction, and soft-delete tests...");
  const sampleJob = Object.values(state.submissions)[0];
  const sampleToken = officerTokens.get(sampleJob.pollingUnitId);
  const kanoPu = byState.Kano[0];
  const kanoToken = officerTokens.get(kanoPu.pollingUnitId);

  if (state.negativeChecks.length === 0) {
    const checks = [];
    // 1. Accredited > Registered (400)
    const r1 = await api("POST", "/api/v1/results", {
      token: sampleToken,
      body: {
        electionId: state.elections.pres_main.id,
        contestId: state.elections.pres_main.contests[0].id,
        idempotencyKey: `neg-acc-${randomUUID()}`,
        voterStatistics: {
          registeredVoters: 50,
          accreditedVoters: 60,
          ballotPapersIssued: 50,
          unusedBallotPapers: 0,
          spoiltBallotPapers: 0,
          rejectedBallots: 0,
        },
        partyVotes: state.elections.pres_main.contests[0].partyIds.map((id) => ({ partyId: id, votes: 0 })),
      },
    });
    checks.push({ test: "accredited_gt_registered", expectedStatus: 400, actualStatus: r1.status, code: r1.json?.error?.code, passed: r1.status === 400 });

    // 2. Missing participating party (400)
    const r2 = await api("POST", "/api/v1/results", {
      token: sampleToken,
      body: {
        electionId: state.elections.pres_main.id,
        contestId: state.elections.pres_main.contests[0].id,
        idempotencyKey: `neg-miss-${randomUUID()}`,
        voterStatistics: sampleJob.voterStatistics,
        partyVotes: [{ partyId: state.elections.pres_main.contests[0].partyIds[0], votes: 1 }],
      },
    });
    checks.push({ test: "missing_party_votes", expectedStatus: 400, actualStatus: r2.status, code: r2.json?.error?.code, passed: r2.status === 400 });

    // 3. Forged pollingUnitId in payload (400)
    const r3 = await api("POST", "/api/v1/results", {
      token: sampleToken,
      body: {
        electionId: state.elections.pres_main.id,
        contestId: state.elections.pres_main.contests[0].id,
        pollingUnitId: kanoPu.pollingUnitId,
        idempotencyKey: `neg-forge-${randomUUID()}`,
        voterStatistics: sampleJob.voterStatistics,
        partyVotes: state.elections.pres_main.contests[0].partyIds.map((id) => ({ partyId: id, votes: 0 })),
      },
    });
    checks.push({ test: "forged_polling_unit_id", expectedStatus: 400, actualStatus: r3.status, code: r3.json?.error?.code, passed: r3.status === 400 });

    // 4. Out-of-coverage election submission (Kano officer submitting to Lagos Governorship -> 403)
    const r4 = await api("POST", "/api/v1/results", {
      token: kanoToken,
      body: {
        electionId: state.elections.gov_lagos.id,
        contestId: state.elections.gov_lagos.contests[0].id,
        idempotencyKey: `neg-oos-${randomUUID()}`,
        voterStatistics: sampleJob.voterStatistics,
        partyVotes: state.elections.gov_lagos.contests[0].partyIds.map((id) => ({ partyId: id, votes: 0 })),
      },
    });
    checks.push({ test: "out_of_coverage_submission", expectedStatus: 403, actualStatus: r4.status, code: r4.json?.error?.code, passed: r4.status === 403 });

    // 5. Idempotent replay (same key + same payload -> returns existing submission ID, zero double count!)
    const r5 = await api("POST", "/api/v1/results", {
      token: sampleToken,
      body: {
        electionId: sampleJob.electionId,
        contestId: sampleJob.contestId,
        idempotencyKey: sampleJob.idempotencyKey,
        voterStatistics: sampleJob.voterStatistics,
        partyVotes: sampleJob.partyVotes,
      },
    });
    checks.push({
      test: "idempotent_replay_exact",
      expectedStatus: 201,
      actualStatus: r5.status,
      sameSubmissionId: r5.json?.data?.id === sampleJob.id,
      passed: (r5.status === 200 || r5.status === 201) && r5.json?.data?.id === sampleJob.id,
    });

    // 6. Conflicting idempotency key (same key + different payload -> 409 IDEMPOTENCY_KEY_REUSED)
    const r6 = await api("POST", "/api/v1/results", {
      token: sampleToken,
      body: {
        electionId: sampleJob.electionId,
        contestId: sampleJob.contestId,
        idempotencyKey: sampleJob.idempotencyKey,
        voterStatistics: { ...sampleJob.voterStatistics, registeredVoters: sampleJob.voterStatistics.registeredVoters + 5 },
        partyVotes: sampleJob.partyVotes,
      },
    });
    checks.push({ test: "idempotency_key_conflict", expectedStatus: 409, actualStatus: r6.status, code: r6.json?.error?.code, passed: r6.status === 409 });

    // 7. Duplicate submission with new idempotency key (409 RESULT_ALREADY_SUBMITTED)
    const r7 = await api("POST", "/api/v1/results", {
      token: sampleToken,
      body: {
        electionId: sampleJob.electionId,
        contestId: sampleJob.contestId,
        idempotencyKey: `neg-dup-${randomUUID()}`,
        voterStatistics: sampleJob.voterStatistics,
        partyVotes: sampleJob.partyVotes,
      },
    });
    checks.push({ test: "duplicate_submission_blocked", expectedStatus: 409, actualStatus: r7.status, code: r7.json?.error?.code, passed: r7.status === 409 });

    // 8. Field admin (State Admin) trying to submit result (403)
    const r8 = await api("POST", "/api/v1/results", {
      token: stateAdminLagos.token,
      body: {
        electionId: state.elections.gov_lagos.id,
        contestId: state.elections.gov_lagos.contests[0].id,
        idempotencyKey: `neg-role-${randomUUID()}`,
        voterStatistics: sampleJob.voterStatistics,
        partyVotes: state.elections.gov_lagos.contests[0].partyIds.map((id) => ({ partyId: id, votes: 0 })),
      },
    });
    checks.push({ test: "state_admin_cannot_submit_result", expectedStatus: 403, actualStatus: r8.status, code: r8.json?.error?.code, passed: r8.status === 403 });

    state.negativeChecks = checks;
    saveState(state);
  }

  // Correction + Soft-Delete workflow on ward_lagos (keeps oracle in exact sync!)
  const wardLagosSubs = Object.entries(state.submissions).filter(([, s]) => s.electionKey === "ward_lagos");
  if (state.correctedSubmissions.length === 0 && wardLagosSubs.length >= 2) {
    const [corrKey, corrSub] = wardLagosSubs[0];
    const newPartyVotes = corrSub.partyVotes.map((pv, i) => ({
      partyId: pv.partyId,
      votes: i === 0 ? 77 : i === 1 ? 33 : i === 2 ? 12 : 0,
    }));
    const newStats = {
      registeredVoters: 300,
      accreditedVoters: 130,
      ballotPapersIssued: 130,
      unusedBallotPapers: 4,
      spoiltBallotPapers: 2,
      rejectedBallots: 4,
    };
    const corrected = dataOf(
      await api("POST", `/api/v1/results/${corrSub.id}/correct`, {
        token: admin.token,
        body: {
          reason: "SYNTHETIC TEST EC8A recount correction verifying reconciliation update.",
          voterStatistics: newStats,
          partyVotes: newPartyVotes,
        },
      }),
      "correctSubmission",
    );
    state.submissions[corrKey] = {
      ...corrSub,
      status: corrected.status,
      version: corrected.version,
      voterStatistics: newStats,
      partyVotes: newPartyVotes,
      totalValidVotes: corrected.totalValidVotes,
      totalVotesCast: corrected.totalVotesCast,
    };
    state.correctedSubmissions.push({
      submissionId: corrected.id,
      version: corrected.version,
      status: corrected.status,
      totalValidVotes: corrected.totalValidVotes,
      totalVotesCast: corrected.totalVotesCast,
    });

    // Soft-delete 2nd submission in ward_lagos and verify exclusion from totals & coverage
    const [delKey, delSub] = wardLagosSubs[1];
    const deleted = dataOf(
      await api("POST", `/api/v1/results/${delSub.id}/delete`, {
        token: admin.token,
        body: { reason: "SYNTHETIC TEST withdrawal/deletion check verifying exclusion from collation." },
      }),
      "deleteSubmission",
    );
    state.submissions[delKey] = { ...delSub, status: deleted.status, version: deleted.version };
    state.deletedSubmissionIds.push(deleted.id);
    saveState(state);
  }

  // -------------------------------------------------------------------------
  // STAGE 5: Evidence & Media Testing (Real Production R2 + Verification Queue)
  // -------------------------------------------------------------------------
  console.log("[Stage 5] Testing real R2 evidence uploads, retries/aborts, queue verification, and access isolation...");
  if (state.evidenceChecks.length === 0) {
    const evTargets = [
      Object.values(state.submissions).find((s) => s.electionKey === "pres_main" && s.stateId === lagos.id),
      Object.values(state.submissions).find((s) => s.electionKey === "gov_lagos"),
      Object.values(state.submissions).find((s) => s.electionKey === "senate_multi" && s.contestIndex === 0),
      Object.values(state.submissions).find((s) => s.electionKey === "ward_gombe"),
    ].filter(Boolean);

    async function uploadOneEvidence(sub, evidenceType, filename, mimeType, bytes) {
      const token = officerTokens.get(sub.pollingUnitId);
      const checksum = sha256Hex(bytes);
      const authz = dataOf(
        await api("POST", "/api/v1/evidence/uploads", {
          token,
          body: {
            submissionId: sub.id,
            evidenceType,
            originalFilename: filename,
            declaredMimeType: mimeType,
            expectedSizeBytes: bytes.length,
            expectedChecksumSha256: checksum,
          },
        }),
        `initEv:${evidenceType}`,
      );

      if (authz.uploadMethod === "DIRECT") {
        const putRes = await fetchWithRetry(authz.presignedPutUrl, {
          method: "PUT",
          headers: authz.putHeaders ?? { "content-type": mimeType },
          body: bytes,
        });
        if (!putRes.ok) {
          throw new Error(`Direct R2 PUT failed: HTTP ${putRes.status} ${await putRes.text()}`);
        }
        const completed = dataOf(
          await api("POST", `/api/v1/evidence/uploads/${authz.uploadId}/complete`, {
            token,
            headers: { "x-upload-token": authz.uploadToken },
            body: { checksumSha256: checksum },
          }),
          `completeEv:${evidenceType}`,
        );
        return { evidenceId: authz.evidenceId, uploadId: authz.uploadId, completed };
      } else {
        // MULTIPART (DECLARATION_VIDEO)
        const partsAuth = dataOf(
          await api("POST", `/api/v1/evidence/uploads/${authz.uploadId}/parts`, {
            token,
            headers: { "x-upload-token": authz.uploadToken },
            body: { partNumbers: [1] },
          }),
          `partsEv:${evidenceType}`,
        );
        const partUrl = partsAuth.parts[0].uploadUrl;
        const putRes = await fetchWithRetry(partUrl, {
          method: "PUT",
          body: bytes,
        });
        if (!putRes.ok) {
          throw new Error(`Multipart R2 PUT failed: HTTP ${putRes.status} ${await putRes.text()}`);
        }
        const etag = putRes.headers.get("etag") ?? "";
        const completed = dataOf(
          await api("POST", `/api/v1/evidence/uploads/${authz.uploadId}/complete`, {
            token,
            headers: { "x-upload-token": authz.uploadToken },
            body: {
              parts: [{ partNumber: 1, etag }],
              checksumSha256: checksum,
            },
          }),
          `completeMp:${evidenceType}`,
        );
        return { evidenceId: authz.evidenceId, uploadId: authz.uploadId, completed };
      }
    }

    // Exercise interrupted/aborted upload + clean retry on evTargets[0]
    let abortRetryCheck = { passed: false };
    {
      const sub = evTargets[0];
      const token = officerTokens.get(sub.pollingUnitId);
      const jpeg = makeSyntheticJpeg(`abort-test-${sub.id}`);
      const initAbort = dataOf(
        await api("POST", "/api/v1/evidence/uploads", {
          token,
          body: {
            submissionId: sub.id,
            evidenceType: "EC8A_IMAGE",
            originalFilename: "sim-interrupted-ec8a.jpg",
            declaredMimeType: "image/jpeg",
            expectedSizeBytes: jpeg.length,
          },
        }),
        "initAbortEv",
      );
      const aborted = await api("POST", `/api/v1/evidence/uploads/${initAbort.uploadId}/abort`, {
        token,
        headers: { "x-upload-token": initAbort.uploadToken },
        body: { reason: "Synthetic interrupted upload simulation" },
      });
      abortRetryCheck = {
        submissionId: sub.id,
        abortedUploadId: initAbort.uploadId,
        abortStatus: aborted.status,
        passed: aborted.status === 200,
      };
    }

    // Concurrent evidence uploads across the 4 submissions (EC8A image + Declaration Video + Supporting PDF)
    const evResults = await Promise.all(
      evTargets.map(async (sub, i) => {
        const [img, vid, doc] = await Promise.all([
          uploadOneEvidence(sub, "EC8A_IMAGE", `sim-ec8a-${i + 1}.jpg`, "image/jpeg", makeSyntheticJpeg(`${sub.id}-${i}`)),
          uploadOneEvidence(sub, "DECLARATION_VIDEO", `sim-declaration-${i + 1}.mp4`, "video/mp4", makeSyntheticMp4(`${sub.id}-${i}`)),
          uploadOneEvidence(sub, "SUPPORTING_DOCUMENT", `sim-support-${i + 1}.pdf`, "application/pdf", makeSyntheticPdf(`${sub.id}-${i}`)),
        ]);
        return {
          submissionId: sub.id,
          electionKey: sub.electionKey,
          pollingUnitId: sub.pollingUnitId,
          stateId: sub.stateId,
          ec8aEvidenceId: img.evidenceId,
          videoEvidenceId: vid.evidenceId,
          docEvidenceId: doc.evidenceId,
        };
      }),
    );

    // Poll until Cloudflare Queue consumer verifies all uploaded evidence (up to 35s)
    console.log("  Waiting for Cloudflare Queue (erms-production-evidence-verify) to verify uploads...");
    for (let attempt = 0; attempt < 18; attempt += 1) {
      await sleep(2000);
      let allVerified = true;
      for (const item of evResults) {
        const list = dataOf(
          await api("GET", `/api/v1/evidence/submissions/${item.submissionId}`, { token: admin.token }),
          `listEv:${item.submissionId}`,
        );
        const byId = Object.fromEntries((list.items ?? []).map((x) => [x.id, x]));
        item.evidenceStatus = list.evidenceStatus;
        item.ec8aStatus = byId[item.ec8aEvidenceId]?.uploadStatus;
        item.videoStatus = byId[item.videoEvidenceId]?.uploadStatus;
        item.docStatus = byId[item.docEvidenceId]?.uploadStatus;
        if (
          item.ec8aStatus !== "VERIFIED" ||
          item.videoStatus !== "VERIFIED" ||
          item.docStatus !== "VERIFIED" ||
          item.evidenceStatus !== "COMPLETE"
        ) {
          allVerified = false;
        }
      }
      if (allVerified) break;
    }

    // Verify evidence access permissions on Lagos submission
    const lagosEv = evResults.find((e) => e.stateId === lagos.id) ?? evResults[0];
    const ownerToken = officerTokens.get(lagosEv.pollingUnitId);
    const peerToken = officerTokens.get(kanoPu.pollingUnitId);
    const permOwner = await api("GET", `/api/v1/evidence/${lagosEv.ec8aEvidenceId}/download`, { token: ownerToken });
    const permPeer = await api("GET", `/api/v1/evidence/${lagosEv.ec8aEvidenceId}/download`, { token: peerToken });
    const permSameState = await api("GET", `/api/v1/evidence/${lagosEv.ec8aEvidenceId}/download`, { token: stateAdminLagos.token });
    const permCrossState = await api("GET", `/api/v1/evidence/${lagosEv.ec8aEvidenceId}/download`, { token: stateAdminKano.token });
    const permSuper = await api("GET", `/api/v1/evidence/${lagosEv.ec8aEvidenceId}/download`, { token: admin.token });

    state.evidenceChecks = [
      { type: "abort_retry", ...abortRetryCheck },
      ...evResults.map((r) => ({
        type: "upload_verify",
        ...r,
        passed:
          r.ec8aStatus === "VERIFIED" &&
          r.videoStatus === "VERIFIED" &&
          r.docStatus === "VERIFIED" &&
          r.evidenceStatus === "COMPLETE",
      })),
      {
        type: "access_permissions",
        evidenceId: lagosEv.ec8aEvidenceId,
        ownerStatus: permOwner.status,
        peerOfficerStatus: permPeer.status,
        sameStateAdminStatus: permSameState.status,
        crossStateAdminStatus: permCrossState.status,
        superAdminStatus: permSuper.status,
        passed:
          permOwner.status === 200 &&
          permPeer.status === 403 &&
          permSameState.status === 200 &&
          permCrossState.status === 403 &&
          permSuper.status === 200,
      },
    ];
    saveState(state);
  }
  console.log("  Evidence checks:", state.evidenceChecks.map((e) => `${e.type}:${e.passed}`).join(", "));

  // -------------------------------------------------------------------------
  // STAGE 6: Account Isolation & Field-Role Jurisdiction Checks
  // -------------------------------------------------------------------------
  console.log("[Stage 6] Verifying account isolation, identical names, and role jurisdiction clamping...");
  if (state.isolationChecks.length === 0) {
    const iso = [];
    // Identical fullName officers
    const identicalOfficers = Object.values(state.officers).filter((o) => o.fullName === "SIM TEST Identical Officer");
    if (identicalOfficers.length >= 2) {
      const [o1, o2] = identicalOfficers;
      const t1 = officerTokens.get(o1.pollingUnitId);
      const t2 = officerTokens.get(o2.pollingUnitId);
      const my1 = dataOf(await api("GET", "/api/v1/results/my-submissions?pageSize=50", { token: t1 }), "my1");
      const my2 = dataOf(await api("GET", "/api/v1/results/my-submissions?pageSize=50", { token: t2 }), "my2");
      const s1Ids = my1.items.map((x) => x.id);
      const s2Ids = my2.items.map((x) => x.id);
      const overlap = s1Ids.filter((id) => s2Ids.includes(id));
      const crossRead = s2Ids[0]
        ? await api("GET", `/api/v1/results/${s2Ids[0]}`, { token: t1 })
        : { status: 403 };
      iso.push({
        test: "identical_name_officers_isolated",
        officer1: { id: o1.userId, loginId: o1.loginId, pu: o1.pollingUnitId, count: s1Ids.length },
        officer2: { id: o2.userId, loginId: o2.loginId, pu: o2.pollingUnitId, count: s2Ids.length },
        overlapCount: overlap.length,
        crossReadStatus: crossRead.status,
        passed:
          o1.userId !== o2.userId &&
          o1.loginId !== o2.loginId &&
          s1Ids.length > 0 &&
          s2Ids.length > 0 &&
          overlap.length === 0 &&
          crossRead.status === 403 &&
          my1.items.every((x) => x.submittedByUserId === o1.userId && x.pollingUnitId === o1.pollingUnitId) &&
          my2.items.every((x) => x.submittedByUserId === o2.userId && x.pollingUnitId === o2.pollingUnitId),
      });
    }

    // Lagos State Admin sees ONLY Lagos submissions even if requesting Kano stateId!
    const lagosAdminList = dataOf(
      await api("GET", `/api/v1/results/admin?electionId=${state.elections.pres_main.id}&pageSize=100`, {
        token: stateAdminLagos.token,
      }),
      "lagosAdminList",
    );
    const lagosAdminCrossAttempt = await api(
      "GET",
      `/api/v1/results/admin?electionId=${state.elections.pres_main.id}&stateId=${kano.id}`,
      { token: stateAdminLagos.token },
    );
    iso.push({
      test: "state_admin_lagos_isolation",
      totalVisible: lagosAdminList.total,
      allInLagos: lagosAdminList.items.every((x) => x.stateId === lagos.id),
      crossStateQueryStatus: lagosAdminCrossAttempt.status,
      passed:
        lagosAdminList.total > 0 &&
        lagosAdminList.items.every((x) => x.stateId === lagos.id) &&
        lagosAdminCrossAttempt.status === 403,
    });

    // Kano State Admin sees ONLY Kano submissions
    const kanoAdminList = dataOf(
      await api("GET", `/api/v1/results/admin?electionId=${state.elections.pres_main.id}&pageSize=100`, {
        token: stateAdminKano.token,
      }),
      "kanoAdminList",
    );
    iso.push({
      test: "state_admin_kano_isolation",
      totalVisible: kanoAdminList.total,
      allInKano: kanoAdminList.items.every((x) => x.stateId === kano.id),
      passed: kanoAdminList.total > 0 && kanoAdminList.items.every((x) => x.stateId === kano.id),
    });

    // LGA Admin sees ONLY their LGA
    const lgaAdminList = dataOf(
      await api("GET", `/api/v1/results/admin?electionId=${state.elections.gov_lagos.id}&pageSize=100`, {
        token: lgaAdminLagos.token,
      }),
      "lgaAdminList",
    );
    iso.push({
      test: "lga_admin_isolation",
      totalVisible: lgaAdminList.total,
      allInLga: lgaAdminList.items.every((x) => x.lgaId === lagos.lgas[0].id),
      passed: lgaAdminList.total > 0 && lgaAdminList.items.every((x) => x.lgaId === lagos.lgas[0].id),
    });

    // Ward Supervisor sees ONLY their Ward
    const wardSupList = dataOf(
      await api("GET", `/api/v1/results/admin?electionId=${state.elections.ward_gombe.id}&pageSize=100`, {
        token: wardSupGombe.token,
      }),
      "wardSupList",
    );
    iso.push({
      test: "ward_supervisor_isolation",
      totalVisible: wardSupList.total,
      allInWard: wardSupList.items.every((x) => x.wardId === gombe.lgas[0].wards[0].id),
      passed:
        wardSupList.total > 0 &&
        wardSupList.items.every((x) => x.wardId === gombe.lgas[0].wards[0].id),
    });

    // Field Admin cannot publish or correct
    const nonSuperPub = await api("POST", "/api/v1/publications", {
      token: stateAdminLagos.token,
      body: { electionId: state.elections.gov_lagos.id, contestId: state.elections.gov_lagos.contests[0].id },
    });
    const nonSuperDash = await api("GET", "/api/v1/dashboard/overview", {
      token: stateAdminLagos.token,
    });
    iso.push({
      test: "field_admin_blocked_from_super_admin_actions",
      publishStatus: nonSuperPub.status,
      dashboardStatus: nonSuperDash.status,
      passed: nonSuperPub.status === 403 && nonSuperDash.status === 403,
    });

    state.isolationChecks = iso;
    saveState(state);
  }
  console.log("  Isolation checks:", state.isolationChecks.map((x) => `${x.test}:${x.passed}`).join(", "));

  // -------------------------------------------------------------------------
  // STAGE 7: Publish 14 Synthetic Elections (16 Contests) + Test Withdraw Control
  // -------------------------------------------------------------------------
  console.log("[Stage 7] Publishing 14 synthetic elections (16 contests) and testing withdraw control...");
  for (const spec of electionSpecs) {
    const el = state.elections[spec.key];
    if (spec.publish === true) {
      for (const contest of el.contests) {
        const pubKey = `${spec.key}:${contest.id}`;
        if (!state.publications[pubKey]) {
          const pubRes = await api("POST", "/api/v1/publications", {
            token: admin.token,
            body: {
              electionId: el.id,
              contestId: contest.id,
              includeReportingProgress: true,
              includePublicEvidence: Boolean(spec.includePublicEvidence),
            },
          });
          if (pubRes.status === 201) {
            const pub = dataOf(pubRes, `publish:${pubKey}`);
            state.publications[pubKey] = { id: pub.id, status: pub.status, electionId: el.id, contestId: contest.id };
          } else if (pubRes.status === 409) {
            state.publications[pubKey] = { id: "already-published", status: "PUBLISHED", electionId: el.id, contestId: contest.id };
          } else {
            dataOf(pubRes, `publish:${pubKey}`);
          }
        }
      }
    } else if (spec.publish === "withdraw" && !state.withdrawnCheck) {
      const contest = el.contests[0];
      const pub = dataOf(
        await api("POST", "/api/v1/publications", {
          token: admin.token,
          body: {
            electionId: el.id,
            contestId: contest.id,
            includeReportingProgress: true,
            includePublicEvidence: false,
          },
        }),
        "publishWithdrawnCtrl",
      );
      const visibleRes = await api(
        "GET",
        `/api/v1/public/elections/${el.id}/contests/${contest.id}/results?level=national`,
      );
      const withdrawn = dataOf(
        await api("POST", `/api/v1/publications/${pub.id}/withdraw`, {
          token: admin.token,
          body: { reason: "SYNTHETIC TEST withdrawal verification for public portal isolation." },
        }),
        "withdrawCtrl",
      );
      const hiddenRes = await api(
        "GET",
        `/api/v1/public/elections/${el.id}/contests/${contest.id}/results?level=national`,
      );
      state.withdrawnCheck = {
        electionId: el.id,
        publicationId: pub.id,
        statusBeforeWithdraw: visibleRes.status,
        withdrawnStatus: withdrawn.status,
        statusAfterWithdraw: hiddenRes.status,
        passed: visibleRes.status === 200 && hiddenRes.status === 404,
      };
    } else if (spec.publish === false && !state.unpublishedCheck) {
      const contest = el.contests[0];
      const hiddenRes = await api(
        "GET",
        `/api/v1/public/elections/${el.id}/contests/${contest.id}/results?level=national`,
      );
      const hiddenDetail = await api("GET", `/api/v1/public/elections/${el.id}`);
      state.unpublishedCheck = {
        electionId: el.id,
        resultsStatus: hiddenRes.status,
        detailStatus: hiddenDetail.status,
        passed: hiddenRes.status === 404 && hiddenDetail.status === 404,
      };
    }
  }
  saveState(state);

  // Verify public evidence exposure (EC8A shown, video NOT exposed!)
  const pubEvTarget = state.evidenceChecks.find((e) => e.type === "upload_verify" && e.electionKey === "pres_main");
  let publicEvidenceCheck = null;
  if (pubEvTarget) {
    const pubEvRes = await api(
      "GET",
      `/api/v1/public/elections/${state.elections.pres_main.id}/contests/${state.elections.pres_main.contests[0].id}/polling-units/${pubEvTarget.pollingUnitId}/evidence`,
    );
    const pubEvData = dataOf(pubEvRes, "publicEvidence");
    publicEvidenceCheck = {
      pollingUnitId: pubEvTarget.pollingUnitId,
      itemCount: pubEvData.items.length,
      containsEc8a: pubEvData.items.some((x) => x.id === pubEvTarget.ec8aEvidenceId),
      leaksVideo: pubEvData.items.some((x) => x.id === pubEvTarget.videoEvidenceId),
      passed:
        pubEvData.items.some((x) => x.id === pubEvTarget.ec8aEvidenceId) &&
        !pubEvData.items.some((x) => x.id === pubEvTarget.videoEvidenceId),
    };
  }

  // -------------------------------------------------------------------------
  // STAGE 8: Full Independent Multi-Level Reconciliation (Oracle === D1 === Collation === Public)
  // -------------------------------------------------------------------------
  console.log("[Stage 8] Running full independent multi-level reconciliation for all 16 elections / 18 contests...");

  function computeOracle(subs) {
    const active = subs.filter((s) => s.status === "SUBMITTED" || s.status === "CORRECTED");
    const partyTotals = {};
    let registered = 0, accredited = 0, issued = 0, unused = 0, spoilt = 0, rejected = 0, valid = 0, cast = 0;
    const puSet = new Set();
    for (const s of active) {
      puSet.add(s.pollingUnitId);
      registered += s.voterStatistics.registeredVoters;
      accredited += s.voterStatistics.accreditedVoters;
      issued += s.voterStatistics.ballotPapersIssued;
      unused += s.voterStatistics.unusedBallotPapers;
      spoilt += s.voterStatistics.spoiltBallotPapers;
      rejected += s.voterStatistics.rejectedBallots;
      let subValid = 0;
      for (const pv of s.partyVotes) {
        partyTotals[pv.partyId] = (partyTotals[pv.partyId] ?? 0) + pv.votes;
        subValid += pv.votes;
      }
      valid += subValid;
      cast += subValid + s.voterStatistics.rejectedBallots;
    }
    return {
      submittedPus: puSet.size,
      registered,
      accredited,
      issued,
      unused,
      spoilt,
      rejected,
      valid,
      cast,
      partyTotals,
    };
  }

  function partyMapsMatch(oracleParties, apiPartyResults) {
    const apiMap = Object.fromEntries(apiPartyResults.map((r) => [r.partyId, Number(r.votes)]));
    const keys = new Set([...Object.keys(oracleParties), ...Object.keys(apiMap)]);
    for (const k of keys) {
      if ((oracleParties[k] ?? 0) !== (apiMap[k] ?? 0)) return false;
    }
    return true;
  }

  const allSubs = Object.values(state.submissions);
  for (const spec of electionSpecs) {
    const el = state.elections[spec.key];
    for (let cIdx = 0; cIdx < el.contests.length; cIdx += 1) {
      const contest = el.contests[cIdx];
      const contestSubs = allSubs.filter((s) => s.electionId === el.id && s.contestId === contest.id);
      const activeSubs = contestSubs.filter((s) => s.status !== "DELETED");
      const oracle = computeOracle(contestSubs);

      // Direct D1 SQL check
      const [dbRow] = await d1(
        `SELECT COUNT(DISTINCT polling_unit_id) AS submittedPus,
                COUNT(*) AS activeRows,
                COALESCE(SUM(registered_voters), 0) AS registered,
                COALESCE(SUM(accredited_voters), 0) AS accredited,
                COALESCE(SUM(rejected_ballots), 0) AS rejected,
                COALESCE(SUM(total_valid_votes), 0) AS valid,
                COALESCE(SUM(total_votes_cast), 0) AS castVotes
         FROM result_submissions
         WHERE election_id = '${el.id}' AND contest_id = '${contest.id}'
           AND status IN ('SUBMITTED', 'CORRECTED')`,
      );
      const dbParties = await d1(
        `SELECT rpv.party_id AS partyId, COALESCE(SUM(rpv.votes), 0) AS votes
         FROM result_submissions rs
         JOIN result_party_votes rpv ON rpv.submission_id = rs.id
         WHERE rs.election_id = '${el.id}' AND rs.contest_id = '${contest.id}'
           AND rs.status IN ('SUBMITTED', 'CORRECTED')
         GROUP BY rpv.party_id`,
      );

      // Collation API national summary
      const colNat = dataOf(
        await api(
          "GET",
          `/api/v1/collation/summary?electionId=${el.id}&contestId=${contest.id}&level=national`,
          { token: admin.token },
        ),
        `collationNat:${spec.key}:${cIdx}`,
      );

      // Verify state -> LGA -> Ward -> PU rollup sums equal national!
      const uniqueStateIds = [...new Set(activeSubs.map((s) => s.stateId))];
      let sumStateValid = 0;
      let sumStateCast = 0;
      let sumStatePus = 0;
      for (const stId of uniqueStateIds) {
        const colSt = dataOf(
          await api(
            "GET",
            `/api/v1/collation/summary?electionId=${el.id}&contestId=${contest.id}&level=state&stateId=${stId}`,
            { token: admin.token },
          ),
          `collationSt:${spec.key}:${stId}`,
        );
        const stOracle = computeOracle(activeSubs.filter((s) => s.stateId === stId));
        if (
          colSt.voterStatistics.totalValidVotes !== stOracle.valid ||
          colSt.coverage.submittedPollingUnits !== stOracle.submittedPus
        ) {
          throw new Error(`State rollup mismatch for ${spec.key} state ${stId}`);
        }
        sumStateValid += colSt.voterStatistics.totalValidVotes;
        sumStateCast += colSt.voterStatistics.totalVotesCast;
        sumStatePus += colSt.coverage.submittedPollingUnits;
      }

      // Also spot-check LGA -> Ward -> PU rollup on the first covered state/LGA/Ward/PU
      const sampleSub = activeSubs[0];
      let hierarchyMatches = true;
      if (sampleSub) {
        const lgaSubs = activeSubs.filter((s) => s.lgaId === sampleSub.lgaId);
        const wardSubs = activeSubs.filter((s) => s.wardId === sampleSub.wardId);
        const puSubs = activeSubs.filter((s) => s.pollingUnitId === sampleSub.pollingUnitId);
        const [colLga, colWard, colPu] = await Promise.all([
          api("GET", `/api/v1/collation/summary?electionId=${el.id}&contestId=${contest.id}&level=lga&lgaId=${sampleSub.lgaId}`, { token: admin.token }).then((r) => dataOf(r)),
          api("GET", `/api/v1/collation/summary?electionId=${el.id}&contestId=${contest.id}&level=ward&wardId=${sampleSub.wardId}`, { token: admin.token }).then((r) => dataOf(r)),
          api("GET", `/api/v1/collation/summary?electionId=${el.id}&contestId=${contest.id}&level=polling_unit&pollingUnitId=${sampleSub.pollingUnitId}`, { token: admin.token }).then((r) => dataOf(r)),
        ]);
        const lgaOr = computeOracle(lgaSubs);
        const wardOr = computeOracle(wardSubs);
        const puOr = computeOracle(puSubs);
        hierarchyMatches =
          colLga.voterStatistics.totalValidVotes === lgaOr.valid &&
          colLga.coverage.submittedPollingUnits === lgaOr.submittedPus &&
          colWard.voterStatistics.totalValidVotes === wardOr.valid &&
          colWard.coverage.submittedPollingUnits === wardOr.submittedPus &&
          colPu.voterStatistics.totalValidVotes === puOr.valid &&
          colPu.coverage.submittedPollingUnits === puOr.submittedPus;
      }

      // Public API check for published elections (national + region + state + lga + ward + PU)
      let publicCheck = { published: false, matched: true };
      if (spec.publish === true) {
        const pubNat = dataOf(
          await api(
            "GET",
            `/api/v1/public/elections/${el.id}/contests/${contest.id}/results?level=national`,
          ),
          `pubNat:${spec.key}:${cIdx}`,
        );
        const pubSt = dataOf(
          await api(
            "GET",
            `/api/v1/public/elections/${el.id}/contests/${contest.id}/results?level=state&stateId=${sampleSub.stateId}`,
          ),
          `pubSt:${spec.key}:${cIdx}`,
        );
        const pubPu = dataOf(
          await api(
            "GET",
            `/api/v1/public/elections/${el.id}/contests/${contest.id}/results?level=polling_unit&pollingUnitId=${sampleSub.pollingUnitId}`,
          ),
          `pubPu:${spec.key}:${cIdx}`,
        );
        const stOr = computeOracle(activeSubs.filter((s) => s.stateId === sampleSub.stateId));
        const puOr = computeOracle([sampleSub]);
        const pubNatMatch =
          pubNat.voterStatistics.totalValidVotes === oracle.valid &&
          pubNat.voterStatistics.totalVotesCast === oracle.cast &&
          pubNat.voterStatistics.registeredVoters === oracle.registered &&
          pubNat.voterStatistics.accreditedVoters === oracle.accredited &&
          pubNat.voterStatistics.rejectedBallots === oracle.rejected &&
          pubNat.coverage.publishedPollingUnits === oracle.submittedPus &&
          pubNat.coverage.expectedPollingUnits === colNat.coverage.expectedPollingUnits &&
          pubNat.coverage.unpublishedPollingUnits ===
            Math.max(0, colNat.coverage.expectedPollingUnits - oracle.submittedPus) &&
          partyMapsMatch(oracle.partyTotals, pubNat.partyResults);
        const pubDrillMatch =
          pubSt.voterStatistics.totalValidVotes === stOr.valid &&
          pubSt.coverage.publishedPollingUnits === stOr.submittedPus &&
          pubPu.voterStatistics.totalValidVotes === puOr.valid &&
          pubPu.coverage.publishedPollingUnits === 1;
        publicCheck = {
          published: true,
          matched: pubNatMatch && pubDrillMatch,
          expectedPollingUnits: pubNat.coverage.expectedPollingUnits,
          publishedPollingUnits: pubNat.coverage.publishedPollingUnits,
          unpublishedPollingUnits: pubNat.coverage.unpublishedPollingUnits,
          coveragePercent: pubNat.coverage.coveragePercent,
          leadingParty: pubNat.leadingParty?.partyAcronym ?? "TIE/NONE",
          leadingVotes: pubNat.leadingParty?.votes ?? 0,
          publicUrl: `https://erms-public-web.vercel.app/results/${el.id}?contest=${contest.id}&loc=national`,
        };
      }

      const dbMatches =
        Number(dbRow.submittedPus) === oracle.submittedPus &&
        Number(dbRow.activeRows) === oracle.submittedPus && // no double count!
        Number(dbRow.valid) === oracle.valid &&
        Number(dbRow.castVotes) === oracle.cast &&
        Number(dbRow.registered) === oracle.registered &&
        Number(dbRow.accredited) === oracle.accredited &&
        Number(dbRow.rejected) === oracle.rejected &&
        partyMapsMatch(oracle.partyTotals, dbParties);

      const colMatches =
        colNat.voterStatistics.totalValidVotes === oracle.valid &&
        colNat.voterStatistics.totalVotesCast === oracle.cast &&
        colNat.voterStatistics.registeredVoters === oracle.registered &&
        colNat.voterStatistics.accreditedVoters === oracle.accredited &&
        colNat.voterStatistics.rejectedBallots === oracle.rejected &&
        colNat.coverage.submittedPollingUnits === oracle.submittedPus &&
        colNat.coverage.outstandingPollingUnits ===
          Math.max(0, colNat.coverage.expectedPollingUnits - oracle.submittedPus) &&
        partyMapsMatch(oracle.partyTotals, colNat.partyResults) &&
        sumStateValid === oracle.valid &&
        sumStateCast === oracle.cast &&
        sumStatePus === oracle.submittedPus &&
        hierarchyMatches;

      report.reconciliation.push({
        electionKey: spec.key,
        electionId: el.id,
        electionName: el.name,
        electionType: el.electionType,
        coverageLevel: el.coverageLevel,
        contestId: contest.id,
        contestName: contest.name,
        statesCovered: uniqueStateIds.length,
        expectedPollingUnits: colNat.coverage.expectedPollingUnits,
        submittedPollingUnits: oracle.submittedPus,
        outstandingPollingUnits: colNat.coverage.outstandingPollingUnits,
        coveragePercent: colNat.coverage.coveragePercent,
        registeredVoters: oracle.registered,
        accreditedVoters: oracle.accredited,
        validVotes: oracle.valid,
        rejectedBallots: oracle.rejected,
        totalVotesCast: oracle.cast,
        partyBreakdown: colNat.partyResults.map((r) => ({
          acronym: r.partyAcronym,
          votes: r.votes,
          percentage: r.percentage,
        })),
        dbMatchesOracle: dbMatches,
        collationMatchesOracle: colMatches,
        publicMatchesOracle: publicCheck.matched,
        public: publicCheck,
        reconciled: dbMatches && colMatches && publicCheck.matched,
      });
    }
  }

  // Verify original Test Election is 100% untouched!
  const origAfterRes = await api(
    "GET",
    `/api/v1/public/elections/${PUBLISHED_TEST_ELECTION}/contests/${PUBLISHED_TEST_CONTEST}/results?level=national`,
  );
  const origAfter = dataOf(origAfterRes, "originalTestAfter");
  report.originalTestElectionAfter = {
    status: origAfterRes.status,
    publishedPollingUnits: origAfter.coverage?.publishedPollingUnits,
    expectedPollingUnits: origAfter.coverage?.expectedPollingUnits,
    totalValidVotes: origAfter.voterStatistics?.totalValidVotes,
    totalVotesCast: origAfter.voterStatistics?.totalVotesCast,
    leadingParty: origAfter.leadingParty?.partyAcronym,
    leadingVotes: origAfter.leadingParty?.votes,
    unchanged:
      origAfter.coverage?.publishedPollingUnits === report.originalTestElectionBefore.publishedPollingUnits &&
      origAfter.voterStatistics?.totalValidVotes === report.originalTestElectionBefore.totalValidVotes &&
      origAfter.leadingParty?.votes === report.originalTestElectionBefore.leadingVotes,
  };

  // Verify public elections list contains all 14 published synthetic elections + original Test Election (and NOT unpublished/withdrawn)
  const pubList = dataOf(await api("GET", "/api/v1/public/elections?page=1&pageSize=50"), "pubList");
  const pubIds = new Set(pubList.items.map((x) => x.id));
  const expectedPubIds = electionSpecs.filter((s) => s.publish === true).map((s) => state.elections[s.key].id);
  report.publicationChecks = {
    totalPublicElections: pubList.total,
    all14SyntheticListed: expectedPubIds.every((id) => pubIds.has(id)),
    originalTestElectionListed: pubIds.has(PUBLISHED_TEST_ELECTION),
    unpublishedExcluded: !pubIds.has(state.elections.ctrl_unpublished.id),
    withdrawnExcluded: !pubIds.has(state.elections.ctrl_withdrawn.id),
    withdrawnLifecycleCheck: state.withdrawnCheck,
    unpublishedControlCheck: state.unpublishedCheck,
    publicEvidenceCheck,
  };

  // Verify Super Admin Dashboard Overview API
  const dashOverview = dataOf(
    await api("GET", "/api/v1/dashboard/overview", { token: admin.token }),
    "dashOverview",
  );
  report.dashboardVerification = {
    electionsTotal: dashOverview.elections.total,
    electionsByStatus: dashOverview.elections.byStatus,
    electionsByType: dashOverview.elections.byType,
    publications: dashOverview.publications,
    evidence: dashOverview.evidence,
    submissionsTotal: dashOverview.submissions.total,
    submissionsByStatus: dashOverview.submissions.byStatus,
    statesWithSubmissions: dashOverview.submissionsByState?.length ?? 0,
    electionsWithSubmissions: (dashOverview.submissionsByElection ?? []).filter((e) => e.submissionCount > 0).length,
  };

  // Direct D1 relational chain verification
  const [chainRow] = await d1(
    `SELECT
       COUNT(DISTINCT rs.election_id) AS elections,
       COUNT(DISTINCT s.id) AS states,
       COUNT(DISTINCT l.id) AS lgas,
       COUNT(DISTINCT w.id) AS wards,
       COUNT(DISTINCT pu.id) AS pollingUnits,
       COUNT(rs.id) AS totalSubmissions,
       SUM(CASE WHEN rs.status = 'SUBMITTED' THEN 1 ELSE 0 END) AS submittedCount,
       SUM(CASE WHEN rs.status = 'CORRECTED' THEN 1 ELSE 0 END) AS correctedCount,
       SUM(CASE WHEN rs.status = 'DELETED' THEN 1 ELSE 0 END) AS deletedCount,
       SUM(CASE WHEN rs.status IN ('SUBMITTED', 'CORRECTED') THEN rs.total_valid_votes ELSE 0 END) AS totalValidVotes
     FROM result_submissions rs
     JOIN geo_polling_units pu ON pu.id = rs.polling_unit_id
     JOIN geo_wards w ON w.id = pu.ward_id
     JOIN geo_lgas l ON l.id = w.lga_id
     JOIN geo_states s ON s.id = l.state_id`,
  );
  const [evChainRow] = await d1(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN upload_status = 'VERIFIED' AND verification_status = 'PASSED' THEN 1 ELSE 0 END) AS verified,
            SUM(CASE WHEN upload_status = 'DELETED' OR upload_status = 'FAILED' THEN 1 ELSE 0 END) AS failedOrDeleted
     FROM submission_evidence`,
  );
  report.databaseVerification = {
    submissionsChain: chainRow,
    evidenceChain: evChainRow,
  };

  // -------------------------------------------------------------------------
  // STAGE 9: Concurrent Read Load Tests on Public Results APIs (10, 25, 50)
  // -------------------------------------------------------------------------
  console.log("[Stage 9] Running concurrent read load tests on National, Region, State, and Multi-Election APIs...");
  async function benchEndpoint(label, urlPath, concurrencyLevel) {
    const t0 = Date.now();
    const results = await Promise.all(
      Array.from({ length: concurrencyLevel }, async () => {
        const s = Date.now();
        try {
          const r = await fetchWithRetry(`${API}${urlPath}`, { method: "GET" }, 2);
          const body = await r.text();
          return {
            status: r.status,
            ms: Date.now() - s,
            cache: r.headers.get("x-cache") ?? "none",
            err: r.status >= 400 ? body.slice(0, 160) : null,
          };
        } catch (e) {
          return { status: 0, ms: Date.now() - s, cache: "err", err: String(e.cause || e) };
        }
      }),
    );
    const statusCounts = {};
    const cacheCounts = {};
    for (const r of results) {
      statusCounts[r.status] = (statusCounts[r.status] ?? 0) + 1;
      cacheCounts[r.cache] = (cacheCounts[r.cache] ?? 0) + 1;
    }
    return {
      label,
      urlPath,
      concurrency: concurrencyLevel,
      wallMs: Date.now() - t0,
      statusCounts,
      cacheCounts,
      http500Count: statusCounts[500] ?? 0,
      latency: statsSummary(results.map((r) => r.ms)),
      sampleError: results.find((r) => r.err)?.err ?? null,
    };
  }

  const presMain = state.elections.pres_main;
  const govLagos = state.elections.gov_lagos;
  const senateMulti = state.elections.senate_multi;

  // Warm once then burst at 10, 25, 50
  const benchmarks = [];
  benchmarks.push(await benchEndpoint("public_elections_list_c25", "/api/v1/public/elections?page=1&pageSize=50", 25));
  benchmarks.push(
    await benchEndpoint(
      "national_test_election_c25",
      `/api/v1/public/elections/${PUBLISHED_TEST_ELECTION}/contests/${PUBLISHED_TEST_CONTEST}/results?level=national`,
      25,
    ),
  );
  benchmarks.push(
    await benchEndpoint(
      "national_sim_presidential_c25",
      `/api/v1/public/elections/${presMain.id}/contests/${presMain.contests[0].id}/results?level=national`,
      25,
    ),
  );
  benchmarks.push(
    await benchEndpoint(
      "national_sim_presidential_c50",
      `/api/v1/public/elections/${presMain.id}/contests/${presMain.contests[0].id}/results?level=national`,
      50,
    ),
  );
  benchmarks.push(
    await benchEndpoint(
      "region_north_west_c25",
      `/api/v1/public/elections/${presMain.id}/contests/${presMain.contests[0].id}/results?level=region&regionId=north-west`,
      25,
    ),
  );
  benchmarks.push(
    await benchEndpoint(
      "state_lagos_governorship_c25",
      `/api/v1/public/elections/${govLagos.id}/contests/${govLagos.contests[0].id}/results?level=state&stateId=${lagos.id}`,
      25,
    ),
  );
  benchmarks.push(
    await benchEndpoint(
      "senate_contest_coverage_c25",
      `/api/v1/public/elections/${senateMulti.id}/contests/${senateMulti.contests[0].id}/results?level=national`,
      25,
    ),
  );
  report.concurrencyBenchmarks = benchmarks;

  // Final summary fields
  report.geographySummary = {
    statesCount: TARGET_STATES.length,
    zonesCount: uniqueRegions.size,
    lgasCount: uniqueLgas.size,
    wardsCount: uniqueWards.size,
    pollingUnitsSampled: allSampledPus.length,
    pollingUnitsWithSubmissions: new Set(allSubs.filter((s) => s.status !== "DELETED").map((s) => s.pollingUnitId)).size,
  };
  report.electionsCreated = electionSpecs.map((s) => ({
    key: s.key,
    ...state.elections[s.key],
    published: s.publish === true,
  }));
  report.accountsSummary = {
    fieldAdminsCreated: Object.keys(state.admins).length,
    pollingUnitOfficersCreated: Object.keys(state.officers).length,
    totalSyntheticAccounts: Object.keys(state.admins).length + Object.keys(state.officers).length,
    identicalNameOfficersCount: Object.values(state.officers).filter((o) => o.fullName === "SIM TEST Identical Officer").length,
  };
  report.submissionMetrics = {
    planned: jobs.length,
    acceptedTotal: allSubs.length,
    activeCount: allSubs.filter((s) => s.status !== "DELETED").length,
    correctedCount: allSubs.filter((s) => s.status === "CORRECTED").length,
    deletedCount: allSubs.filter((s) => s.status === "DELETED").length,
    failedThisRun: failedSubmissions,
    wallMsThisRun: submitWallMs,
    latency: statsSummary(submissionLatencies),
  };
  report.negativeTests = state.negativeChecks;
  report.evidenceTests = state.evidenceChecks;
  report.isolationTests = state.isolationChecks;
  report.finishedAt = new Date().toISOString();

  report.allChecksPassed =
    report.originalTestElectionAfter.unchanged &&
    report.reconciliation.every((r) => r.reconciled) &&
    report.negativeTests.every((t) => t.passed) &&
    report.evidenceTests.every((t) => t.passed) &&
    report.isolationTests.every((t) => t.passed) &&
    report.publicationChecks.all14SyntheticListed &&
    report.publicationChecks.originalTestElectionListed &&
    report.publicationChecks.unpublishedExcluded &&
    report.publicationChecks.withdrawnExcluded &&
    report.publicationChecks.withdrawnLifecycleCheck?.passed &&
    report.publicationChecks.unpublishedControlCheck?.passed &&
    (report.publicationChecks.publicEvidenceCheck?.passed ?? true) &&
    report.concurrencyBenchmarks.every((b) => b.http500Count === 0);

  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`\n=== DONE! allChecksPassed=${report.allChecksPassed} ===`);
  console.log(`Report written to ${reportPath}`);
  if (!report.allChecksPassed) {
    console.error("Some checks did not pass! Inspect report for details.");
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("Simulation failed:", err);
  process.exit(1);
});
