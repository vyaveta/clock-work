"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import type { FeedStates } from "./state";

export type RssTriggerStatus = {
    /** False until the workflow is saved with this trigger. */
    saved: boolean;
    /** A chain of checks is queued. */
    active: boolean;
    /** Checks ran before but are no longer queued, or are long overdue. */
    stopped: boolean;
    nextCheckAt: string | null;
    lastCheckedAt: string | null;
    feeds: {
        url: string;
        title: string | null;
        newest: { title: string; link: string | null; published: string | null } | null;
        error: string | null;
        /** Set while the feed asked to be left alone (cache headers, Retry-After or repeated errors) past the next check. */
        waitingUntil: string | null;
        watchingSince: string | null;
    }[];
};

const iso = (value: number | undefined) => (value ? new Date(value).toISOString() : null);

/** What the RSS Trigger dialog shows about the saved trigger. Only for the workflow's owner. */
export async function getRssTriggerStatus(nodeId: string): Promise<RssTriggerStatus | null> {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session || !nodeId) return null;
    const node = await prisma.node.findFirst({ where: { id: nodeId, workflow: { userId: session.user.id } }, select: { id: true } });
    if (!node) return { saved: false, active: false, stopped: false, nextCheckAt: null, lastCheckedAt: null, feeds: [] };

    const state = await prisma.rssTriggerState.findUnique({ where: { nodeId } });
    if (!state) return { saved: true, active: false, stopped: false, nextCheckAt: null, lastCheckedAt: null, feeds: [] };
    const slot = Number(state.slot);
    const now = Date.now();
    return {
        saved: true,
        active: slot > 0,
        stopped: !!state.lastCheckedAt && (slot <= 0 || slot < now - 20 * 60_000),
        nextCheckAt: slot > 0 ? new Date(slot).toISOString() : null,
        lastCheckedAt: state.lastCheckedAt?.toISOString() ?? null,
        feeds: Object.values((state.feeds ?? {}) as FeedStates).map((feed) => ({
            url: feed.url,
            title: feed.title ?? null,
            newest: feed.newest ? { title: feed.newest.title, link: feed.newest.link, published: feed.newest.published } : null,
            error: feed.error ?? null,
            // A wait that ends before the next check changes nothing, so it is not shown.
            waitingUntil: feed.notBefore && feed.notBefore > Math.max(now, slot) ? iso(feed.notBefore) : null,
            watchingSince: iso(feed.baselineAt),
        })),
    };
}
