import { NonRetriableError } from "inngest";
import { sendReminders } from "@/features/quests/server/reminders";
import { inngest } from "./client";

/** Reminds someone of their quests, at the times something is due. See documentation/LIFE_QUESTS.md. */
export const remindOfQuests = inngest.createFunction(
  {
    id: "life-quests-reminders",
    name: "Life Quests: send reminders",
    triggers: { event: "campaign/quests.due" },
    concurrency: { key: "event.data.userId", limit: 1 },
    retries: 3,
  },
  async ({ event, step }) => {
    const userId = typeof event.data?.userId === "string" ? event.data.userId : "";
    const slot = Number(event.data?.slot);
    if (!userId || !Number.isSafeInteger(slot) || slot <= 0) throw new NonRetriableError("userId and slot are required");
    return step.run("send-reminders", () => sendReminders(userId, slot));
  },
);
