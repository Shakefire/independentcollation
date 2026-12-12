import { env } from "cloudflare:test";
import { desc } from "drizzle-orm";
import { createDb } from "../src/db/client";
import { evidenceCleanupRuns } from "../src/db/schema";
import worker from "../src/index";

/**
 * The cleanup function runs when something calls the worker schedule hook.
 * wrangler.toml still has the cron trigger commented out, and production has
 * no cron. This test calls the hook directly. It does not turn the schedule on.
 */
describe("evidence cleanup schedule", () => {
  it("finishes a cleanup run when the schedule hook is called", async () => {
    let pending: Promise<unknown> = Promise.resolve();
    const ctx = {
      waitUntil(promise: Promise<unknown>) {
        pending = promise;
      },
      passThroughOnException() {},
    } as ExecutionContext;

    await worker.scheduled(
      { scheduledTime: Date.now(), cron: "15 * * * *" } as ScheduledController,
      env,
      ctx,
    );
    await pending;

    const [run] = await createDb(env.DB)
      .select()
      .from(evidenceCleanupRuns)
      .orderBy(desc(evidenceCleanupRuns.startedAt))
      .limit(1);
    expect(run?.finishedAt).toEqual(expect.any(String));
    expect(run?.detailJson).toContain("requeuedJobs");
  });
});
