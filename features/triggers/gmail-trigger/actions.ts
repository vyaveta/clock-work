"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import prisma from "@/lib/db";
import { GMAIL_READ_SCOPE } from "@/features/executions/components/google-sheets/scope";
import { getGoogleAccessToken } from "@/features/google/access-token";
import { buildSearch, gmailTriggerProblem, parseSenders, senderMatches, toGmailTriggerData } from "./config";
import { getMessage, listMessageIds } from "./gmail-api";
import { parseMessage } from "./parse";

export type GmailTriggerStatus = {
    /** False until the workflow is saved with this trigger. */
    saved: boolean;
    /** A chain of checks is queued. */
    active: boolean;
    /** Checks ran before but are no longer queued, or are long overdue. */
    stopped: boolean;
    nextCheckAt: string | null;
    lastCheckedAt: string | null;
    /** Only mail received after this starts runs. */
    watchingSince: string | null;
    lastError: string | null;
    lastEmail: { subject: string; from: string; at: string } | null;
};

const none: GmailTriggerStatus = { saved: false, active: false, stopped: false, nextCheckAt: null, lastCheckedAt: null, watchingSince: null, lastError: null, lastEmail: null };

/** What the Gmail trigger's dialog shows about the saved trigger. Only for the workflow's owner. */
export async function getGmailTriggerStatus(nodeId: string): Promise<GmailTriggerStatus | null> {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session || !nodeId) return null;
    const node = await prisma.node.findFirst({ where: { id: nodeId, workflow: { userId: session.user.id } }, select: { id: true } });
    if (!node) return none;

    const state = await prisma.gmailTriggerState.findUnique({ where: { nodeId } });
    if (!state) return { ...none, saved: true };
    const slot = Number(state.slot);
    const last = state.lastEmail as { subject?: string; from?: string; at?: number } | null;
    return {
        saved: true,
        active: slot > 0,
        stopped: !!state.lastCheckedAt && (slot <= 0 || slot < Date.now() - 20 * 60_000),
        nextCheckAt: slot > 0 ? new Date(slot).toISOString() : null,
        lastCheckedAt: state.lastCheckedAt?.toISOString() ?? null,
        watchingSince: Number(state.since) > 0 ? new Date(Number(state.since)).toISOString() : null,
        lastError: state.lastError,
        lastEmail: last?.at ? { subject: String(last.subject ?? ""), from: String(last.from ?? ""), at: new Date(last.at).toISOString() } : null,
    };
}

export type GmailPreview = {
    matches?: { id: string; from: string; subject: string; date: string; snippet: string; link: string }[];
    error?: string;
};

/**
 * The newest emails in the signed in user's own Gmail that the filters in the dialog would match,
 * so they can be tried before saving. Reads headers only, and nothing is stored.
 */
export async function previewGmailMatches(data: Record<string, unknown>): Promise<GmailPreview> {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return { error: "Sign in again." };
    const config = toGmailTriggerData(data);
    const problem = gmailTriggerProblem(config);
    if (problem) return { error: problem.message };

    try {
        const token = await getGoogleAccessToken(session.user.id, GMAIL_READ_SCOPE, "Connect Google above, and allow reading your email.");
        const { ids } = await listMessageIds(token, buildSearch(config), { pages: 1, pageSize: 15 });
        const senders = parseSenders(config.mailFrom).valid;
        const matches: NonNullable<GmailPreview["matches"]> = [];
        for (const id of ids) {
            if (matches.length >= 5) break;
            const { email, automatic } = parseMessage(await getMessage(token, id, "metadata"));
            if (!senderMatches(email.fromEmail, senders) || (config.skipAutomatic && automatic)) continue;
            matches.push({ id, from: email.from || email.fromEmail, subject: email.subject, date: email.date, snippet: email.snippet, link: email.link });
        }
        return { matches };
    } catch (error) {
        return { error: error instanceof Error && error.message ? error.message : "Could not read Gmail." };
    }
}
