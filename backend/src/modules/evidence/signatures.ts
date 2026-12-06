import { AppError } from "../../shared/errors";
import type { EvidenceType } from "@election/api-contracts";

export type SniffedContent = {
  mimeType: string;
  extension: string;
};

function startsWith(bytes: Uint8Array, sig: number[]): boolean {
  if (bytes.byteLength < sig.length) return false;
  return sig.every((b, i) => bytes[i] === b);
}

/** Sniff magic bytes — never trust client MIME alone. */
export function sniffEvidenceContent(
  evidenceType: EvidenceType,
  bytes: Uint8Array,
): SniffedContent {
  if (bytes.byteLength < 12) {
    throw new AppError(400, "INVALID_EVIDENCE", "File is empty or too small to verify.");
  }

  if (evidenceType === "EC8A_IMAGE") {
    if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
      return { mimeType: "image/jpeg", extension: "jpg" };
    }
    if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
      return { mimeType: "image/png", extension: "png" };
    }
    const riff = startsWith(bytes, [0x52, 0x49, 0x46, 0x46]);
    const webp =
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    if (riff && webp) return { mimeType: "image/webp", extension: "webp" };
    throw new AppError(400, "INVALID_EVIDENCE", "EC8A image must be JPEG, PNG, or WebP.");
  }

  if (evidenceType === "DECLARATION_VIDEO") {
    // ISO BMFF / QuickTime: ....ftyp
    if (
      bytes[4] === 0x66 &&
      bytes[5] === 0x74 &&
      bytes[6] === 0x79 &&
      bytes[7] === 0x70
    ) {
      const brand = String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!);
      if (brand.startsWith("qt")) {
        return { mimeType: "video/quicktime", extension: "mov" };
      }
      return { mimeType: "video/mp4", extension: "mp4" };
    }
    throw new AppError(400, "INVALID_EVIDENCE", "Declaration video must be MP4 or MOV.");
  }

  // SUPPORTING_DOCUMENT
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) {
    return { mimeType: "application/pdf", extension: "pdf" };
  }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { mimeType: "image/png", extension: "png" };
  }
  throw new AppError(
    400,
    "INVALID_EVIDENCE",
    "Supporting documents must be PDF, JPEG, or PNG.",
  );
}
