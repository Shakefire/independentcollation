import { z } from "zod";
import { politicalPartyStatuses } from "@election/api-contracts";

const nameSchema = z
  .string()
  .trim()
  .min(2, "Party name must be at least 2 characters.")
  .max(120, "Party name must be at most 120 characters.");

const acronymSchema = z
  .string()
  .trim()
  .min(1, "Acronym is required.")
  .max(24, "Acronym must be at most 24 characters.")
  .regex(/^[A-Za-z0-9][A-Za-z0-9 ./-]*$/, "Acronym contains invalid characters.");

const descriptionSchema = z
  .string()
  .trim()
  .max(2000, "Description must be at most 2000 characters.")
  .nullable()
  .optional();

export const createPartySchema = z.object({
  name: nameSchema,
  acronym: acronymSchema,
  description: descriptionSchema,
  status: z.enum(politicalPartyStatuses).optional(),
});

export const updatePartySchema = z
  .object({
    name: nameSchema.optional(),
    acronym: acronymSchema.optional(),
    description: descriptionSchema,
  })
  .refine(
    (value) =>
      value.name !== undefined || value.acronym !== undefined || value.description !== undefined,
    { message: "Provide at least one field to update." },
  );

export const listPartiesQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.union([z.enum(politicalPartyStatuses), z.literal("all")]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const partyIdParamSchema = z.object({
  id: z.string().uuid("Party id must be a UUID."),
});
