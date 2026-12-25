import "server-only";
import prisma from "@/lib/db";
import { isMissingTable } from "@/lib/missing-table";

/**
 * Which sign-in a push address belongs to: what makes "your phone" out of an address nobody can read. Everything here
 * does nothing while the app's database doesn't have the column for it yet, and push itself works without it.
 */

type SignIn = { id: string; userAgent?: string | null };

async function tolerant<T>(work: () => Promise<T>, otherwise: T): Promise<T> {
    try {
        return await work();
    } catch (error) {
        if (isMissingTable(error)) return otherwise;
        throw error;
    }
}

/** Notes that this browser is where someone is signed in now. False when push isn't turned on in it. */
export const linkToSession = (userId: string, endpoint: string, session: SignIn) => tolerant(async () => {
    const { count } = await prisma.pushSubscription.updateMany({
        where: { endpoint, userId },
        data: { sessionId: session.id, ...(session.userAgent ? { userAgent: session.userAgent } : {}) },
    });
    return count > 0;
}, false);

/** Takes the push addresses of sign-ins that are about to end out of the list. */
export const forgetSessions = (userId: string, which: { id: string } | { not: string }) => tolerant(async () => {
    const { count } = await prisma.pushSubscription.deleteMany({
        where: { userId, sessionId: "id" in which ? which.id : { not: which.not } },
    });
    return count;
}, 0);

export type PushDevice = { id: string; sessionId: string | null; userAgent: string | null; createdAt: Date };

/** Someone's devices with push turned on, the newest first. */
export async function pushDevices(userId: string): Promise<PushDevice[]> {
    const which = { where: { userId }, orderBy: { createdAt: "desc" as const } };
    const known = { id: true, userAgent: true, createdAt: true } as const;
    const found = await tolerant(() => prisma.pushSubscription.findMany({ ...which, select: { ...known, sessionId: true } }), null);
    return found ?? (await prisma.pushSubscription.findMany({ ...which, select: known })).map((device) => ({ ...device, sessionId: null }));
}
