import { ApiClientError, errorMessage } from "@/lib/api";
import { serverApiFetch } from "@/lib/server-api";
import type { UserExportPreview } from "@election/api-contracts";

export async function GET(request: Request) {
  try {
    const query = new URL(request.url).search;
    const data = await serverApiFetch<UserExportPreview>(`/api/v1/user-exports/preview${query}`);
    return Response.json({ data });
  } catch (error) {
    const status = error instanceof ApiClientError && error.status >= 400 ? error.status : 502;
    return Response.json(
      { error: { code: "EXPORT_PREVIEW_FAILED", message: errorMessage(error) } },
      { status },
    );
  }
}
