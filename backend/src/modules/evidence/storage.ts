import { AppError } from "../../shared/errors";
import { isEvidenceStorageKey } from "./policy";

export async function headEvidenceObject(
  bucket: R2Bucket,
  storageKey: string,
): Promise<R2Object | null> {
  assertEvidenceKey(storageKey);
  return bucket.head(storageKey);
}

export async function getEvidenceObject(
  bucket: R2Bucket,
  storageKey: string,
): Promise<R2ObjectBody | null> {
  assertEvidenceKey(storageKey);
  return bucket.get(storageKey);
}

export async function getEvidenceObjectRange(
  bucket: R2Bucket,
  storageKey: string,
  length: number,
): Promise<R2ObjectBody | null> {
  assertEvidenceKey(storageKey);
  return bucket.get(storageKey, { range: { offset: 0, length } });
}

export async function deleteEvidenceObject(
  bucket: R2Bucket,
  storageKey: string,
): Promise<void> {
  assertEvidenceKey(storageKey);
  await bucket.delete(storageKey);
}

export async function createMultipartEvidenceUpload(
  bucket: R2Bucket,
  storageKey: string,
  meta: {
    contentType: string;
    submissionId: string;
    evidenceId: string;
    uploadedByUserId: string;
    evidenceType: string;
  },
): Promise<R2MultipartUpload> {
  assertEvidenceKey(storageKey);
  return bucket.createMultipartUpload(storageKey, {
    httpMetadata: { contentType: meta.contentType },
    customMetadata: {
      submissionId: meta.submissionId,
      evidenceId: meta.evidenceId,
      uploadedByUserId: meta.uploadedByUserId,
      evidenceType: meta.evidenceType,
      purpose: "submission-evidence",
    },
  });
}

export function resumeMultipartEvidenceUpload(
  bucket: R2Bucket,
  storageKey: string,
  multipartUploadId: string,
): R2MultipartUpload {
  assertEvidenceKey(storageKey);
  return bucket.resumeMultipartUpload(storageKey, multipartUploadId);
}

function assertEvidenceKey(storageKey: string): void {
  if (!isEvidenceStorageKey(storageKey)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid evidence storage key.");
  }
  if (storageKey.includes("..") || storageKey.includes("//")) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid evidence storage key.");
  }
}
