import { applyD1Migrations, env } from "cloudflare:test";

// Isolated Vitest D1 starts empty; apply Wrangler SQL migrations before tests.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
