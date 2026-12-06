import path from "node:path";
import {
  defineWorkersConfig,
  readD1Migrations,
} from "@cloudflare/vitest-pool-workers/config";

export default defineWorkersConfig(async () => {
  const migrations = await readD1Migrations(path.join(__dirname, "migrations"));

  return {
    test: {
      globals: true,
      // PBKDF2 user-create/login paths are CPU-heavy under parallel workers.
      testTimeout: 20_000,
      setupFiles: ["./tests/apply-migrations.ts"],
      // singleWorker reduces Windows Miniflare D1 EBUSY teardown flakes under Queues.
      fileParallelism: false,
      poolOptions: {
        workers: {
          singleWorker: true,
          wrangler: { configPath: "./wrangler.toml" },
          miniflare: {
            bindings: {
              SESSION_SECRET: "test-only-session-secret-32chars-min",
              ENVIRONMENT: "test",
              TEST_MIGRATIONS: migrations,
            },
          },
        },
      },
    },
  };
});
