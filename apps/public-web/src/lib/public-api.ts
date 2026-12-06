import type {
  PublicAggregateResult,
  PublicEvidenceItem,
  PublicPublishedContest,
  PublicPublishedElection,
  PublicSearchResult,
} from "@election/api-contracts";

export class PublicApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function apiBaseUrl() {
  const value = process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!value) {
    throw new PublicApiError(0, "CONFIG", "API_BASE_URL is not configured.");
  }
  return value.replace(/\/$/, "");
}

export async function publicApi<T>(path: string, init?: RequestInit): Promise<T> {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/v1/public${normalized}`, {
      ...init,
      headers: { ...(init?.headers ?? {}) },
      cache: "no-store",
    });
  } catch {
    throw new PublicApiError(0, "NETWORK", "The results service could not be reached.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error =
      body && typeof body === "object" && "error" in body
        ? (body as { error: { code?: string; message?: string } }).error
        : null;
    throw new PublicApiError(
      response.status,
      error?.code ?? "REQUEST_FAILED",
      error?.message ?? "The request failed.",
    );
  }
  if (!body || typeof body !== "object" || !("data" in body)) {
    throw new PublicApiError(response.status, "INVALID_RESPONSE", "Unexpected API response.");
  }
  return (body as { data: T }).data;
}

export function publicErrorMessage(error: unknown) {
  if (error instanceof PublicApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "The request failed.";
}

export type PublicElectionList = {
  total: number;
  page: number;
  pageSize: number;
  items: PublicPublishedElection[];
};

export type PublicElectionDetail = {
  election: PublicPublishedElection;
  contests: PublicPublishedContest[];
};

export async function fetchPublishedElections(search?: string) {
  const params = new URLSearchParams({ page: "1", pageSize: "50" });
  if (search?.trim()) params.set("search", search.trim());
  return publicApi<PublicElectionList>(`/elections?${params}`);
}

export async function fetchElectionDetail(electionId: string) {
  return publicApi<PublicElectionDetail>(`/elections/${electionId}`);
}

export async function fetchAggregate(
  electionId: string,
  contestId: string,
  query: Record<string, string | undefined>,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value);
  }
  return publicApi<PublicAggregateResult>(
    `/elections/${electionId}/contests/${contestId}/results?${params}`,
  );
}

export async function fetchPublicEvidence(
  electionId: string,
  contestId: string,
  pollingUnitId: string,
) {
  return publicApi<{ items: PublicEvidenceItem[] }>(
    `/elections/${electionId}/contests/${contestId}/polling-units/${pollingUnitId}/evidence`,
  );
}

export async function fetchPublicSearch(q: string) {
  const params = new URLSearchParams({ page: "1", pageSize: "20" });
  if (q.trim()) params.set("q", q.trim());
  return publicApi<PublicSearchResult>(`/search?${params}`);
}

export function encodePublicLocation(input: {
  level: string;
  regionId?: string | null;
  stateId?: string | null;
  lgaId?: string | null;
  wardId?: string | null;
  pollingUnitId?: string | null;
}): string {
  if (input.level === "national") return "national";
  if (input.level === "region" && input.regionId) return `region:${input.regionId}`;
  if (input.level === "state" && input.stateId) return `state:${input.stateId}`;
  if (input.level === "lga" && input.lgaId) return `lga:${input.lgaId}`;
  if (input.level === "ward" && input.wardId) return `ward:${input.wardId}`;
  if (input.level === "polling_unit" && input.pollingUnitId) {
    return `pu:${input.pollingUnitId}`;
  }
  return "national";
}

export function decodePublicLocation(raw?: string): {
  level: string;
  regionId?: string;
  stateId?: string;
  lgaId?: string;
  wardId?: string;
  pollingUnitId?: string;
} {
  if (!raw || raw === "national") return { level: "national" };
  const [level, id] = raw.split(":");
  if (!level || !id) return { level: "national" };
  if (level === "region") return { level, regionId: id };
  if (level === "state") return { level, stateId: id };
  if (level === "lga") return { level, lgaId: id };
  if (level === "ward") return { level, wardId: id };
  if (level === "pu" || level === "polling_unit") {
    return { level: "polling_unit", pollingUnitId: id };
  }
  return { level: "national" };
}

export function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatDateTime(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat().format(value);
}
