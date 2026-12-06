import { z } from "zod";

export const publicGeoLevelSchema = z.enum([
  "national",
  "region",
  "state",
  "lga",
  "ward",
  "polling_unit",
]);

export const publicListQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  electionType: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const publicSearchQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const publicResultsQuerySchema = z.object({
  level: publicGeoLevelSchema.default("national"),
  regionId: z.string().trim().max(80).optional(),
  stateId: z.string().trim().max(80).optional(),
  lgaId: z.string().trim().max(80).optional(),
  wardId: z.string().trim().max(80).optional(),
  pollingUnitId: z.string().trim().max(80).optional(),
});

export const electionIdParamSchema = z.object({
  electionId: z.string().uuid(),
});

export const contestParamsSchema = z.object({
  electionId: z.string().uuid(),
  contestId: z.string().uuid(),
});

export const pollingUnitParamsSchema = z.object({
  electionId: z.string().uuid(),
  contestId: z.string().uuid(),
  pollingUnitId: z.string().trim().min(1).max(80),
});
