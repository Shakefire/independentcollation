import { z } from "zod";

export const geoIdSchema = z.string().trim().min(1).max(64);
export const geoNameSchema = z.string().trim().min(1).max(120);
export const geoCodeSchema = z.string().trim().min(1).max(32);

export const createStateSchema = z.object({
  name: geoNameSchema,
  code: geoCodeSchema,
  regionId: z.string().trim().min(1).max(64),
  id: geoIdSchema.optional(),
});

export const updateStateSchema = z
  .object({
    name: geoNameSchema.optional(),
    code: geoCodeSchema.optional(),
    regionId: z.string().trim().min(1).max(64).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "No fields to update." });

export const createLgaSchema = z.object({
  stateId: geoIdSchema,
  name: geoNameSchema,
  code: geoCodeSchema,
  id: geoIdSchema.optional(),
});

export const updateLgaSchema = z
  .object({
    name: geoNameSchema.optional(),
    code: geoCodeSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "No fields to update." });

export const createWardSchema = z.object({
  lgaId: geoIdSchema,
  name: geoNameSchema,
  code: geoCodeSchema,
  id: geoIdSchema.optional(),
});

export const updateWardSchema = z
  .object({
    name: geoNameSchema.optional(),
    code: geoCodeSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "No fields to update." });

export const createPollingUnitSchema = z.object({
  wardId: geoIdSchema,
  name: geoNameSchema,
  code: geoCodeSchema,
  id: geoIdSchema.optional(),
});

export const updatePollingUnitSchema = z
  .object({
    name: geoNameSchema.optional(),
    code: geoCodeSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "No fields to update." });

export const geographyExportQuerySchema = z.object({
  format: z.enum(["csv", "xlsx"]).default("csv"),
  level: z.enum(["states", "lgas", "wards", "polling-units"]),
  parentId: z.string().trim().min(1).max(64).optional(),
});
