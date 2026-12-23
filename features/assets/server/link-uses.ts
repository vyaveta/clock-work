import "server-only";
import { createHash } from "node:crypto";
import { MongoServerError } from "mongodb";
import { MAX_RUN_LINKS, linkIdentity } from "../lib/links";
import { linkUsesCollection } from "./db";

/**
 * Which links an Assets step has already used, so "next unused" can move on. The files are in the person's own storage
 * and stay there; the link is not kept either, only a fingerprint of it. Every step remembers for itself, so two
 * workflows can go through the same links. Written up in documentation/ASSETS_AND_APIFY_NODES.md.
 */

export type LinkUse = { count: number; lastUsedAt: Date };

/** What the picking needs to know and change. An interface, so the rules can be checked without a database. */
export type LinkUses = {
    /** The links that were used, and when. A link that is not in the map was not. */
    read: (urls: string[]) => Promise<Map<string, LinkUse>>;
    /** Marks a link as used for the first time. False when another run got there first. */
    claim: (url: string) => Promise<boolean>;
    /** Uses a link again. Gives how often it was used, or null when another run took it since it was read. */
    claimAgain: (url: string, seen: LinkUse) => Promise<number | null>;
};

const fingerprint = (userId: string, nodeId: string, url: string) => createHash("sha256").update(`${userId}\n${nodeId}\n${linkIdentity(url)}`).digest("base64url");

/** One step's marks are kept for this many links. Beyond it the oldest go: links that come from a variable never run out. */
const MAX_REMEMBERED = MAX_RUN_LINKS * 2;

export function linkUsesOf(userId: string, nodeId: string): LinkUses {
    return {
        async read(urls) {
            const ids = urls.map((url) => [url, fingerprint(userId, nodeId, url)] as const);
            const found = await (await linkUsesCollection()).find({ _id: { $in: [...new Set(ids.map(([, id]) => id))] } }).toArray();
            const uses = new Map(found.map((use) => [use._id, { count: use.usedCount, lastUsedAt: use.lastUsedAt }]));
            return new Map(ids.flatMap(([url, id]) => {
                const use = uses.get(id);
                return use ? [[url, use] as const] : [];
            }));
        },
        async claim(url) {
            const uses = await linkUsesCollection();
            try {
                // The fingerprint is the document's id, so two runs at once can't both add it.
                await uses.insertOne({ _id: fingerprint(userId, nodeId, url), userId, nodeId, usedCount: 1, lastUsedAt: new Date() });
            } catch (error) {
                if (error instanceof MongoServerError && error.code === 11000) return false;
                throw error;
            }
            const extra = await uses.countDocuments({ userId, nodeId }) - MAX_REMEMBERED;
            if (extra > 0) {
                const oldest = await uses.find({ userId, nodeId }, { projection: { _id: 1 } }).sort({ lastUsedAt: 1 }).limit(extra).toArray();
                await uses.deleteMany({ _id: { $in: oldest.map((use) => use._id) } });
            }
            return true;
        },
        async claimAgain(url, seen) {
            const updated = await (await linkUsesCollection()).findOneAndUpdate(
                { _id: fingerprint(userId, nodeId, url), lastUsedAt: seen.lastUsedAt, usedCount: seen.count },
                { $inc: { usedCount: 1 }, $set: { lastUsedAt: new Date() } },
                { returnDocument: "after" },
            );
            return updated?.usedCount ?? null;
        },
    };
}

/** How many links a step has marked as used, whatever its settings hold now. */
export const countLinkUses = async (userId: string, nodeId: string) => (await linkUsesCollection()).countDocuments({ userId, nodeId });

/** Every link of a step counts as not used yet, so "next unused" starts from the first again. */
export async function resetLinkUses(userId: string, nodeId: string) {
    return (await (await linkUsesCollection()).deleteMany({ userId, nodeId })).deletedCount;
}
