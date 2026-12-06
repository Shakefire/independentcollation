import type { EvidenceType } from "@election/api-contracts";

/**
 * Evidence upload policy — control plane only.
 * File bytes go client → private R2 via short-lived presigned URLs (never through the API Worker).
 */
export const EVIDENCE_POLICY = {
  objectPrefix: "evidence/",
  uploadTtlMs: 30 * 60 * 1000,
  downloadTtlMs: 5 * 60 * 1000,
  partUrlTtlSeconds: 15 * 60,
  /** Max concurrent upload initiations per PUO per hour (D1-backed). */
  maxUploadInitiationsPerHour: 60,
  /** Suggested client concurrency (returned in requirements; not server-enforced). */
  clientHints: {
    concurrentPartsPerVideo: 3,
    concurrentFilesPerOfficer: 2,
    recommendedPartBytes: 8 * 1024 * 1024,
  },
  multipart: {
    /** R2 requires ≥5 MiB for non-final parts. */
    minPartBytes: 5 * 1024 * 1024,
    /** Recommended / authorized part size for signed URLs. */
    recommendedPartBytes: 8 * 1024 * 1024,
    maxPartBytes: 32 * 1024 * 1024,
    /** Max part URLs issued per authorize-parts call (backpressure). */
    maxPartsPerAuthorization: 6,
  },
  categories: {
    EC8A_IMAGE: {
      required: true,
      label: "EC8A result sheet image",
      maxBytes: 8 * 1024 * 1024,
      uploadMethod: "DIRECT" as const,
      mimeTypes: ["image/jpeg", "image/png", "image/webp"] as const,
      extensions: ["jpg", "jpeg", "png", "webp"] as const,
      durationLimitSeconds: null as number | null,
      durationEnforced: false,
    },
    DECLARATION_VIDEO: {
      required: true,
      label: "Declaration video",
      maxBytes: 300 * 1024 * 1024,
      uploadMethod: "MULTIPART" as const,
      mimeTypes: ["video/mp4", "video/quicktime"] as const,
      extensions: ["mp4", "mov"] as const,
      durationLimitSeconds: 600 as number | null,
      durationEnforced: false,
    },
    SUPPORTING_DOCUMENT: {
      required: false,
      label: "Supporting document",
      maxBytes: 10 * 1024 * 1024,
      uploadMethod: "DIRECT" as const,
      mimeTypes: ["application/pdf", "image/jpeg", "image/png"] as const,
      extensions: ["pdf", "jpg", "jpeg", "png"] as const,
      durationLimitSeconds: null as number | null,
      durationEnforced: false,
    },
  },
} as const;

export type EvidenceCategoryConfig =
  (typeof EVIDENCE_POLICY.categories)[EvidenceType];

export function getCategoryConfig(type: EvidenceType): EvidenceCategoryConfig {
  return EVIDENCE_POLICY.categories[type];
}

export function buildEvidenceStorageKey(
  submissionId: string,
  evidenceId: string,
  token: string,
): string {
  return `${EVIDENCE_POLICY.objectPrefix}${submissionId}/${evidenceId}/${token}`;
}

export function isEvidenceStorageKey(key: string): boolean {
  return key.startsWith(EVIDENCE_POLICY.objectPrefix);
}
