import { requireSessionSecret } from "../shared/types";
import type { AppEnv } from "./bindings";

/**
 * Matches this project's Vercel production & preview deployment origins
 * (e.g. https://erms-public-cidhc26bl-shakefires-projects.vercel.app).
 */
const TRUSTED_VERCEL_PREVIEW_ORIGIN =
  /^https:\/\/(erms-public|erms-public-web|erms-super-admin|super-admin)(-[a-z0-9-]+)?\.vercel\.app$/i;

export function isTrustedOrigin(
  origin: string,
  configured: readonly string[],
  isDevelopment: boolean,
): boolean {
  if (configured.includes(origin)) return true;
  if (TRUSTED_VERCEL_PREVIEW_ORIGIN.test(origin)) return true;
  if (isDevelopment && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    return true;
  }
  return false;
}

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
