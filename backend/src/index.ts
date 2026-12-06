import { createApp } from "./app";
import { authentication, requireRoles } from "./middleware/authentication";
import { runEvidenceCleanup } from "./modules/evidence/cleanup";
import {
  handleEvidenceVerifyBatch,
  type EvidenceVerifyMessage,
} from "./modules/evidence/verification";

export const app = createApp();

export { authentication, requireRoles, createApp };

/**
 * Worker entry — HTTP control plane + optional queue/cron consumers.
 * File bytes never transit this Worker for evidence uploads (presigned R2).
 * Production cron/queue resources must not be activated without approval.
 */
export default {
  fetch: app.fetch.bind(app),

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runEvidenceCleanup(env));
  },

  async queue(
    batch: MessageBatch<EvidenceVerifyMessage>,
    env: Env,
  ): Promise<void> {
    if (batch.queue.includes("evidence-verify")) {
      await handleEvidenceVerifyBatch(env, batch);
      return;
    }
    for (const message of batch.messages) {
      message.ack();
    }
  },
};
