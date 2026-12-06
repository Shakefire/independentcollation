export async function sleep(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

export async function api(baseUrl, method, path, opts = {}, attempts = 4) {
  const { token, uploadToken, body, headers } = opts;
  const init = {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(uploadToken ? { "x-upload-token": uploadToken } : {}),
      ...(headers || {}),
    },
  };
  if (body !== undefined) {
    init.headers["content-type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const started = performance.now();
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}${path}`, init);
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
      return {
        ok: response.ok,
        status: response.status,
        json,
        text,
        elapsedMs: performance.now() - started,
      };
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await sleep(250 * attempt + Math.floor(Math.random() * 150));
        continue;
      }
    }
  }
  return {
    ok: false,
    status: 0,
    json: null,
    text: lastError instanceof Error ? lastError.message : String(lastError),
    elapsedMs: performance.now() - started,
    error: lastError instanceof Error ? lastError.message : String(lastError),
  };
}

export async function waitForHealth(baseUrl, timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await api(baseUrl, "GET", "/api/v1/health", {}, 1);
    if (res.ok) return;
    await sleep(1000);
  }
  throw new Error(`API not healthy at ${baseUrl}`);
}
