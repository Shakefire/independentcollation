import { ApiClientError, errorMessage } from "@/lib/api";
import { serverApiFetch } from "@/lib/server-api";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const response = await serverApiFetch<Response>(`/api/v1/user-exports/${id}/download`, {
      raw: true,
    });
    const bytes = await response.arrayBuffer();
    return new Response(bytes, {
      status: 200,
      headers: {
        "content-type": response.headers.get("content-type") ?? "application/octet-stream",
        "content-disposition":
          response.headers.get("content-disposition") ?? 'attachment; filename="user-export.csv"',
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    const status = error instanceof ApiClientError && error.status >= 400 ? error.status : 502;
    return Response.json(
      { error: { code: "EXPORT_DOWNLOAD_FAILED", message: errorMessage(error) } },
      { status },
    );
  }
}
