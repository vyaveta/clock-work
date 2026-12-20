import "server-only";
import dns from "node:dns/promises";
import { getMongoDatabase } from "@/lib/mongodb";
import { getOutreachCollection } from "@/lib/outreach";
import { blockedBy, checkSend, DAY_MS, parseDoNotContact, SEND_LIMITS, type PastSend } from "../send-limits";
import { getCampaignProfile } from "./profile";

/** An email a workflow sent to someone the job search found. The campaign's own are in outreach_drafts. */
type WorkflowSend = { userId: string; email: string; company?: string; at: Date };

const workflowSends = async () => (await getMongoDatabase()).collection<WorkflowSend>("outreach_sends");

export const getDoNotContact = async (userId: string) => parseDoNotContact((await getCampaignProfile(userId)).doNotContact);

/**
 * Job emails sent in the company window, from the campaign and from workflows, plus (unless
 * `waiting` is off) those queued to go out. `except` leaves out the draft being decided on.
 */
export async function getSendHistory(userId: string, now: number, { except, waiting = true }: { except?: string; waiting?: boolean } = {}): Promise<PastSend[]> {
    const since = new Date(now - SEND_LIMITS.companyDays * DAY_MS);
    const [campaign, workflow] = await Promise.all([
        (await getOutreachCollection()).find({
            userId,
            $or: [
                { sentAt: { $gte: since } },
                // Sent before send times were recorded.
                { status: "sent", sentAt: { $exists: false }, updatedAt: { $gte: since } },
                ...(waiting ? [{ status: { $in: ["queued" as const, "sending" as const] }, sendAt: { $exists: true } }] : []),
            ],
        }).toArray(),
        (await workflowSends()).find({ userId, at: { $gte: since } }).toArray(),
    ]);
    return [
        ...campaign.filter((draft) => draft._id !== except).map((draft) => ({
            email: draft.contactEmail,
            company: draft.company,
            at: new Date(draft.sentAt ?? (draft.status === "sent" ? draft.updatedAt : draft.sendAt!)).getTime(),
        })),
        ...workflow.map((send) => ({ email: send.email, company: send.company, at: new Date(send.at).getTime() })),
    ];
}

/** Every address the campaign has emailed or is about to, however long ago. */
export async function getContactedAddresses(userId: string) {
    const drafts = await (await getOutreachCollection())
        .find({ userId, $or: [{ status: { $in: ["queued", "sending", "sent"] } }, { sentAt: { $exists: true } }] })
        .project<{ contactEmail: string }>({ contactEmail: 1 })
        .toArray();
    return new Set(drafts.map((draft) => draft.contactEmail.toLowerCase()));
}

/** How far back the page is told when emails went out: enough to cover a whole day in any time zone, daylight saving included. */
const SENT_TIMES_WINDOW_MS = 2 * DAY_MS;
/** The most send times sent to the page. Pacing keeps a campaign far below this (one email every 90 seconds or more). */
export const MAX_SENT_TIMES = 3000;

/**
 * When job emails last went out, and what is still waiting to go out. The count of today's emails is not made here:
 * a day starts at the person's own midnight and the server does not know their time zone, so the page counts the
 * times itself.
 */
export async function getSendStatus(userId: string) {
    const now = Date.now();
    const [history, queued] = await Promise.all([
        getSendHistory(userId, now, { waiting: false }),
        (await getOutreachCollection()).find({ userId, status: { $in: ["queued", "sending"] }, sendAt: { $exists: true } }).toArray(),
    ]);
    const last = Math.max(0, ...queued.map((draft) => new Date(draft.sendAt!).getTime()));
    return {
        /** Campaign emails and workflow emails to job contacts, newest first. */
        sentTimes: history
            .map((send) => send.at)
            .filter((at) => Number.isFinite(at) && at > now - SENT_TIMES_WINDOW_MS)
            .sort((a, b) => b - a)
            .slice(0, MAX_SENT_TIMES),
        waiting: queued.length,
        /** Minutes until the last queued email is due. */
        minutes: queued.length ? Math.max(1, Math.ceil((last - now) / 60_000)) : 0,
    };
}

export type SendStatus = Awaited<ReturnType<typeof getSendStatus>>;

/**
 * Whether a domain can receive mail, so addresses that would bounce are not tried. Only a definite
 * "no" counts: a lookup that fails for any other reason must not block a good address.
 */
export async function hasMailServer(domain: string) {
    try {
        // A single record with an empty host means the domain takes no mail.
        return (await dns.resolveMx(domain)).some((record) => record.exchange && record.exchange !== ".");
    } catch (error) {
        const { code } = error as { code?: string };
        if (code === "ENOTFOUND") return false;
        if (code !== "ENODATA") return true;
        // No MX record: mail then goes to the domain's own address, if it has one.
        return dns.resolve(domain).then(() => true, (failure: { code?: string }) => failure.code !== "ENODATA" && failure.code !== "ENOTFOUND");
    }
}

/** The company of an address the job search found, or null when the address is not a job contact. */
async function findJobContact(userId: string, email: string) {
    const exact = new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
    const job = await (await getMongoDatabase()).collection("matched_jobs")
        .findOne({ userId, $or: [{ hrEmails: exact }, { generalEmails: exact }] }, { projection: { company: 1 } });
    if (job) return { company: String(job.company ?? "") };
    const draft = await (await getOutreachCollection()).findOne({ userId, contactEmail: email.toLowerCase() });
    return draft ? { company: draft.company } : null;
}

/**
 * The same rules for a workflow's Gmail node. The "Never email" list covers every recipient; the
 * limits only cover job contacts, so a workflow that mails its owner or a team is not held back.
 */
export async function checkWorkflowSend(userId: string, to: string) {
    // Without MongoDB there is no job search or campaign, so there is nothing to protect.
    if (!process.env.MONGODB_URI) return { block: undefined, contact: null };
    const doNotContact = await getDoNotContact(userId);
    const contact = await findJobContact(userId, to);
    const recipient = { email: to, company: contact?.company };
    const entry = blockedBy(doNotContact, recipient);
    if (entry) return { block: `It matches "${entry}" on your Never email list.`, contact };
    if (!contact) return { block: undefined, contact };
    const now = Date.now();
    const block = checkSend(recipient, await getSendHistory(userId, now, { waiting: false }), doNotContact, now);
    if (block) return { block: block.reason, contact };
    const domain = to.slice(to.lastIndexOf("@") + 1);
    return { block: await hasMailServer(domain) ? undefined : `${domain} cannot receive email.`, contact };
}

export async function recordWorkflowSend(userId: string, send: { email: string; company?: string }) {
    await (await workflowSends()).insertOne({ userId, email: send.email.toLowerCase(), company: send.company, at: new Date() });
}
