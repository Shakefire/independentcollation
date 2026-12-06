import { AppError } from "../../shared/errors";

/** Configurable party logo constraints (Worker-side; not publicly writable R2). */
export const PARTY_LOGO_POLICY = {
  maxBytes: 2 * 1024 * 1024,
  allowedContentTypes: ["image/jpeg", "image/png", "image/webp"] as const,
  objectPrefix: "party-logos/",
} as const;

export type AllowedPartyLogoContentType = (typeof PARTY_LOGO_POLICY.allowedContentTypes)[number];

export type SniffedImage = {
  contentType: AllowedPartyLogoContentType;
  extension: "jpg" | "png" | "webp";
};

export function sniffImageContent(bytes: Uint8Array): SniffedImage {
  if (bytes.byteLength < 12) {
    throw new AppError(400, "INVALID_LOGO", "The uploaded file is not a recognized image.");
  }

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }

  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { contentType: "image/png", extension: "png" };
  }

  // RIFF....WEBP
  const riff =
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
  const webp =
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  if (riff && webp) {
    return { contentType: "image/webp", extension: "webp" };
  }

  throw new AppError(
    400,
    "INVALID_LOGO",
    "Only JPEG, PNG, and WebP party logos are allowed.",
  );
}

export function assertLogoSize(byteLength: number): void {
  if (byteLength <= 0) {
    throw new AppError(400, "INVALID_LOGO", "The uploaded file is empty.");
  }
  if (byteLength > PARTY_LOGO_POLICY.maxBytes) {
    throw new AppError(
      400,
      "LOGO_TOO_LARGE",
      `Party logos must be ${PARTY_LOGO_POLICY.maxBytes} bytes or smaller.`,
    );
  }
}

export function buildPartyLogoObjectKey(partyId: string, extension: string, token: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(partyId)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid party id.");
  }
  if (!/^[a-z0-9]+$/i.test(extension)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid logo extension.");
  }
  if (!/^[A-Za-z0-9_-]+$/.test(token)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid object token.");
  }
  return `${PARTY_LOGO_POLICY.objectPrefix}${partyId}/${token}.${extension}`;
}
