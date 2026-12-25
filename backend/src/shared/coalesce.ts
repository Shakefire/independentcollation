const flights = new Map<string, Promise<unknown>>();

/**
 * Share one in-flight promise for a key. The map entry is set before the loader
 * runs, so a burst on one isolate performs the work once.
 */
export function coalesce<T>(key: string, load: () => Promise<T>): Promise<T> {
  const existing = flights.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const created = Promise.resolve().then(load);
  flights.set(key, created);
  const cleanup = () => {
    if (flights.get(key) === created) flights.delete(key);
  };
  created.then(cleanup, cleanup);
  return created;
}

type MemoryEntry = { expiresAt: number; value: unknown };

const memory = new Map<string, MemoryEntry>();
const MEMORY_LIMIT = 500;

export function readMemory<T>(key: string): T | null {
  const hit = memory.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    memory.delete(key);
    return null;
  }
  return hit.value as T;
}

export function writeMemory<T>(key: string, value: T, ttlMs: number): void {
  if (ttlMs <= 0) return;
  if (memory.size >= MEMORY_LIMIT) {
    const oldest = memory.keys().next().value;
    if (oldest) memory.delete(oldest);
  }
  memory.set(key, { expiresAt: Date.now() + ttlMs, value });
}

export function deleteMemoryByPrefix(prefix: string): void {
  for (const key of memory.keys()) {
    if (key.startsWith(prefix)) memory.delete(key);
  }
}

/** Flush in-isolate public read caches immediately after publication or result mutations. */
export function invalidatePublicReadCache(electionId?: string, contestId?: string): void {
  deleteMemoryByPrefix("public-elections|");
  if (electionId) {
    deleteMemoryByPrefix(`public-election|${electionId}`);
    deleteMemoryByPrefix(`public-contests|${electionId}`);
  }
  if (electionId && contestId) {
    deleteMemoryByPrefix(`pub-stamp|${electionId}|${contestId}`);
    deleteMemoryByPrefix(`public-results|${electionId}|${contestId}|`);
  } else if (electionId) {
    deleteMemoryByPrefix(`pub-stamp|${electionId}|`);
    deleteMemoryByPrefix(`public-results|${electionId}|`);
  }
}

export function clearCoalesceState(): void {
  flights.clear();
  memory.clear();
}
