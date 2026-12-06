import { AppError } from "../../shared/errors";
import { randomToken } from "../../shared/security/token-generation";
import {
  assertLogoSize,
  buildPartyLogoObjectKey,
  sniffImageContent,
  type AllowedPartyLogoContentType,
} from "./logo-policy";

export type StoredPartyLogo = {
  objectKey: string;
  contentType: AllowedPartyLogoContentType;
  byteSize: number;
  etag: string | null;
  uploadedAt: string;
};

export async function putPartyLogoObject(
  bucket: R2Bucket,
  partyId: string,
  bytes: Uint8Array,
  uploadedByUserId: string,
): Promise<StoredPartyLogo> {
  assertLogoSize(bytes.byteLength);
  const sniffed = sniffImageContent(bytes);
  const objectKey = buildPartyLogoObjectKey(partyId, sniffed.extension, randomToken(18));
  const uploadedAt = new Date().toISOString();

  const putResult = await bucket.put(objectKey, bytes, {
    httpMetadata: { contentType: sniffed.contentType },
    customMetadata: {
      partyId,
      uploadedByUserId,
      purpose: "party-logo",
    },
  });

  if (!putResult) {
    throw new AppError(500, "LOGO_UPLOAD_FAILED", "Failed to store the party logo.");
  }

  return {
    objectKey,
    contentType: sniffed.contentType,
    byteSize: bytes.byteLength,
    etag: putResult.etag ?? null,
    uploadedAt,
  };
}

export async function deletePartyLogoObject(
  bucket: R2Bucket,
  objectKey: string | null | undefined,
): Promise<void> {
  if (!objectKey) return;
  if (!objectKey.startsWith("party-logos/")) {
    throw new AppError(500, "INTERNAL", "Refusing to delete an unexpected object key.");
  }
  await bucket.delete(objectKey);
}

export async function readPartyLogoObject(
  bucket: R2Bucket,
  objectKey: string,
): Promise<{ bytes: ArrayBuffer; contentType: string } | null> {
  if (!objectKey.startsWith("party-logos/")) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid logo object key.");
  }
  const object = await bucket.get(objectKey);
  if (!object) return null;
  const bytes = await object.arrayBuffer();
  const contentType = object.httpMetadata?.contentType ?? "application/octet-stream";
  return { bytes, contentType };
}
