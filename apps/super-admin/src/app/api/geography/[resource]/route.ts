import { ApiClientError, errorMessage } from "@/lib/api";
import { serverApiFetch } from "@/lib/server-api";

const allowed = new Set(["states", "lgas", "wards", "polling-units"]);

export async function GET(
  request: Request,
  context: { params: Promise<{ resource: string }> },
) {
  try {
    const { resource } = await context.params;
    if (!allowed.has(resource)) {
      return Response.json(
        { error: { code: "NOT_FOUND", message: "Unknown geography resource." } },
        { status: 404 },
      );
    }
    const query = new URL(request.url).search;
    const data = await serverApiFetch<{ items: unknown[] }>(
      `/api/v1/geography/${resource}${query}`,
    );
    return Response.json({ data });
  } catch (error) {
    const status = error instanceof ApiClientError && error.status >= 400 ? error.status : 502;
    return Response.json(
      { error: { code: "GEOGRAPHY_FAILED", message: errorMessage(error) } },
      { status },
    );
  }
}
