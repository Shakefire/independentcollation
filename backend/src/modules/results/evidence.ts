/**
 * Evidence integration boundary.
 *
 * Phase 7 provides `createDbEvidenceGate` which checks verified EC8A + declaration video.
 * Tests may override with `setEvidenceGate`. Client URLs are never accepted as proof.
 */

import { createDbEvidenceGate } from "../evidence/gate";

export type EvidenceCheckResult = {
  evidenceRequired: boolean;
  evidenceVerified: boolean;
  message: string;
};

export type EvidenceGate = {
  assertRequiredEvidence(input: {
    electionId: string;
    contestId: string;
    pollingUnitId: string;
    submissionId?: string;
  }): Promise<EvidenceCheckResult>;
};

let overrideGate: EvidenceGate | null = null;

export function setEvidenceGate(gate: EvidenceGate | null): void {
  overrideGate = gate;
}

export function getEvidenceGate(database: D1Database): EvidenceGate {
  return overrideGate ?? createDbEvidenceGate(database);
}
