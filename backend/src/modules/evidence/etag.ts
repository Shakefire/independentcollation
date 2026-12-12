/** Presigned S3/R2 PUTs return a quoted ETag. R2 complete() expects the bare value. */
export function normalizeUploadedPartEtag(etag: string): string {
  return etag.trim().replace(/^W\//i, "").replace(/"/g, "");
}
