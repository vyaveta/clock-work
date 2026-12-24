import { NonRetriableError } from "inngest";
import { runReplyCheck } from "@/features/campaigns/server/reply-check";
import { inngest } from "./client";

/** Looks for answers to someone's job emails, about once an hour for as long as any are waited for. See documentation/JOB_REPLIES.md. */
export const checkCampaignReplies = inngest.createFunction(
  {
    id: "check-campaign-replies",
    name: "Job campaign: look for replies",
    triggers: { event: "campaign/replies.due" },
    concurrency: { key: "event.data.userId", limit: 1 },
    retries: 3,
  },
  async ({ event, step }) => {
    const userId = typeof event.data?.userId === "string" ? event.data.userId : "";
    const slot = Number(event.data?.slot);
    if (!userId || !Number.isSafeInteger(slot) || slot <= 0) throw new NonRetriableError("userId and slot are required");
    return step.run("check-replies", () => runReplyCheck(userId, slot));
  },
);
