import { ApiClientError, errorMessage } from "@/lib/api";
import { serverApiFetch } from "@/lib/server-api";
import type { CreateUserExportRequest, UserExportList, UserExportRecord } from "@election/api-contracts";

export async function GET(request: Request) {
  try {
    const query = new URL(request.url).search;
    const data = await serverApiFetch<UserExportList>(`/api/v1/user-exports${query}`);
    return Response.json({ data });
  } catch (error) {
    const status = error instanceof ApiClientError && error.status >= 400 ? error.status : 502;
    return Response.json(
      { error: { code: "EXPORT_HISTORY_FAILED", message: errorMessage(error) } },
      { status },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as CreateUserExportRequest;
    const data = await serverApiFetch<UserExportRecord>("/api/v1/user-exports", {
      method: "POST",
      body: JSON.stringify(body),
    });
    return Response.json({ data });
  } catch (error) {
    const status = error instanceof ApiClientError && error.status >= 400 ? error.status : 502;
    return Response.json(
      {
        error: {
          code: error instanceof ApiClientError ? error.code : "EXPORT_CREATE_FAILED",
          message: errorMessage(error),
        },
      },
      { status },
    );
  }
}
