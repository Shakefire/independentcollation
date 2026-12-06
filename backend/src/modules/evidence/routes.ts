import { Hono } from "hono";
import { authentication, requireRoles } from "../../middleware/authentication";
import { ok } from "../../shared/responses";
import { parseOrThrow } from "../../shared/validation";
import type { AppVariables } from "../../shared/types";
import { AppError } from "../../shared/errors";
import {
  abortUpload,
  authorizeEvidenceDownload,
  authorizeMultipartParts,
  completeUpload,
  createUploadAuthorization,
  getEvidenceMetadata,
  getEvidenceRequirements,
  listSubmissionEvidence,
  rejectEvidence,
  simulateBindingUpload,
  softDeleteEvidence,
  streamEvidenceForSimulation,
} from "./service";
import {
  abortUploadSchema,
  authorizePartsSchema,
  completeUploadSchema,
  createUploadSchema,
  rejectEvidenceSchema,
} from "./validation";
import { runEvidenceCleanup } from "./cleanup";
import { useBindingUploadSimulation } from "./presign";

export const evidenceRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

evidenceRoutes.use("*", authentication);

evidenceRoutes.get("/requirements", async (c) => {
  return ok(c, getEvidenceRequirements());
});

evidenceRoutes.post("/uploads", requireRoles("POLLING_UNIT_OFFICER"), async (c) => {
  const body = parseOrThrow(createUploadSchema, await c.req.json());
  return ok(c, await createUploadAuthorization(c.env, c.get("user"), body), 201);
});

/** Issue short-lived presigned URLs for a batch of multipart part numbers (control plane only). */
evidenceRoutes.post(
  "/uploads/:uploadId/parts",
  requireRoles("POLLING_UNIT_OFFICER"),
  async (c) => {
    const uploadToken = c.req.header("x-upload-token");
    if (!uploadToken) {
      throw new AppError(401, "UNAUTHORIZED", "Missing X-Upload-Token header.");
    }
    const body = parseOrThrow(authorizePartsSchema, await c.req.json());
    return ok(
      c,
      await authorizeMultipartParts(
        c.env,
        c.get("user"),
        c.req.param("uploadId"),
        uploadToken,
        body.partNumbers,
      ),
    );
  },
);

/**
 * Local/test only: simulate client→R2 PUT via the R2 binding when S3 credentials
 * are not configured. Production never exposes this path for real traffic bytes.
 */
evidenceRoutes.put(
  "/uploads/:uploadId/simulate-binding",
  requireRoles("POLLING_UNIT_OFFICER"),
  async (c) => {
    if (!useBindingUploadSimulation(c.env)) {
      throw new AppError(404, "NOT_FOUND", "Not found.");
    }
    const uploadToken = c.req.header("x-upload-token");
    if (!uploadToken) {
      throw new AppError(401, "UNAUTHORIZED", "Missing X-Upload-Token header.");
    }
    const partHeader = c.req.header("x-part-number");
    const partNumber = partHeader ? Number(partHeader) : undefined;
    const body = await c.req.arrayBuffer();
    return ok(
      c,
      await simulateBindingUpload(
        c.env,
        c.get("user"),
        c.req.param("uploadId"),
        uploadToken,
        body,
        partNumber,
      ),
    );
  },
);

evidenceRoutes.post(
  "/uploads/:uploadId/complete",
  requireRoles("POLLING_UNIT_OFFICER"),
  async (c) => {
    const uploadToken = c.req.header("x-upload-token");
    if (!uploadToken) {
      throw new AppError(401, "UNAUTHORIZED", "Missing X-Upload-Token header.");
    }
    const raw = await c.req.json().catch(() => ({}));
    const body = parseOrThrow(completeUploadSchema, raw);
    return ok(
      c,
      await completeUpload(c.env, c.get("user"), c.req.param("uploadId"), uploadToken, body),
    );
  },
);

evidenceRoutes.post(
  "/uploads/:uploadId/abort",
  requireRoles("POLLING_UNIT_OFFICER"),
  async (c) => {
    const uploadToken = c.req.header("x-upload-token");
    if (!uploadToken) {
      throw new AppError(401, "UNAUTHORIZED", "Missing X-Upload-Token header.");
    }
    const raw = await c.req.json().catch(() => ({}));
    const body = parseOrThrow(abortUploadSchema, raw);
    return ok(
      c,
      await abortUpload(c.env, c.get("user"), c.req.param("uploadId"), uploadToken, body.reason),
    );
  },
);

evidenceRoutes.get("/submissions/:submissionId", async (c) => {
  return ok(c, await listSubmissionEvidence(c.env.DB, c.get("user"), c.req.param("submissionId")));
});

evidenceRoutes.get("/:evidenceId/download", async (c) => {
  const authz = await authorizeEvidenceDownload(c.env, c.get("user"), c.req.param("evidenceId"));
  if (authz.downloadUrl) {
    return ok(c, authz);
  }
  // Local binding simulation: stream through Worker only when credentials are absent.
  const streamed = await streamEvidenceForSimulation(
    c.env,
    c.get("user"),
    c.req.param("evidenceId"),
  );
  return new Response(streamed.bytes, {
    status: 200,
    headers: {
      "content-type": streamed.contentType,
      "content-disposition": `attachment; filename="${streamed.filename.replace(/"/g, "")}"`,
      "cache-control": "private, no-store",
      "x-checksum-sha256": streamed.checksum ?? "",
      "x-request-id": c.get("requestId"),
    },
  });
});

evidenceRoutes.get("/:evidenceId", async (c) => {
  return ok(c, await getEvidenceMetadata(c.env.DB, c.get("user"), c.req.param("evidenceId")));
});

evidenceRoutes.post("/:evidenceId/reject", requireRoles("SUPER_ADMIN"), async (c) => {
  const body = parseOrThrow(rejectEvidenceSchema, await c.req.json());
  return ok(c, await rejectEvidence(c.env.DB, c.get("user"), c.req.param("evidenceId"), body.reason));
});

evidenceRoutes.post("/:evidenceId/delete", requireRoles("SUPER_ADMIN"), async (c) => {
  const body = parseOrThrow(rejectEvidenceSchema, await c.req.json());
  return ok(
    c,
    await softDeleteEvidence(c.env, c.get("user"), c.req.param("evidenceId"), body.reason),
  );
});

evidenceRoutes.post("/ops/cleanup", requireRoles("SUPER_ADMIN"), async (c) => {
  return ok(c, await runEvidenceCleanup(c.env));
});
