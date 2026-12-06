import { ApiClientError, errorMessage } from "@/lib/api";
import { serverApiFetch } from "@/lib/server-api";
import type { UserExportRecord } from "@election/api-contracts";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const data = await serverApiFetch<UserExportRecord>(`/api/v1/user-exports/${id}`);
    return Response.json({ data });
  } catch (error) {
    const status = error instanceof ApiClientError && error.status >= 400 ? error.status : 502;
    return Response.json(
      { error: { code: "EXPORT_DETAIL_FAILED", message: errorMessage(error) } },
      { status },
    );
  }
}
