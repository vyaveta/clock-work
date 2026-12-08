"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import { isPublicAppUrl } from "@/features/files/server/public-link";

export type MetaConnection = {
    signedIn: boolean;
    /** Instagram downloads uploaded images from Clock Work, so the app must be reachable from the internet. */
    publicUploads: boolean;
    /** The Pages connected through the chosen Meta app. */
    pages: { pageId: string; name: string; instagramId: string | null; instagramUsername: string | null; connectedBy: string }[];
};

/** The Pages the signed-in user connected through one of their Meta apps (a credential). */
export async function getMetaConnection(credentialId?: string): Promise<MetaConnection> {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return { signedIn: false, publicUploads: false, pages: [] };
    const pages = credentialId
        ? await prisma.metaPage.findMany({
            where: { userId: session.user.id, credentialId },
            select: { pageId: true, name: true, instagramId: true, instagramUsername: true, connectedBy: true },
            orderBy: { name: "asc" },
        })
        : [];
    return { signedIn: true, publicUploads: isPublicAppUrl(), pages };
}

/** Forgets the Pages connected through one Meta app, and their tokens. Steps that use them fail until reconnected. */
export async function disconnectMeta(credentialId: string) {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) throw new Error("Sign in first.");
    const { count } = await prisma.metaPage.deleteMany({ where: { userId: session.user.id, credentialId } });
    return count;
}
