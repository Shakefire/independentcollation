import { z } from "zod";

export const collationSummarySchema = z.object({
  electionId: z.string().min(1),
  contestId: z.string().min(1),
  level: z
    .enum(["national", "region", "state", "lga", "ward", "polling_unit"])
    .default("national"),
  regionId: z.string().optional(),
  stateId: z.string().optional(),
  lgaId: z.string().optional(),
  wardId: z.string().optional(),
  pollingUnitId: z.string().optional(),
});

export const collationOutstandingSchema = z.object({
  electionId: z.string().min(1),
  contestId: z.string().min(1),
  stateId: z.string().optional(),
  lgaId: z.string().optional(),
  wardId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export const collationBreakdownSchema = z.object({
  electionId: z.string().min(1),
  contestId: z.string().min(1),
  /** Parent scope that defines which children to list. */
  parentLevel: z.enum(["state", "lga", "ward"]),
  stateId: z.string().optional(),
  lgaId: z.string().optional(),
  wardId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(100),
});
