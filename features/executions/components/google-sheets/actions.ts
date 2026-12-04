"use server";

import { headers } from "next/headers";
import { getClientSubscriptionToken } from "inngest/react";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import { inngest } from "@/inngest/client";
import { googleSheetsChannel } from "@/inngest/channels/google-sheets";
import { SHEETS_SCOPE } from "./scope";

export async function getSheetsConnectionStatus() {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return false;
    const account = await prisma.account.findFirst({
        where: { userId: session.user.id, providerId: "google", scope: { contains: SHEETS_SCOPE }, refreshToken: { not: null } },
        select: { id: true },
    });
    return !!account;
}

export async function getGoogleSheetsRealtimeToken(nodeId: string) {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session || !nodeId) throw new Error("Not allowed");
    return getClientSubscriptionToken(inngest, { channel: googleSheetsChannel({ name: nodeId }), topics: ["status"] });
}
