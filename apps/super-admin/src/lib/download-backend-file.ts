/** Download a binary file from the Super Admin BFF proxy. */
export async function downloadBackendFile(path: string): Promise<void> {
  const normalized = path.startsWith("/") ? path.slice(1) : path;
  const response = await fetch(`/api/backend/${normalized}`, { cache: "no-store" });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message =
      body && typeof body === "object" && "error" in body
        ? (body as { error?: { message?: string } }).error?.message
        : null;
    throw new Error(message ?? "Download failed.");
  }
  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") ?? "";
  const filenameMatch = /filename\*?=(?:UTF-8'')?"?([^";\n]+)"?/i.exec(disposition);
  const filename = filenameMatch?.[1]?.trim() ?? "export.csv";
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}