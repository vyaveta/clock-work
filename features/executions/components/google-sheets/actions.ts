"use server";

import { headers } from "next/headers";
import { getClientSubscriptionToken } from "inngest/react";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import { inngest } from "@/inngest/client";
import { googleSheetsChannel } from "@/inngest/channels/google-sheets";
import { ownsNode } from "@/features/executions/server/node-access";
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

/** A token to follow this node's live status, or null unless it's a saved node in one of the signed-in user's workflows. */
export async function getGoogleSheetsRealtimeToken(nodeId: string) {
    if (!(await ownsNode(nodeId))) return null;
    return getClientSubscriptionToken(inngest, { channel: googleSheetsChannel({ name: nodeId }), topics: ["status"] });
}
