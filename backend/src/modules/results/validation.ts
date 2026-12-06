import { z } from "zod";

const MAX_COUNT = 10_000_000;

const nonNegInt = z
  .number({ invalid_type_error: "Must be an integer." })
  .int("Must be an integer.")
  .min(0, "Cannot be negative.")
  .max(MAX_COUNT, "Value exceeds supported limit.");

export const voterStatisticsSchema = z.object({
  registeredVoters: nonNegInt,
  accreditedVoters: nonNegInt,
  ballotPapersIssued: nonNegInt,
  unusedBallotPapers: nonNegInt,
  spoiltBallotPapers: nonNegInt,
  rejectedBallots: nonNegInt,
});

export const partyVoteInputSchema = z.object({
  partyId: z.string().uuid(),
  votes: nonNegInt,
});

export const submitResultSchema = z.object({
  electionId: z.string().uuid(),
  contestId: z.string().uuid(),
  idempotencyKey: z.string().trim().min(8).max(120),
  voterStatistics: voterStatisticsSchema,
  partyVotes: z.array(partyVoteInputSchema).min(1),
});

export const correctResultSchema = z.object({
  reason: z.string().trim().min(8).max(2000),
  voterStatistics: voterStatisticsSchema,
  partyVotes: z.array(partyVoteInputSchema).min(1),
});

export const deleteResultSchema = z.object({
  reason: z.string().trim().min(8).max(2000),
});

export const listMySubmissionsQuerySchema = z.object({
  electionId: z.string().uuid().optional(),
  contestId: z.string().uuid().optional(),
  status: z.enum(["SUBMITTED", "CORRECTED", "DELETED", "all"]).optional(),
  from: z.string().trim().min(10).max(40).optional(),
  to: z.string().trim().min(10).max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const listAdminSubmissionsQuerySchema = z.object({
  electionId: z.string().uuid().optional(),
  contestId: z.string().uuid().optional(),
  stateId: z.string().trim().min(1).max(64).optional(),
  lgaId: z.string().trim().min(1).max(64).optional(),
  wardId: z.string().trim().min(1).max(64).optional(),
  pollingUnitId: z.string().trim().min(1).max(64).optional(),
  status: z.enum(["SUBMITTED", "CORRECTED", "DELETED", "all"]).optional(),
  search: z.string().trim().max(120).optional(),
  from: z.string().trim().min(10).max(40).optional(),
  to: z.string().trim().min(10).max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const electionIdParamSchema = z.object({
  electionId: z.string().uuid(),
});

export const contestParamsSchema = z.object({
  electionId: z.string().uuid(),
  contestId: z.string().uuid(),
});

export const submissionIdParamSchema = z.object({
  submissionId: z.string().uuid(),
});
