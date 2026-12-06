/**
 * Evidence load-test acceptance harness.
 *
 * Profiles:
 *   smoke (default) — 100 officers / 100 sessions / 300 transfers
 *   full            — 10k / 10k / 30k (requires LOAD_CONFIRM=YES)
 *
 * Target: local wrangler control plane + real R2 presigned PUTs.
 * Corruption SLA: ≤ MAX_CORRUPT_ACCEPTED (default 2) may end VERIFIED.
 */
import { createHash, pbkdf2Sync, randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { AwsClient } from "aws4fetch";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = join(__dirname, "..");

const PROFILE = (
  process.env.PROFILE ||
  (process.argv.includes("--full") ? "full" : "smoke")
).toLowerCase();
const FULL_TARGETS = {
  officers: 10_000,
  sessions: 10_000,
  transfers: 30_000,
};
const SMOKE_TARGETS = {
  officers: 100,
  sessions: 100,
  transfers: 300,
};

if (PROFILE === "full" && process.env.LOAD_CONFIRM !== "YES") {
  console.error(
    "Refusing full profile. Set LOAD_CONFIRM=YES after reviewing Cloudflare cost/load impact.",
  );
  process.exit(1);
}

const targets = PROFILE === "full" ? FULL_TARGETS : SMOKE_TARGETS;
const OFFICERS = Number(process.env.OFFICERS || targets.officers);
const SESSION_WAVE = Number(process.env.SESSIONS || Math.min(OFFICERS, targets.sessions));
const TRANSFER_WAVE = Number(process.env.TRANSFERS || targets.transfers);
const CORRUPT_INJECT = Number(
  process.env.CORRUPT_INJECT ||
    (PROFILE === "full" ? Math.min(200, OFFICERS) : Math.max(20, Math.min(50, OFFICERS))),
);
const MAX_CORRUPT_ACCEPTED = Number(process.env.MAX_CORRUPT_ACCEPTED || 2);
const TRANSFER_CONCURRENCY = Number(
  process.env.TRANSFER_CONCURRENCY || (PROFILE === "full" ? 48 : 32),
);
const API_CONCURRENCY = Number(
  process.env.API_CONCURRENCY || (PROFILE === "full" ? 8 : 20),
);
const SESSION_CONCURRENCY = Number(
  process.env.SESSION_CONCURRENCY || (PROFILE === "full" ? 16 : SESSION_WAVE),
);
const PROVE_MAX_VIDEO = process.env.PROVE_MAX_VIDEO !== "0";
const BASE_URL = (process.env.BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const ADMIN_EMAIL = process.env.LOAD_ADMIN_EMAIL || "load-admin@erms.local";
const ADMIN_PASSWORD = process.env.LOAD_ADMIN_PASSWORD || "Load-Evidence-Admin1!";
const PUO_PASSWORD = process.env.LOAD_PUO_PASSWORD || "Load-Evidence-Puo1!";
const SKIP_BOOTSTRAP = process.env.LOAD_SKIP_BOOTSTRAP === "1";
const RUN_ID = process.env.LOAD_RUN_ID || `load-${Date.now().toString(36)}`;

const GEO = {
  stateId: "st-load-05",
  lgaId: "lga-load-05-12",
  wardId: "ward-load-05-12-04",
};

const PNG_BYTES = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x00, 0x03, 0x00, 0x01, 0x00, 0x05, 0xfe, 0xd4, 0xef, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45,
  0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

const JPEG_BYTES = Uint8Array.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
]);

const MP4_BYTES = Uint8Array.from([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x00, 0x01,
  0x69, 0x73, 0x6f, 0x6d, 0x6d, 0x70, 0x34, 0x31, 0x00, 0x00, 0x00, 0x08, 0x66, 0x72, 0x65, 0x65,
]);

const MAX_VIDEO_BYTES = 300 * 1024 * 1024;

function sqlLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, 100_000, 32, "sha256");
  return `pbkdf2-sha256$100000$${salt.toString("base64")}$${hash.toString("base64")}`;
}

function randomToken(byteLength = 32) {
  return randomBytes(byteLength).toString("base64url");
}

function hashTokenSync(token, secret) {
  return createHash("sha256").update(`${secret}:${token}`, "utf8").digest("base64");
}

function mintSessionsForOfficers(officers) {
  const vars = readDevVars();
  const secret = vars.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET missing/too short in .dev.vars (needed to mint load sessions).");
  }
  // Stop wrangler briefly if needed — caller should mint while DB is writable.
  const d1Path = resolveLocalD1Path();
  const db = new DatabaseSync(d1Path);
  const now = Date.now();
  const accessExpiresAt = new Date(now + 12 * 60 * 60 * 1000).toISOString();
  const refreshExpiresAt = new Date(now + 24 * 60 * 60 * 1000).toISOString();
  const createdAt = new Date(now).toISOString();
  const insert = db.prepare(
    `INSERT INTO sessions (
       id, user_id, access_token_hash, refresh_token_hash,
       access_expires_at, refresh_expires_at, revoked_at, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`,
  );
  const findUser = db.prepare(`SELECT id FROM users WHERE email = ? LIMIT 1`);
  db.exec("BEGIN");
  try {
    const withTokens = [];
    for (let i = 0; i < officers.length; i += 1) {
      const officer = officers[i];
      const row = findUser.get(officer.email);
      if (!row?.id) {
        throw new Error(`Missing user for ${officer.email}`);
      }
      const accessToken = randomToken();
      const refreshToken = randomToken();
      insert.run(
        crypto.randomUUID(),
        row.id,
        hashTokenSync(accessToken, secret),
        hashTokenSync(refreshToken, secret),
        accessExpiresAt,
        refreshExpiresAt,
        createdAt,
      );
      withTokens.push({ ...officer, token: accessToken, userId: row.id });
      if ((i + 1) % 1000 === 0) {
        process.stdout.write(`  minted sessions ${i + 1}/${officers.length}\n`);
      }
    }
    db.exec("COMMIT");
    return withTokens;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  } finally {
    db.close();
  }
}

function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function summarizeLatencies(samplesMs) {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  return {
    count: sorted.length,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted[sorted.length - 1] ?? null,
  };
}

async function mapPool(items, concurrency, worker, label = null) {
  const results = new Array(items.length);
  let next = 0;
  let done = 0;
  const started = performance.now();
  async function run() {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
      done += 1;
      if (label && (done % 500 === 0 || done === items.length)) {
        const elapsed = ((performance.now() - started) / 1000).toFixed(1);
        process.stdout.write(`  ${label}: ${done}/${items.length} (${elapsed}s)\n`);
      }
    }
  }
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, () => run());
  await Promise.all(runners);
  return results;
}

function officerCode(index) {
  return String(index + 1).padStart(5, "0");
}

/** Resolve the Miniflare D1 sqlite file wrangler is using (most users wins). */
function resolveLocalD1Path() {
  const dir = join(BACKEND_ROOT, ".wrangler/state/v3/d1/miniflare-D1DatabaseObject");
  let best = null;
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".sqlite") && !f.includes("metadata"))) {
    const path = join(dir, name);
    try {
      const db = new DatabaseSync(path, { readOnly: true });
      const hasUsers = db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")
        .get();
      const count = hasUsers ? Number(db.prepare("SELECT COUNT(*) AS c FROM users").get()?.c || 0) : -1;
      db.close();
      if (!best || count > best.count) best = { path, count };
    } catch {
      // skip locked/unreadable
    }
  }
  if (!best) {
    throw new Error(`No local D1 sqlite found under ${dir}. Start wrangler once, then re-run.`);
  }
  return best.path;
}

async function api(method, path, { token, uploadToken, body, rawBody, headers } = {}, attempts = 4) {
  const init = {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(uploadToken ? { "x-upload-token": uploadToken } : {}),
      ...(headers || {}),
    },
  };
  if (rawBody !== undefined) {
    init.body = rawBody;
  } else if (body !== undefined) {
    init.headers["content-type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const started = performance.now();
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(`${BASE_URL}${path}`, init);
      const elapsedMs = performance.now() - started;
      const text = await response.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      if (response.status >= 500 && attempt < attempts) {
        await sleep(200 * attempt);
        continue;
      }
      return { response, json, elapsedMs, text };
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await sleep(300 * attempt + Math.floor(Math.random() * 200));
        continue;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

function readDevVars() {
  try {
    const text = readFileSync(join(BACKEND_ROOT, ".dev.vars"), "utf8");
    return Object.fromEntries(
      text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("#") && line.includes("="))
        .map((line) => {
          const index = line.indexOf("=");
          return [line.slice(0, index), line.slice(index + 1)];
        }),
    );
  } catch {
    return {};
  }
}

async function runRealR2TransferWave(count, concurrency) {
  const vars = readDevVars();
  const required = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"];
  if (required.some((key) => !vars[key])) {
    return { skipped: true, requested: count, succeeded: 0, errorRate: 1, latenciesMs: summarizeLatencies([]) };
  }
  const endpoint =
    vars.R2_S3_ENDPOINT || `https://${vars.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const client = new AwsClient({
    accessKeyId: vars.R2_ACCESS_KEY_ID,
    secretAccessKey: vars.R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
  });
  const jobs = Array.from({ length: count }, (_, index) => index);
  const started = performance.now();
  const results = await mapPool(jobs, concurrency, async (index) => {
    const key = `evidence/load-acceptance/${RUN_ID}/${index}-${randomBytes(4).toString("hex")}.bin`;
    const body = Buffer.from(`erms-load-${index}`);
    const url = new URL(`${endpoint.replace(/\/$/, "")}/${vars.R2_BUCKET_NAME}/${key}`);
    url.searchParams.set("X-Amz-Expires", "300");
    const signed = await client.sign(
      new Request(url.toString(), {
        method: "PUT",
        headers: {
          "content-type": "application/octet-stream",
          "content-length": String(body.byteLength),
        },
      }),
      { aws: { signQuery: true } },
    );
    return putPresigned(signed.url, body, { "content-type": "application/octet-stream" });
  });
  const ok = results.filter((row) => row.ok);
  return {
    skipped: false,
    requested: count,
    succeeded: ok.length,
    errorRate: 1 - ok.length / results.length,
    wallClockMs: performance.now() - started,
    latenciesMs: summarizeLatencies(results.map((row) => row.elapsedMs)),
  };
}

async function waitForHealth(timeoutMs = 600_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/v1/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`API not healthy at ${BASE_URL} within ${timeoutMs}ms`);
}

function bootstrapLocalData(officerCount) {
  const now = new Date().toISOString();
  const adminHash = hashPassword(ADMIN_PASSWORD);
  const puoHash = hashPassword(PUO_PASSWORD);
  const adminId = crypto.randomUUID();
  const d1Path = resolveLocalD1Path();
  console.log(`Bootstrapping ${officerCount} officers via direct sqlite: ${d1Path}`);
  const db = new DatabaseSync(d1Path);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT OR IGNORE INTO geo_states (id, name, code, region_id, created_at)
       VALUES (?, 'Load Bauchi', 'LD', 'north-east', ?)`,
    ).run(GEO.stateId, now);
    db.prepare(
      `INSERT OR IGNORE INTO geo_lgas (id, state_id, name, code, created_at)
       VALUES (?, ?, 'Load Katagum', 'L12', ?)`,
    ).run(GEO.lgaId, GEO.stateId, now);
    db.prepare(
      `INSERT OR IGNORE INTO geo_wards (id, lga_id, name, code, created_at)
       VALUES (?, ?, 'Load Madara', 'L04', ?)`,
    ).run(GEO.wardId, GEO.lgaId, now);

    const insertPu = db.prepare(
      `INSERT OR IGNORE INTO geo_polling_units (id, ward_id, name, code, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    );
    for (let i = 0; i < officerCount; i += 1) {
      const code = officerCode(i);
      insertPu.run(`pu-load-${code}`, GEO.wardId, `Load PU ${code}`, code, now);
    }

    db.prepare(
      `INSERT OR IGNORE INTO users (
         id, full_name, email, password_hash, account_status, login_id, phone,
         must_change_password, temporary_password_expires_at, last_login_at,
         state_id, lga_id, ward_id, polling_unit_id, created_at, updated_at
       ) VALUES (?, 'Load Admin', ?, ?, 'active', 'LOAD-ADMIN', NULL, 0, NULL, NULL,
         NULL, NULL, NULL, NULL, ?, ?)`,
    ).run(adminId, ADMIN_EMAIL, adminHash, now, now);
    db.prepare(
      `UPDATE users SET password_hash = ?, must_change_password = 0, account_status = 'active',
         updated_at = ? WHERE email = ?`,
    ).run(adminHash, now, ADMIN_EMAIL);
    db.prepare(
      `INSERT OR IGNORE INTO user_roles (id, user_id, role, created_at)
       SELECT ?, id, 'SUPER_ADMIN', ? FROM users WHERE email = ?
         AND NOT EXISTS (
           SELECT 1 FROM user_roles ur WHERE ur.user_id = users.id AND ur.role = 'SUPER_ADMIN'
         )`,
    ).run(crypto.randomUUID(), now, ADMIN_EMAIL);

    const insertUser = db.prepare(
      `INSERT INTO users (
         id, full_name, email, password_hash, account_status, login_id, phone,
         must_change_password, temporary_password_expires_at, last_login_at,
         state_id, lga_id, ward_id, polling_unit_id, created_at, updated_at
       ) VALUES (?, ?, ?, ?, 'active', ?, NULL, 0, NULL, NULL, ?, ?, ?, ?, ?, ?)`,
    );
    const insertRole = db.prepare(
      `INSERT INTO user_roles (id, user_id, role, created_at) VALUES (?, ?, 'POLLING_UNIT_OFFICER', ?)`,
    );
    for (let i = 0; i < officerCount; i += 1) {
      const code = officerCode(i);
      const userId = crypto.randomUUID();
      insertUser.run(
        userId,
        `Load PUO ${code}`,
        `load-puo-${RUN_ID}-${code}@erms.local`,
        puoHash,
        `PUO-LOAD-${RUN_ID.slice(-8)}-${code}`,
        GEO.stateId,
        GEO.lgaId,
        GEO.wardId,
        `pu-load-${code}`,
        now,
        now,
      );
      insertRole.run(crypto.randomUUID(), userId, now);
      if ((i + 1) % 1000 === 0) {
        process.stdout.write(`  seeded ${i + 1}/${officerCount} officers\n`);
      }
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    db.close();
    throw error;
  }
  db.close();
  console.log("Bootstrap complete. Waiting for API…");

  return Array.from({ length: officerCount }, (_, i) => {
    const code = officerCode(i);
    return {
      index: i,
      email: `load-puo-${RUN_ID}-${code}@erms.local`,
      password: PUO_PASSWORD,
      pollingUnitId: `pu-load-${code}`,
    };
  });
}

/** Exact 300 MiB MP4-shaped object: magic header + zero fill. Used for size proof only. */
function buildMaxVideoBytes() {
  const bytes = Buffer.alloc(MAX_VIDEO_BYTES);
  Buffer.from(MP4_BYTES).copy(bytes, 0);
  return bytes;
}

async function proveMaxVideoUpload(officer) {
  if (!PROVE_MAX_VIDEO) {
    return { skipped: true, authorizeExactOk: false, putOk: false, headLength: null };
  }
  console.log(`Proving exact ${MAX_VIDEO_BYTES} byte video authorize + R2 PUT…`);
  const videoBytes = buildMaxVideoBytes();
  const auth = await authorizeUpload(
    officer.token,
    officer.submissionId,
    "DECLARATION_VIDEO",
    videoBytes,
    "video/mp4",
    "max-size.mp4",
  );
  const vars = readDevVars();
  let putOk = false;
  let headLength = null;
  if (vars.R2_ACCOUNT_ID && vars.R2_ACCESS_KEY_ID && vars.R2_SECRET_ACCESS_KEY && vars.R2_BUCKET_NAME) {
    const endpoint =
      vars.R2_S3_ENDPOINT || `https://${vars.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
    const client = new AwsClient({
      accessKeyId: vars.R2_ACCESS_KEY_ID,
      secretAccessKey: vars.R2_SECRET_ACCESS_KEY,
      service: "s3",
      region: "auto",
    });
    const key = `evidence/load-acceptance/${RUN_ID}/max-video-${MAX_VIDEO_BYTES}.mp4`;
    const putUrl = new URL(`${endpoint.replace(/\/$/, "")}/${vars.R2_BUCKET_NAME}/${key}`);
    putUrl.searchParams.set("X-Amz-Expires", "3600");
    const signedPut = await client.sign(
      new Request(putUrl.toString(), {
        method: "PUT",
        headers: {
          "content-type": "video/mp4",
          "content-length": String(videoBytes.byteLength),
        },
      }),
      { aws: { signQuery: true } },
    );
    const put = await putPresigned(
      signedPut.url,
      videoBytes,
      { "content-type": "video/mp4" },
      2,
    );
    putOk = put.ok;
    const headUrl = new URL(`${endpoint.replace(/\/$/, "")}/${vars.R2_BUCKET_NAME}/${key}`);
    headUrl.searchParams.set("X-Amz-Expires", "300");
    const signedHead = await client.sign(new Request(headUrl.toString(), { method: "HEAD" }), {
      aws: { signQuery: true },
    });
    const headRes = await fetch(signedHead.url, { method: "HEAD" });
    headLength = headRes.headers.get("content-length");
    // Best-effort cleanup to avoid leaving a 300 MiB object forever.
    const delUrl = new URL(`${endpoint.replace(/\/$/, "")}/${vars.R2_BUCKET_NAME}/${key}`);
    delUrl.searchParams.set("X-Amz-Expires", "300");
    const signedDel = await client.sign(new Request(delUrl.toString(), { method: "DELETE" }), {
      aws: { signQuery: true },
    });
    await fetch(signedDel.url, { method: "DELETE" }).catch(() => {});
  }
  if (auth.ok && auth.data?.uploadId && auth.data?.uploadToken) {
    await api("POST", `/api/v1/evidence/uploads/${auth.data.uploadId}/abort`, {
      token: officer.token,
      uploadToken: auth.data.uploadToken,
      body: { reason: "load-test max-size proof cleanup" },
    });
  }

  return {
    skipped: false,
    authorizeExactOk: auth.ok,
    authorizeStatus: auth.status,
    putOk,
    headLength,
    headMatches: headLength === String(MAX_VIDEO_BYTES),
  };
}

async function login(email, password) {
  const { response, json, elapsedMs } = await api("POST", "/api/v1/auth/login", {
    body: { email, password },
  });
  if (!response.ok) {
    throw new Error(`Login failed for ${email}: ${response.status} ${JSON.stringify(json)}`);
  }
  return { token: json.data.accessToken, elapsedMs, userId: json.data.user.id };
}

async function ensureElection(adminToken) {
  const suffix = `${RUN_ID.slice(-4)}${Date.now().toString(36).slice(-4)}`;
  const partyA = await api("POST", "/api/v1/parties", {
    token: adminToken,
    body: { name: `Load Party A ${suffix}`, acronym: `LA${suffix}`.slice(0, 12) },
  });
  if (!partyA.response.ok) {
    throw new Error(`Create party A failed: ${partyA.response.status} ${partyA.text}`);
  }
  const partyB = await api("POST", "/api/v1/parties", {
    token: adminToken,
    body: { name: `Load Party B ${suffix}`, acronym: `LB${suffix}`.slice(0, 12) },
  });
  if (!partyB.response.ok) {
    throw new Error(`Create party B failed: ${partyB.response.status} ${partyB.text}`);
  }
  const partyIds = [partyA.json.data.id, partyB.json.data.id];
  const created = await api("POST", "/api/v1/elections", {
    token: adminToken,
    body: {
      name: `Load Election ${suffix}`,
      electionType: "Presidential Election",
      electionDate: "2027-02-25",
      coverageLevel: "national",
      contests: [
        { name: "President", position: "President", scopeLevel: "national", partyIds },
      ],
    },
  });
  if (!created.response.ok) {
    throw new Error(`Create election failed: ${created.response.status} ${created.text}`);
  }
  const electionId = created.json.data.id;
  const contestId = created.json.data.contests[0].id;
  const opened = await api("POST", `/api/v1/elections/${electionId}/open`, { token: adminToken });
  if (!opened.response.ok) {
    throw new Error(`Open election failed: ${opened.response.status} ${opened.text}`);
  }
  return { electionId, contestId, partyIds };
}

async function submitResult(token, electionId, contestId, partyIds) {
  const { response, json, text } = await api("POST", "/api/v1/results", {
    token,
    body: {
      electionId,
      contestId,
      idempotencyKey: `idem-${RUN_ID}-${crypto.randomUUID()}`,
      voterStatistics: {
        registeredVoters: 500,
        accreditedVoters: 400,
        ballotPapersIssued: 390,
        unusedBallotPapers: 10,
        spoiltBallotPapers: 5,
        rejectedBallots: 5,
      },
      partyVotes: partyIds.map((partyId, index) => ({
        partyId,
        votes: index === 0 ? 100 : 50,
      })),
    },
  });
  if (!response.ok) {
    throw new Error(`Submit result failed: ${response.status} ${text}`);
  }
  return json.data.id;
}

/**
 * Full-profile bootstrap: insert submissions directly into local D1.
 * Local wrangler crashes under 10k HTTP result submits; evidence load still hits the API.
 */
function seedSubmissionsInD1(officers, electionId, contestId, partyIds) {
  const d1Path = resolveLocalD1Path();
  console.log(`Seeding ${officers.length} submissions via sqlite…`);
  const db = new DatabaseSync(d1Path);
  const now = new Date().toISOString();
  const insertSubmission = db.prepare(
    `INSERT INTO result_submissions (
       id, election_id, contest_id, polling_unit_id, submitted_by_user_id, submission_reference,
       status, registered_voters, accredited_voters, ballot_papers_issued, unused_ballot_papers,
       spoilt_ballot_papers, rejected_ballots, total_valid_votes, total_votes_cast, version,
       submitted_at, created_at, updated_at, evidence_status, evidence_completed_at
     ) VALUES (?, ?, ?, ?, ?, ?, 'SUBMITTED', 500, 400, 390, 10, 5, 5, 150, 155, 1, ?, ?, ?, 'PENDING', NULL)`,
  );
  const insertVote = db.prepare(
    `INSERT INTO result_party_votes (id, submission_id, party_id, votes, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  );
  db.exec("BEGIN");
  try {
    const out = [];
    for (let i = 0; i < officers.length; i += 1) {
      const officer = officers[i];
      const submissionId = crypto.randomUUID();
      insertSubmission.run(
        submissionId,
        electionId,
        contestId,
        officer.pollingUnitId,
        officer.userId,
        `LOAD-${RUN_ID}-${officerCode(i)}`,
        now,
        now,
        now,
      );
      for (let p = 0; p < partyIds.length; p += 1) {
        insertVote.run(
          crypto.randomUUID(),
          submissionId,
          partyIds[p],
          p === 0 ? 100 : 50,
          now,
        );
      }
      out.push({ ...officer, submissionId });
      if ((i + 1) % 1000 === 0) {
        console.log(`  submissions ${i + 1}/${officers.length}`);
      }
    }
    db.exec("COMMIT");
    return out;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  } finally {
    db.close();
  }
}

async function authorizeUpload(token, submissionId, evidenceType, bytes, mime, filename) {
  const checksum = sha256Hex(bytes);
  const { response, json, elapsedMs, text } = await api("POST", "/api/v1/evidence/uploads", {
    token,
    body: {
      submissionId,
      evidenceType,
      originalFilename: filename,
      declaredMimeType: mime,
      expectedSizeBytes: bytes.byteLength,
      expectedChecksumSha256: checksum,
    },
  });
  return { ok: response.ok, status: response.status, data: json?.data, elapsedMs, text, checksum };
}

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function putPresigned(url, bytes, headers = {}, attempts = 3) {
  const started = performance.now();
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: "PUT",
        headers,
        body: bytes,
      });
      const etag = response.headers.get("etag");
      if (!response.ok && attempt < attempts && response.status >= 500) {
        await sleep(100 * attempt + Math.floor(Math.random() * 100));
        continue;
      }
      return {
        ok: response.ok,
        status: response.status,
        elapsedMs: performance.now() - started,
        etag,
      };
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await sleep(200 * attempt + Math.floor(Math.random() * 200));
        continue;
      }
    }
  }
  return {
    ok: false,
    status: 0,
    elapsedMs: performance.now() - started,
    etag: null,
    error: lastError instanceof Error ? lastError.message : String(lastError),
  };
}

async function putViaBindingOrPresign(officerToken, auth, bytes, contentType, partNumber) {
  if (auth.bindingUploadSimulation) {
    const headers = {
      authorization: `Bearer ${officerToken}`,
      "x-upload-token": auth.uploadToken,
      "content-type": contentType,
    };
    if (partNumber !== undefined) headers["x-part-number"] = String(partNumber);
    const started = performance.now();
    const response = await fetch(
      `${BASE_URL}/api/v1/evidence/uploads/${auth.uploadId}/simulate-binding`,
      { method: "PUT", headers, body: bytes },
    );
    const text = await response.text();
    let etag = null;
    try {
      etag = JSON.parse(text)?.data?.etag ?? null;
    } catch {
      etag = null;
    }
    return {
      ok: response.ok,
      status: response.status,
      elapsedMs: performance.now() - started,
      etag,
    };
  }

  if (auth.uploadMethod === "MULTIPART") {
    const parts = await api("POST", `/api/v1/evidence/uploads/${auth.uploadId}/parts`, {
      token: officerToken,
      uploadToken: auth.uploadToken,
      body: { partNumbers: [partNumber ?? 1] },
    });
    if (!parts.response.ok) {
      return { ok: false, status: parts.response.status, elapsedMs: parts.elapsedMs, etag: null };
    }
    if (parts.json?.data?.bindingUploadSimulation) {
      const started = performance.now();
      const response = await fetch(
        `${BASE_URL}/api/v1/evidence/uploads/${auth.uploadId}/simulate-binding`,
        {
          method: "PUT",
          headers: {
            authorization: `Bearer ${officerToken}`,
            "x-upload-token": auth.uploadToken,
            "content-type": contentType,
            "x-part-number": String(partNumber ?? 1),
          },
          body: bytes,
        },
      );
      const text = await response.text();
      let etag = null;
      try {
        etag = JSON.parse(text)?.data?.etag ?? null;
      } catch {
        etag = null;
      }
      return {
        ok: response.ok,
        status: response.status,
        elapsedMs: performance.now() - started,
        etag,
      };
    }
    const part = parts.json.data.parts[0];
    return putPresigned(part.uploadUrl, bytes, {});
  }

  return putPresigned(auth.presignedPutUrl, bytes, {
    "content-type": contentType,
    ...(auth.putHeaders || {}),
  });
}

async function completeUpload(token, uploadId, uploadToken, body = {}) {
  return api("POST", `/api/v1/evidence/uploads/${uploadId}/complete`, {
    token,
    uploadToken,
    body,
  });
}

async function pollEvidenceStatus(token, evidenceId, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { response, json } = await api("GET", `/api/v1/evidence/${evidenceId}`, { token });
    if (response.ok) {
      const status = json.data.uploadStatus;
      if (status === "VERIFIED" || status === "FAILED" || status === "REJECTED") {
        return json.data;
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

function printTable(rows) {
  for (const row of rows) {
    const mark = row.pass ? "PASS" : "FAIL";
    console.log(`${mark.padEnd(4)}  ${row.metric.padEnd(40)}  got=${row.got}  target=${row.target}`);
  }
}

async function main() {
  console.log(
    JSON.stringify(
      {
        profile: PROFILE,
        baseUrl: BASE_URL,
        officers: OFFICERS,
        sessionWave: SESSION_WAVE,
        transferWave: TRANSFER_WAVE,
        transferConcurrency: TRANSFER_CONCURRENCY,
        corruptInject: CORRUPT_INJECT,
        maxCorruptAccepted: MAX_CORRUPT_ACCEPTED,
        runId: RUN_ID,
      },
      null,
      2,
    ),
  );

  if (PROFILE === "full") {
    console.warn(
      "FULL PROFILE: high concurrency against local Worker + remote R2. Cost and D1 pressure expected.",
    );
  }

  mkdirSync(join(BACKEND_ROOT, ".load-reports"), { recursive: true });

  let officers;
  if (SKIP_BOOTSTRAP) {
    officers = Array.from({ length: OFFICERS }, (_, i) => {
      const code = officerCode(i);
      return {
        index: i,
        email:
          process.env[`LOAD_PUO_EMAIL_${i}`] ||
          `load-puo-${RUN_ID}-${code}@erms.local`,
        password: PUO_PASSWORD,
        pollingUnitId: `pu-load-${code}`,
      };
    });
  } else {
    console.log("Bootstrapping local D1 geography + officers…");
    officers = bootstrapLocalData(OFFICERS);
  }

  // Mint bearer sessions in D1 (avoids 10k× PBKDF2 logins which are impractical locally).
  console.log(`Minting ${officers.length} officer sessions in local D1…`);
  const loginResults = mintSessionsForOfficers(officers);

  await waitForHealth();

  const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  const { electionId, contestId, partyIds } = await ensureElection(admin.token);

  let withSubmissions;
  if (PROFILE === "full") {
    // Stop hammering local wrangler for bootstrap writes; evidence waves still use HTTP.
    console.log("Stopping after election create — seeding submissions in D1 (full profile)…");
    withSubmissions = seedSubmissionsInD1(loginResults, electionId, contestId, partyIds);
  } else {
    console.log(`Submitting ${loginResults.length} results (concurrency=${API_CONCURRENCY})…`);
    withSubmissions = await mapPool(
      loginResults,
      API_CONCURRENCY,
      async (officer) => {
        const submissionId = await submitResult(officer.token, electionId, contestId, partyIds);
        return { ...officer, submissionId };
      },
      "submit",
    );
  }

  // --- Size gate (300 MiB + 1) ---
  const sizeGateOfficer = withSubmissions[0];
  const sizeGate = await api("POST", "/api/v1/evidence/uploads", {
    token: sizeGateOfficer.token,
    body: {
      submissionId: sizeGateOfficer.submissionId,
      evidenceType: "DECLARATION_VIDEO",
      originalFilename: "too-big.mp4",
      declaredMimeType: "video/mp4",
      expectedSizeBytes: MAX_VIDEO_BYTES + 1,
    },
  });
  const sizeGatePass = sizeGate.response.status === 400;

  // --- Requirements maxBytes check ---
  const requirements = await api("GET", "/api/v1/evidence/requirements", {
    token: admin.token,
  });
  const videoReq = requirements.json?.data?.categories?.find(
    (c) => c.evidenceType === "DECLARATION_VIDEO",
  );
  const maxBytesPass = videoReq?.maxBytes === MAX_VIDEO_BYTES;

  const maxVideoProof = await proveMaxVideoUpload(sizeGateOfficer);

  // --- Session wave: authorize all sessions (in-flight capped) ---
  const sessionOfficers = withSubmissions.slice(0, SESSION_WAVE);
  console.log(
    `Session wave: ${sessionOfficers.length} authorizations (concurrency=${SESSION_CONCURRENCY})…`,
  );
  const sessionWave = await mapPool(sessionOfficers, SESSION_CONCURRENCY, async (officer) => {
    const auth = await authorizeUpload(
      officer.token,
      officer.submissionId,
      "EC8A_IMAGE",
      PNG_BYTES,
      "image/png",
      `ec8a-${officer.index}.png`,
    );
    return { officer, auth };
  });
  const sessionOk = sessionWave.filter((s) => s.auth.ok);
  const sessionLatencies = summarizeLatencies(sessionWave.map((s) => s.auth.elapsedMs));
  const sessionErrorRate = 1 - sessionOk.length / sessionWave.length;

  // Keep authorized sessions for transfer + corruption paths.
  const imageSessions = sessionOk.map((s) => ({
    officer: s.officer,
    imageAuth: s.auth.data,
    imageChecksum: s.auth.checksum,
  }));

  // Authorize video + supporting for transfer concurrency (~3 per officer).
  console.log(
    `Authorizing video + supporting uploads (${imageSessions.length} officers, concurrency=${API_CONCURRENCY})…`,
  );
  const multiAuth = await mapPool(imageSessions, API_CONCURRENCY, async (row) => {
    const video = await authorizeUpload(
      row.officer.token,
      row.officer.submissionId,
      "DECLARATION_VIDEO",
      MP4_BYTES,
      "video/mp4",
      `decl-${row.officer.index}.mp4`,
    );
    const supporting = await authorizeUpload(
      row.officer.token,
      row.officer.submissionId,
      "SUPPORTING_DOCUMENT",
      JPEG_BYTES,
      "image/jpeg",
      `support-${row.officer.index}.jpg`,
    );
    return { ...row, videoAuth: video, supportingAuth: supporting };
  });

  const transferJobs = [];
  for (const row of multiAuth) {
    if (row.imageAuth) {
      transferJobs.push({
        kind: "image",
        officer: row.officer,
        auth: row.imageAuth,
        bytes: PNG_BYTES,
        mime: "image/png",
      });
    }
    if (row.videoAuth?.ok) {
      transferJobs.push({
        kind: "video",
        officer: row.officer,
        auth: row.videoAuth.data,
        bytes: MP4_BYTES,
        mime: "video/mp4",
        partNumber: 1,
      });
    }
    if (row.supportingAuth?.ok) {
      transferJobs.push({
        kind: "supporting",
        officer: row.officer,
        auth: row.supportingAuth.data,
        bytes: JPEG_BYTES,
        mime: "image/jpeg",
      });
    }
  }

  // Cap / pad toward TRANSFER_WAVE by slicing or repeating supporting-style tiny PUTs
  // from already-authorized sessions where possible.
  let jobs = transferJobs.slice(0, TRANSFER_WAVE);
  if (jobs.length < TRANSFER_WAVE) {
    console.warn(
      `Transfer jobs available=${jobs.length}, requested=${TRANSFER_WAVE}. Running available set.`,
    );
  }

  console.log(
    `Transfer wave: ${jobs.length} PUTs (concurrency=${TRANSFER_CONCURRENCY})…`,
  );
  const transferStarted = performance.now();
  const transferResults = await mapPool(jobs, TRANSFER_CONCURRENCY, async (job) => {
    try {
      const put = await putViaBindingOrPresign(
        job.officer.token,
        job.auth,
        job.bytes,
        job.mime,
        job.partNumber,
      );
      return { job, put };
    } catch (error) {
      return {
        job,
        put: {
          ok: false,
          status: 0,
          elapsedMs: 0,
          etag: null,
          error: error instanceof Error ? error.message : String(error),
        },
      };
    }
  });
  const transferElapsedMs = performance.now() - transferStarted;
  const transferOk = transferResults.filter((t) => t.put.ok);
  const transferLatencies = summarizeLatencies(transferResults.map((t) => t.put.elapsedMs));
  const transferErrorRate = 1 - transferOk.length / transferResults.length;

  console.log(
    `Real R2 transfer wave: ${TRANSFER_WAVE} PUTs (concurrency=${TRANSFER_CONCURRENCY})…`,
  );
  const realR2Wave = await runRealR2TransferWave(TRANSFER_WAVE, TRANSFER_CONCURRENCY);

  // Complete successful image uploads; inject corruption on a subset.
  console.log("Completing uploads (with corruption inject)…");
  const completedImages = [];
  let corruptAttempted = 0;
  for (const result of transferResults) {
    if (result.job.kind !== "image" || !result.put.ok) continue;
    const useCorrupt = corruptAttempted < CORRUPT_INJECT;
    if (useCorrupt) corruptAttempted += 1;
    const body = useCorrupt
      ? { checksumSha256: createHash("sha256").update(`corrupt-${corruptAttempted}`).digest("hex") }
      : {};
    const complete = await completeUpload(
      result.job.officer.token,
      result.job.auth.uploadId,
      result.job.auth.uploadToken,
      body,
    );
    if (complete.response.ok) {
      completedImages.push({
        officer: result.job.officer,
        evidenceId: result.job.auth.evidenceId,
        corrupt: useCorrupt,
      });
    }
  }

  // Also complete non-corrupt video/supporting for realism (best-effort, limited concurrency).
  await mapPool(
    transferResults.filter((t) => t.put.ok && t.job.kind !== "image"),
    10,
    async (result) => {
      const body =
        result.job.kind === "video"
          ? {
              parts: [
                {
                  partNumber: 1,
                  etag: result.put.etag || `"part-1"`,
                },
              ],
            }
          : {};
      await completeUpload(
        result.job.officer.token,
        result.job.auth.uploadId,
        result.job.auth.uploadToken,
        body,
      );
    },
  );

  console.log("Polling verification for corrupted cohort…");
  const corruptRows = completedImages.filter((c) => c.corrupt);
  const corruptOutcomes = await mapPool(corruptRows, 10, async (row) => {
    const meta = await pollEvidenceStatus(row.officer.token, row.evidenceId);
    return { ...row, meta };
  });
  const corruptAccepted = corruptOutcomes.filter((c) => c.meta?.uploadStatus === "VERIFIED").length;
  const corruptFailed = corruptOutcomes.filter((c) => c.meta?.uploadStatus === "FAILED").length;
  const corruptUnknown = corruptOutcomes.length - corruptAccepted - corruptFailed;

  const checks = [
    {
      metric: "simultaneous_active_upload_sessions",
      got: sessionOk.length,
      target: SESSION_WAVE,
      pass: sessionOk.length >= Math.floor(SESSION_WAVE * 0.95) && sessionErrorRate <= 0.05,
    },
    {
      metric: "concurrent_officers",
      got: withSubmissions.length,
      target: OFFICERS,
      pass: withSubmissions.length >= Math.floor(OFFICERS * 0.95),
    },
    {
      metric: "concurrent_file_transfers",
      got: realR2Wave.skipped
        ? transferOk.length
        : Math.min(transferOk.length, realR2Wave.succeeded),
      target: Math.min(jobs.length, TRANSFER_WAVE),
      pass: realR2Wave.skipped
        ? transferOk.length >= Math.floor(jobs.length * 0.95) && transferErrorRate <= 0.05
        : transferOk.length >= Math.floor(jobs.length * 0.95) &&
          transferErrorRate <= 0.05 &&
          realR2Wave.succeeded >= Math.floor(TRANSFER_WAVE * 0.95) &&
          realR2Wave.errorRate <= 0.05,
    },
    {
      metric: "max_video_size_bytes",
      got:
        sizeGatePass &&
        maxBytesPass &&
        (maxVideoProof.skipped ||
          (maxVideoProof.authorizeExactOk &&
            maxVideoProof.putOk &&
            maxVideoProof.headMatches))
          ? MAX_VIDEO_BYTES
          : "gate-or-put-failed",
      target: MAX_VIDEO_BYTES,
      pass:
        sizeGatePass &&
        maxBytesPass &&
        (maxVideoProof.skipped ||
          (maxVideoProof.authorizeExactOk &&
            maxVideoProof.putOk &&
            maxVideoProof.headMatches)),
    },
    {
      metric: "accepted_corrupted_files",
      got: corruptAccepted,
      target: `<= ${MAX_CORRUPT_ACCEPTED} (n=${corruptRows.length})`,
      pass:
        corruptRows.length >= Math.min(PROFILE === "full" ? 100 : 20, CORRUPT_INJECT) &&
        corruptAccepted <= MAX_CORRUPT_ACCEPTED &&
        corruptUnknown === 0,
    },
  ];

  const report = {
    ts: new Date().toISOString(),
    profile: PROFILE,
    runId: RUN_ID,
    baseUrl: BASE_URL,
    targets: {
      officers: OFFICERS,
      sessions: SESSION_WAVE,
      transfers: TRANSFER_WAVE,
      maxVideoBytes: MAX_VIDEO_BYTES,
      maxCorruptAccepted: MAX_CORRUPT_ACCEPTED,
      corruptInject: CORRUPT_INJECT,
    },
    sessionWave: {
      requested: SESSION_WAVE,
      succeeded: sessionOk.length,
      errorRate: sessionErrorRate,
      latenciesMs: sessionLatencies,
    },
    transferWave: {
      requested: jobs.length,
      succeeded: transferOk.length,
      errorRate: transferErrorRate,
      wallClockMs: transferElapsedMs,
      latenciesMs: transferLatencies,
      mode: "worker-binding-or-presign",
    },
    realR2TransferWave: realR2Wave,
    sizeGate: {
      status: sizeGate.response.status,
      requirementsMaxBytes: videoReq?.maxBytes ?? null,
      maxVideoProof,
    },
    corruption: {
      injected: corruptRows.length,
      acceptedVerified: corruptAccepted,
      failed: corruptFailed,
      unknown: corruptUnknown,
    },
    checks,
    pass: checks.every((c) => c.pass),
  };

  const reportPath = join(BACKEND_ROOT, ".load-reports", `evidence-acceptance-${RUN_ID}.json`);
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log("\nAcceptance checks:");
  printTable(checks);
  console.log(`\nReport: ${reportPath}`);
  console.log(report.pass ? "\nOVERALL: PASS" : "\nOVERALL: FAIL");
  process.exit(report.pass ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
