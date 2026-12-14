"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";

export type LinkedInConnection = {
    signedIn: boolean;
    /** The profiles connected through the chosen LinkedIn app. `daysLeft` is 0 once the sign-in has ended. */
    accounts: { memberId: string; name: string; expiresAt: string; daysLeft: number }[];
};

/** The profiles the signed-in user connected through one of their LinkedIn apps (a credential). */
export async function getLinkedInConnection(credentialId?: string): Promise<LinkedInConnection> {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return { signedIn: false, accounts: [] };
    const rows = credentialId
        ? await prisma.linkedInAccount.findMany({
            where: { userId: session.user.id, credentialId },
            select: { memberId: true, name: true, expiresAt: true },
            orderBy: { name: "asc" },
        })
        : [];
    const now = Date.now();
    return {
        signedIn: true,
        accounts: rows.map((row) => ({
            memberId: row.memberId,
            name: row.name,
            expiresAt: row.expiresAt.toISOString(),
            daysLeft: Math.max(0, Math.ceil((row.expiresAt.getTime() - now) / 86_400_000)),
        })),
    };
}

/** Forgets the profiles connected through one LinkedIn app, and their tokens. Steps that use them fail until reconnected. */
export async function disconnectLinkedIn(credentialId: string) {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) throw new Error("Sign in first.");
    const { count } = await prisma.linkedInAccount.deleteMany({ where: { userId: session.user.id, credentialId } });
    return count;
}
