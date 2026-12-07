"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import { metaAppConfig } from "@/features/meta/server/graph";
import { isPublicAppUrl } from "@/features/files/server/public-link";

export type MetaConnection = {
    signedIn: boolean;
    /** META_APP_ID and META_APP_SECRET are set on the server. */
    configured: boolean;
    /** Instagram downloads uploaded images from Clock Work, so the app must be reachable from the internet. */
    publicUploads: boolean;
    pages: { pageId: string; name: string; instagramId: string | null; instagramUsername: string | null; connectedBy: string }[];
};

export async function getMetaConnection(): Promise<MetaConnection> {
    const session = await auth.api.getSession({ headers: await headers() });
    const configured = Boolean(metaAppConfig());
    if (!session) return { signedIn: false, configured, publicUploads: false, pages: [] };
    const pages = await prisma.metaPage.findMany({
        where: { userId: session.user.id },
        select: { pageId: true, name: true, instagramId: true, instagramUsername: true, connectedBy: true },
        orderBy: { name: "asc" },
    });
    return { signedIn: true, configured, publicUploads: isPublicAppUrl(), pages };
}

/** Forgets every connected Page and its tokens. Workflows that use them fail until reconnected. */
export async function disconnectMeta() {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) throw new Error("Sign in first.");
    const { count } = await prisma.metaPage.deleteMany({ where: { userId: session.user.id } });
    return count;
}
