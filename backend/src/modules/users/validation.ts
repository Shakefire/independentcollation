import { z } from "zod";
import { managedAccountStatuses, managedRoles } from "@election/api-contracts";

export const createManagedUserSchema = z.object({
  fullName: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(40).nullable().optional(),
  role: z.enum(managedRoles),
  stateId: z.string().trim().min(1).max(80).nullable().optional(),
  lgaId: z.string().trim().min(1).max(80).nullable().optional(),
  wardId: z.string().trim().min(1).max(80).nullable().optional(),
  pollingUnitId: z.string().trim().min(1).max(80).nullable().optional(),
});

export const updateManagedUserSchema = z
  .object({
    fullName: z.string().trim().min(2).max(160).optional(),
    email: z.string().trim().email().max(254).optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    role: z.enum(managedRoles).optional(),
    stateId: z.string().trim().min(1).max(80).nullable().optional(),
    lgaId: z.string().trim().min(1).max(80).nullable().optional(),
    wardId: z.string().trim().min(1).max(80).nullable().optional(),
    pollingUnitId: z.string().trim().min(1).max(80).nullable().optional(),
  })
  .refine(
    (value) =>
      value.fullName !== undefined ||
      value.email !== undefined ||
      value.phone !== undefined ||
      value.role !== undefined ||
      value.stateId !== undefined ||
      value.lgaId !== undefined ||
      value.wardId !== undefined ||
      value.pollingUnitId !== undefined,
    { message: "Provide at least one field to update." },
  );

export const listManagedUsersQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  role: z.union([z.enum(managedRoles), z.literal("all")]).optional(),
  status: z.union([z.enum(managedAccountStatuses), z.literal("all")]).optional(),
  stateId: z.string().trim().min(1).max(80).optional(),
  lgaId: z.string().trim().min(1).max(80).optional(),
  wardId: z.string().trim().min(1).max(80).optional(),
  pollingUnitId: z.string().trim().min(1).max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const userIdParamSchema = z.object({
  id: z.string().uuid(),
});
