import { ApiClientError, errorMessage } from "@/lib/api";
import { serverApiFetch } from "@/lib/server-api";
import type { UserExportStats } from "@election/api-contracts";

export async function GET() {
  try {
    const data = await serverApiFetch<UserExportStats>("/api/v1/user-exports/stats");
    return Response.json({ data });
  } catch (error) {
    const status = error instanceof ApiClientError && error.status >= 400 ? error.status : 502;
    return Response.json(
      { error: { code: "EXPORT_STATS_FAILED", message: errorMessage(error) } },
      { status },
    );
  }
}
