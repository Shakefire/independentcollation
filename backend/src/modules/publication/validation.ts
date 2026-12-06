import { z } from "zod";

export const createPublicationSchema = z.object({
  electionId: z.string().uuid(),
  contestId: z.string().uuid(),
  includeReportingProgress: z.boolean().optional(),
  includePublicEvidence: z.boolean().optional(),
});

export const updatePublicationSchema = z.object({
  reason: z.string().trim().min(8).max(2000),
  includeReportingProgress: z.boolean().optional(),
  includePublicEvidence: z.boolean().optional(),
});

export const withdrawPublicationSchema = z.object({
  reason: z.string().trim().min(8).max(2000),
});

export const publicationIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const listPublicationsQuerySchema = z.object({
  electionId: z.string().uuid().optional(),
  contestId: z.string().uuid().optional(),
  status: z.enum(["PUBLISHED", "WITHDRAWN", "all"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
