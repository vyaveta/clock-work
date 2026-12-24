import "server-only";
import { getMongoDatabase } from "@/lib/mongodb";
import { EMPTY_PROFILE, MAX_DO_NOT_CONTACT, type CampaignProfile } from "../profile";
import { blockedBy, parseDoNotContact } from "../send-limits";

// Stored next to the other campaign data, one document per user.
const collection = async () => (await getMongoDatabase()).collection<CampaignProfile & { _id: string; updatedAt: Date }>("campaign_profiles");

export async function getCampaignProfile(userId: string): Promise<CampaignProfile> {
    const saved = await (await collection()).findOne({ _id: userId });
    if (!saved) return { ...EMPTY_PROFILE };
    const { _id, updatedAt: _updatedAt, ...profile } = saved;
    return { ...EMPTY_PROFILE, ...profile };
}

export async function saveCampaignProfile(userId: string, profile: CampaignProfile) {
    await (await collection()).updateOne({ _id: userId }, { $set: { ...profile, updatedAt: new Date() } }, { upsert: true });
}

/** Adds addresses to the Never email list, each on a line of its own. Those the list covers already are left out. */
export async function addDoNotContact(userId: string, emails: string[]) {
    // Only the text that was read is replaced, so an edit made at the same moment is not lost: it is read again instead.
    for (let attempt = 0; attempt < 3; attempt++) {
        const { doNotContact } = await getCampaignProfile(userId);
        const entries = parseDoNotContact(doNotContact);
        const added = [...new Set(emails.map((email) => email.toLowerCase()))].filter((email) => !blockedBy(entries, { email }));
        const next = [doNotContact.trimEnd(), ...added].filter(Boolean).join("\n");
        if (!added.length || next.length > MAX_DO_NOT_CONTACT) return;
        const result = await (await collection()).updateOne(
            { _id: userId, doNotContact: doNotContact || { $in: [null as unknown as string, ""] } },
            { $set: { doNotContact: next, updatedAt: new Date() } },
        );
        if (result.matchedCount) return;
    }
}
