import type { EvidenceGate } from "../results/evidence";
import { mandatoryEvidenceVerified } from "./completeness";

/** Phase 7 EvidenceGate: verifies mandatory categories against submission_evidence. */
export function createDbEvidenceGate(database: D1Database): EvidenceGate {
  return {
    async assertRequiredEvidence(input) {
      if (!input.submissionId) {
        return {
          evidenceRequired: true,
          evidenceVerified: false,
          message:
            "EC8A image and declaration video are required. Attach and verify them after the result is received.",
        };
      }
      const { complete, missing } = await mandatoryEvidenceVerified(database, input.submissionId);
      return {
        evidenceRequired: true,
        evidenceVerified: complete,
        message: complete
          ? "Mandatory evidence verified."
          : `Missing verified evidence: ${missing.join(", ")}.`,
      };
    },
  };
}
