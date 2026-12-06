import { api } from "./http.mjs";
import { FILE_PROFILES } from "./config.mjs";
import { getCachedFile } from "./files.mjs";

export async function authorizeUpload(baseUrl, token, submissionId, kind, sizeMiB) {
  const profile = FILE_PROFILES[kind];
  const file = getCachedFile(kind, sizeMiB);
  const res = await api(baseUrl, "POST", "/api/v1/evidence/uploads", {
    token,
    body: {
      submissionId,
      evidenceType: kind,
      originalFilename: `perf-${kind.toLowerCase()}-${sizeMiB}mib.${profile.ext}`,
      declaredMimeType: profile.mime,
      expectedSizeBytes: file.sizeBytes,
      expectedChecksumSha256: file.checksumSha256,
    },
  });
  return {
    ok: res.ok,
    status: res.status,
    elapsedMs: res.elapsedMs,
    data: res.json?.data ?? null,
    text: res.text,
    file,
  };
}

export async function putViaAuth(baseUrl, officerToken, authData, file, partNumber) {
  if (authData.bindingUploadSimulation) {
    const headers = {
      authorization: `Bearer ${officerToken}`,
      "x-upload-token": authData.uploadToken,
      "content-type": file.kind
        ? FILE_PROFILES[file.kind]?.mime || "application/octet-stream"
        : "application/octet-stream",
    };
    if (partNumber !== undefined) headers["x-part-number"] = String(partNumber);
    const started = performance.now();
    const response = await fetch(
      `${baseUrl}/api/v1/evidence/uploads/${authData.uploadId}/simulate-binding`,
      { method: "PUT", headers, body: file.bytes },
    );
    const text = await response.text();
    let etag = null;
    try {
      etag = JSON.parse(text)?.data?.etag ?? null;
    } catch {
      etag = null;
    }
    return { ok: response.ok, status: response.status, elapsedMs: performance.now() - started, etag };
  }

  if (authData.uploadMethod === "MULTIPART") {
    const parts = await api(baseUrl, "POST", `/api/v1/evidence/uploads/${authData.uploadId}/parts`, {
      token: officerToken,
      uploadToken: authData.uploadToken,
      body: { partNumbers: [partNumber ?? 1] },
    });
    if (!parts.ok) {
      return { ok: false, status: parts.status, elapsedMs: parts.elapsedMs, etag: null };
    }
    if (parts.json?.data?.bindingUploadSimulation) {
      const started = performance.now();
      const response = await fetch(
        `${baseUrl}/api/v1/evidence/uploads/${authData.uploadId}/simulate-binding`,
        {
          method: "PUT",
          headers: {
            authorization: `Bearer ${officerToken}`,
            "x-upload-token": authData.uploadToken,
            "content-type": FILE_PROFILES[file.kind]?.mime || "video/mp4",
            "x-part-number": String(partNumber ?? 1),
          },
          body: file.bytes,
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
    return putPresigned(part.uploadUrl, file.bytes, {});
  }

  return putPresigned(authData.presignedPutUrl, file.bytes, {
    "content-type": FILE_PROFILES[file.kind]?.mime || "application/octet-stream",
    ...(authData.putHeaders || {}),
  });
}

export async function putPresigned(url, bytes, headers = {}, attempts = 3) {
  const started = performance.now();
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, { method: "PUT", headers, body: bytes });
      const etag = response.headers.get("etag");
      if (!response.ok && attempt < attempts && response.status >= 500) continue;
      return { ok: response.ok, status: response.status, elapsedMs: performance.now() - started, etag };
    } catch (error) {
      lastError = error;
      if (attempt >= attempts) break;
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

export async function completeUpload(baseUrl, token, uploadId, uploadToken, body = {}) {
  return api(baseUrl, "POST", `/api/v1/evidence/uploads/${uploadId}/complete`, {
    token,
    uploadToken,
    body,
  });
}

export async function pollEvidenceStatus(baseUrl, token, evidenceId, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await api(baseUrl, "GET", `/api/v1/evidence/${evidenceId}`, { token });
    if (res.ok) {
      const status = res.json?.data?.uploadStatus;
      if (status === "VERIFIED" || status === "FAILED" || status === "REJECTED") {
        return res.json.data;
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return null;
}

/** Split file into multipart-sized chunks (≥5 MiB non-final). */
export function splitParts(bytes, partSizeBytes = 8 * 1024 * 1024) {
  const parts = [];
  let offset = 0;
  let partNumber = 1;
  while (offset < bytes.byteLength) {
    const end = Math.min(offset + partSizeBytes, bytes.byteLength);
    parts.push({ partNumber, bytes: bytes.subarray(offset, end) });
    offset = end;
    partNumber += 1;
  }
  return parts;
}
