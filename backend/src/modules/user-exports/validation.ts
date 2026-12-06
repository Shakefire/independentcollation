import { z } from "zod";
import {
  exportableRoles,
  userExportAccountFilters,
  userExportFormats,
  userExportScopes,
} from "@election/api-contracts";

export const previewQuerySchema = z.object({
  scope: z.enum(userExportScopes),
  stateId: z.string().optional().nullable(),
  lgaId: z.string().optional().nullable(),
  wardId: z.string().optional().nullable(),
  pollingUnitId: z.string().optional().nullable(),
  roles: z
    .union([z.literal("all"), z.array(z.enum(exportableRoles))])
    .optional(),
  accountStatus: z.enum(userExportAccountFilters).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

export const createExportSchema = z.object({
  scope: z.enum(userExportScopes),
  stateId: z.string().optional().nullable(),
  lgaId: z.string().optional().nullable(),
  wardId: z.string().optional().nullable(),
  pollingUnitId: z.string().optional().nullable(),
  roles: z
    .union([z.literal("all"), z.array(z.enum(exportableRoles))])
    .optional(),
  accountStatus: z.enum(userExportAccountFilters).optional(),
  format: z.enum(userExportFormats),
  fileName: z.string().max(180).optional(),
  issueTemporaryPasswords: z.boolean().optional(),
  confirmPassword: z.string().optional(),
});

export const historyQuerySchema = z.object({
  search: z.string().optional(),
  scope: z.string().optional(),
  status: z.string().optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});
