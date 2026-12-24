import "server-only";
import { getOutreachCollection } from "@/lib/outreach";
import { isAnswered, type MailReply, type OutcomeChoice } from "../replies";

/**
 * Stores what the person says an email came to. Their choice stays when more mail arrives (see `mergeReply`); `none`
 * takes a wrong answer back, and the email waits for one again. False when it is not an email of theirs that was sent.
 */
export async function chooseOutcome(userId: string, id: string, choice: OutcomeChoice, now = new Date()) {
    const drafts = await getOutreachCollection();
    const email = { _id: id, userId, kind: { $ne: "follow_up" as const }, $or: [{ status: "sent" as const }, { sentAt: { $exists: true } }] };
    if (choice === "none") return (await drafts.updateOne(email, { $unset: { reply: "" } })).matchedCount > 0;
    const current = await drafts.findOne(email, { projection: { reply: 1 } });
    if (!current) return false;
    // The words of a person stay next to the outcome. Those of a machine would say something else.
    const kept = isAnswered(current.reply) && current.reply?.outcome !== "bounced" ? current.reply : null;
    const reply: MailReply = { ...(kept ?? { at: now }), outcome: choice, by: "you" };
    await drafts.updateOne(email, { $set: { reply } });
    await drafts.deleteMany({ userId, followsUp: id, status: { $in: ["drafted", "failed"] }, sentAt: { $exists: false } });
    return true;
}
