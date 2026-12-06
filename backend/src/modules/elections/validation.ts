import { z } from "zod";
import {
  contestScopeLevels,
  coverageGeoTypes,
  coverageLevels,
  electionStatuses,
  electionTypes,
} from "@election/api-contracts";

const coverageItemSchema = z.object({
  geoType: z.enum(coverageGeoTypes),
  geoId: z.string().trim().min(1).max(80),
});

const contestInputSchema = z.object({
  name: z.string().trim().min(2).max(160),
  position: z.string().trim().min(2).max(160),
  constituency: z.string().trim().max(200).nullable().optional(),
  scopeLevel: z.enum(contestScopeLevels),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
  partyIds: z.array(z.string().uuid()).min(1, "Select at least one participating party."),
  coverage: z.array(coverageItemSchema).optional(),
});

export const createElectionSchema = z.object({
  name: z.string().trim().min(3).max(200),
  electionType: z.enum(electionTypes),
  electionDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "electionDate must be YYYY-MM-DD."),
  description: z.string().trim().max(4000).nullable().optional(),
  coverageLevel: z.enum(coverageLevels),
  coverage: z.array(coverageItemSchema).optional(),
  contests: z.array(contestInputSchema).min(1, "Add at least one contest."),
});

export const updateElectionSchema = z
  .object({
    name: z.string().trim().min(3).max(200).optional(),
    description: z.string().trim().max(4000).nullable().optional(),
    electionDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "electionDate must be YYYY-MM-DD.")
      .optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.description !== undefined ||
      value.electionDate !== undefined,
    { message: "Provide at least one field to update." },
  );

export const replaceCoverageSchema = z.object({
  coverageLevel: z.enum(coverageLevels),
  coverage: z.array(coverageItemSchema),
});

export const createContestSchema = contestInputSchema;

export const updateContestSchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    position: z.string().trim().min(2).max(160).optional(),
    constituency: z.string().trim().max(200).nullable().optional(),
    scopeLevel: z.enum(contestScopeLevels).optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.position !== undefined ||
      value.constituency !== undefined ||
      value.scopeLevel !== undefined ||
      value.sortOrder !== undefined,
    { message: "Provide at least one field to update." },
  );

export const replaceContestCoverageSchema = z.object({
  coverage: z.array(coverageItemSchema),
});

export const replaceContestPartiesSchema = z.object({
  partyIds: z.array(z.string().uuid()).min(1, "Select at least one participating party."),
});

export const reopenElectionSchema = z.object({
  reason: z.string().trim().min(8, "Provide a reason of at least 8 characters.").max(2000),
});

export const listElectionsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.union([z.enum(electionStatuses), z.literal("all")]).optional(),
  electionType: z.enum(electionTypes).optional(),
  year: z.coerce.number().int().min(1999).max(2100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const electionIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const contestIdParamSchema = z.object({
  id: z.string().uuid(),
  contestId: z.string().uuid(),
});
