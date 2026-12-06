import { evidenceTypes } from "@election/api-contracts";
import { z } from "zod";
import { isSha256Hex } from "./checksum";

export const createUploadSchema = z.object({
  submissionId: z.string().uuid(),
  evidenceType: z.enum(evidenceTypes),
  originalFilename: z.string().trim().min(1).max(255),
  declaredMimeType: z.string().trim().min(3).max(120),
  expectedSizeBytes: z.number().int().positive().max(300 * 1024 * 1024),
  expectedChecksumSha256: z
    .string()
    .trim()
    .refine(isSha256Hex, "Checksum must be a 64-character SHA-256 hex string.")
    .optional(),
  replacesEvidenceId: z.string().uuid().optional(),
});

export const completeUploadSchema = z.object({
  parts: z
    .array(
      z.object({
        partNumber: z.number().int().min(1).max(10_000),
        etag: z.string().trim().min(1).max(200),
      }),
    )
    .optional(),
  checksumSha256: z
    .string()
    .trim()
    .refine(isSha256Hex, "Checksum must be a 64-character SHA-256 hex string.")
    .optional(),
});

export const authorizePartsSchema = z.object({
  partNumbers: z.array(z.number().int().min(1).max(10_000)).min(1).max(6),
});

export const rejectEvidenceSchema = z.object({
  reason: z.string().trim().min(8).max(2000),
});

export const abortUploadSchema = z.object({
  reason: z.string().trim().max(2000).optional(),
});
