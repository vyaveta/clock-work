import "server-only";
import { getMongoDatabase } from "@/lib/mongodb";
import { EMPTY_PROFILE, type CampaignProfile } from "../profile";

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
