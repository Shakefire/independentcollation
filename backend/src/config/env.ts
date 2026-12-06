import { requireSessionSecret } from "../shared/types";
import type { AppEnv } from "./bindings";

export function readConfig(env: AppEnv) {
  return {
    environment: env.ENVIRONMENT,
    isProduction: env.ENVIRONMENT === "production",
    isDevelopment: env.ENVIRONMENT === "development" || env.ENVIRONMENT === "test",
    allowedOrigins: env.ALLOWED_ORIGINS.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    sessionSecret: () => requireSessionSecret(env as Env),
  };
}

/** @deprecated Prefer `readConfig` from `./env`. */
export { readConfig as readEnvironmentConfig };
