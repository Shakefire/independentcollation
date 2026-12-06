import { Hono } from "hono";
import { auditRoutes } from "../modules/audit/routes";
import { authRoutes } from "../modules/auth/routes";
import { collationRoutes } from "../modules/collation/routes";
import { dashboardRoutes } from "../modules/dashboard/routes";
import { electionRoutes } from "../modules/elections/routes";
import { exportRoutes } from "../modules/exports/routes";
import { geographyRoutes } from "../modules/geography/routes";
import { partyRoutes } from "../modules/parties/routes";
import { evidenceRoutes } from "../modules/evidence/routes";
import { notificationRoutes } from "../modules/notifications/routes";
import { publicationRoutes } from "../modules/publication/routes";
import { publicRoutes } from "../modules/public/routes";
import { resultRoutes } from "../modules/results/routes";
import { userExportRoutes } from "../modules/user-exports/routes";
import { userAdminRoutes } from "../modules/users/routes";
import type { AppVariables } from "../shared/types";
import { healthRoutes } from "./health.routes";
import { readinessRoutes } from "./readiness.routes";

export function registerV1Routes() {
  const v1 = new Hono<{ Bindings: Env; Variables: AppVariables }>();

  v1.route("/health", healthRoutes);
  v1.route("/ready", readinessRoutes);

  // Unauthenticated published-results surface (Phase 10).
  v1.route("/public", publicRoutes);

  v1.route("/auth", authRoutes);
  v1.route("/geography", geographyRoutes);
  v1.route("/user-exports", userExportRoutes);
  v1.route("/parties", partyRoutes);
  v1.route("/elections", electionRoutes);
  v1.route("/users", userAdminRoutes);
  v1.route("/results", resultRoutes);
  v1.route("/evidence", evidenceRoutes);
  v1.route("/audit", auditRoutes);
  v1.route("/dashboard", dashboardRoutes);
  v1.route("/publications", publicationRoutes);
  v1.route("/collation", collationRoutes);
  v1.route("/notifications", notificationRoutes);
  v1.route("/exports", exportRoutes);

  return v1;
}
