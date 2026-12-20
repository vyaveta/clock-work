import "server-only";
import { getMongoDatabase } from "@/lib/mongodb";
import { cleanCareer, emptyCareer, keySkillsOf, type CareerProfile } from "../profile";

// Stored next to the other campaign data, one document per user. `keySkills` is a copy of the starred skills: it is
// all the public profile ever reads, so nothing else in this document can reach another person's screen.
type Saved = CareerProfile & { _id: string; keySkills: string[]; updatedAt: Date };
const collection = async () => (await getMongoDatabase()).collection<Saved>("career_profiles");

/** The saved profile, cleaned again so an old or hand-edited document cannot break a page. */
export async function getCareer(userId: string): Promise<CareerProfile> {
    const saved = await (await collection()).findOne({ _id: userId });
    return saved ? cleanCareer(saved).career : emptyCareer();
}

export async function saveCareer(userId: string, career: CareerProfile) {
    await (await collection()).updateOne(
        { _id: userId },
        { $set: { ...career, keySkills: keySkillsOf(career), updatedAt: new Date() } },
        { upsert: true },
    );
}

/** The skills this person shows on their profile, and nothing else of their career details. */
export async function getKeySkills(userId: string): Promise<string[]> {
    const saved = await (await collection()).findOne({ _id: userId }, { projection: { keySkills: 1 } });
    const names = Array.isArray(saved?.keySkills) ? saved.keySkills : [];
    return keySkillsOf(cleanCareer({ skills: names.map((name) => ({ name, key: true })) }).career);
}

/**
 * The same for a profile page, which must still open when the skills cannot be read: it shows none, and the failure is
 * logged by its kind only.
 */
export async function keySkillsForProfile(userId: string): Promise<string[]> {
    try {
        return await getKeySkills(userId);
    } catch (error) {
        console.error("Could not read the key skills of a profile", (error as { name?: string } | null)?.name);
        return [];
    }
}
