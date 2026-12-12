import { Hono } from "hono";
import { authentication, requireRoles } from "../../middleware/authentication";
import { AppError } from "../../shared/errors";
import { ok } from "../../shared/responses";
import type { AppVariables } from "../../shared/types";
import { parseOrThrow, parseQuery } from "../../shared/validation";
import { PARTY_LOGO_POLICY } from "./logo-policy";
import {
  createParty,
  getParty,
  getPartyLogoBytes,
  getPartyParticipations,
  listParties,
  materializeMissingPartyLogos,
  refuseHardDelete,
  setPartyStatus,
  updateParty,
  uploadPartyLogo,
} from "./service";
import {
  createPartySchema,
  listPartiesQuerySchema,
  partyIdParamSchema,
  updatePartySchema,
} from "./validation";

export const partyRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

partyRoutes.use("*", authentication);

partyRoutes.get("/", async (c) => {
  const query = parseQuery(listPartiesQuerySchema, {
    search: c.req.query("search") ?? undefined,
    status: c.req.query("status") ?? undefined,
    page: c.req.query("page") ?? undefined,
    pageSize: c.req.query("pageSize") ?? undefined,
  });
  const first = await listParties(c.env.DB, query);
  if (first.items.some((party) => !party.logo.present)) {
    await materializeMissingPartyLogos(c.env, c.get("userId"));
    return ok(c, await listParties(c.env.DB, query));
  }
  return ok(c, first);
});

partyRoutes.get("/:id", async (c) => {
  const { id } = parseOrThrow(partyIdParamSchema, { id: c.req.param("id") });
  return ok(c, await getParty(c.env.DB, id));
});

partyRoutes.get("/:id/participations", async (c) => {
  const { id } = parseOrThrow(partyIdParamSchema, { id: c.req.param("id") });
  return ok(c, await getPartyParticipations(c.env.DB, id));
});

partyRoutes.get("/:id/logo", async (c) => {
  const { id } = parseOrThrow(partyIdParamSchema, { id: c.req.param("id") });
  const file = await getPartyLogoBytes(c.env, id, c.get("userId"));
  return new Response(file.bytes, {
    status: 200,
    headers: {
      "content-type": file.contentType,
      "cache-control": "private, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
});

partyRoutes.post("/", requireRoles("SUPER_ADMIN"), async (c) => {
  const body = parseOrThrow(createPartySchema, await c.req.json());
  const party = await createParty(c.env.DB, c.get("userId"), body);
  return ok(c, party, 201);
});

partyRoutes.patch("/:id", requireRoles("SUPER_ADMIN"), async (c) => {
  const { id } = parseOrThrow(partyIdParamSchema, { id: c.req.param("id") });
  const body = parseOrThrow(updatePartySchema, await c.req.json());
  return ok(c, await updateParty(c.env.DB, c.get("userId"), id, body));
});

partyRoutes.post("/:id/activate", requireRoles("SUPER_ADMIN"), async (c) => {
  const { id } = parseOrThrow(partyIdParamSchema, { id: c.req.param("id") });
  return ok(c, await setPartyStatus(c.env.DB, c.get("userId"), id, "ACTIVE"));
});

partyRoutes.post("/:id/deactivate", requireRoles("SUPER_ADMIN"), async (c) => {
  const { id } = parseOrThrow(partyIdParamSchema, { id: c.req.param("id") });
  return ok(c, await setPartyStatus(c.env.DB, c.get("userId"), id, "INACTIVE"));
});

partyRoutes.post("/:id/logo", requireRoles("SUPER_ADMIN"), async (c) => {
  const { id } = parseOrThrow(partyIdParamSchema, { id: c.req.param("id") });
  const contentType = c.req.header("content-type") ?? "";
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Logo upload must use multipart/form-data with a file field named \"logo\".",
    );
  }

  const form = await c.req.parseBody({ all: true });
  const raw = form.logo;
  const file = Array.isArray(raw) ? raw[0] : raw;
  if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
    throw new AppError(400, "VALIDATION_ERROR", "Attach a logo file under the \"logo\" field.");
  }

  const buffer = await file.arrayBuffer();
  if (buffer.byteLength > PARTY_LOGO_POLICY.maxBytes) {
    throw new AppError(
      400,
      "LOGO_TOO_LARGE",
      `Party logos must be ${PARTY_LOGO_POLICY.maxBytes} bytes or smaller.`,
    );
  }

  const party = await uploadPartyLogo(c.env, c.get("userId"), id, new Uint8Array(buffer));
  return ok(c, party);
});

partyRoutes.delete("/:id", requireRoles("SUPER_ADMIN"), async () => {
  return refuseHardDelete();
});
