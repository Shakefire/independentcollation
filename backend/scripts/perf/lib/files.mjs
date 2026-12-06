import { createHash } from "node:crypto";

/** Minimal JPEG with SOI/EOI and zero fill to exact size. */
export function buildJpeg(sizeBytes) {
  if (sizeBytes < 12) throw new Error("JPEG too small");
  const buf = Buffer.alloc(sizeBytes);
  buf[0] = 0xff;
  buf[1] = 0xd8;
  buf[2] = 0xff;
  buf[3] = 0xe0;
  buf[sizeBytes - 2] = 0xff;
  buf[sizeBytes - 1] = 0xd9;
  return buf;
}

/** Minimal PDF header + pad. */
export function buildPdf(sizeBytes) {
  const header = Buffer.from("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n");
  if (sizeBytes < header.length + 8) throw new Error("PDF too small");
  const buf = Buffer.alloc(sizeBytes);
  header.copy(buf, 0);
  Buffer.from("\n%%EOF\n").copy(buf, sizeBytes - 7);
  return buf;
}

/** Minimal MP4 ftyp/isom header + pad. */
export function buildMp4(sizeBytes) {
  const header = Buffer.from([
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x00, 0x01,
    0x69, 0x73, 0x6f, 0x6d, 0x6d, 0x70, 0x34, 0x31, 0x00, 0x00, 0x00, 0x08, 0x66, 0x72, 0x65, 0x65,
  ]);
  if (sizeBytes < header.length) throw new Error("MP4 too small");
  const buf = Buffer.alloc(sizeBytes);
  header.copy(buf, 0);
  return buf;
}

export function buildFile(kind, sizeMiB) {
  const sizeBytes = Math.floor(sizeMiB * 1024 * 1024);
  let bytes;
  if (kind === "EC8A_IMAGE") bytes = buildJpeg(sizeBytes);
  else if (kind === "SUPPORTING_DOCUMENT") bytes = buildPdf(sizeBytes);
  else if (kind === "DECLARATION_VIDEO") bytes = buildMp4(sizeBytes);
  else throw new Error(`Unknown kind ${kind}`);
  return {
    kind,
    sizeMiB,
    sizeBytes,
    bytes,
    checksumSha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

/** Cache small builders; large files built on demand once per wave. */
const cache = new Map();
export function getCachedFile(kind, sizeMiB) {
  const key = `${kind}:${sizeMiB}`;
  if (!cache.has(key)) cache.set(key, buildFile(kind, sizeMiB));
  return cache.get(key);
}
