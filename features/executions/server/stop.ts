import "server-only";
import prisma from "@/lib/db";
import { ExecutionStatus } from "@/lib/generated/prisma/enums";
import { inngest } from "@/inngest/client";
import { finishExecution } from "./history";

/** Saved on a run stopped from the app, and on the step it was in the middle of. */
export const STOPPED_MESSAGE = "Stopped by you. A step that was already running may still have finished.";

/**
 * Tells Inngest to cancel one run: no more of its steps start, and a wait (Delay, Approval) ends at once. The SDK
 * has no method for this, so it is Inngest's REST API, at the address and with the key the client already uses.
 * The local dev server needs no key.
 */
async function cancelInngestRun(runId: string) {
    const url = new URL(`/v1/runs/${encodeURIComponent(runId)}`, inngest.apiBaseUrl);
    const call = (key?: string) => fetch(url, {
        method: "DELETE",
        headers: { ...inngest.headers, ...(key ? { Authorization: `Bearer ${key}` } : {}) },
        signal: AbortSignal.timeout(10_000),
    });
    let response = await call(inngest.signingKey);
    // While the signing key is being changed, the old one may be the one that works.
    if ((response.status === 401 || response.status === 403) && inngest.signingKeyFallback) response = await call(inngest.signingKeyFallback);
    if (!response.ok) throw new Error(`Inngest answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
}

/**
 * Stops one of the user's workflow runs, or returns null when they have no such run. The history is closed first,
 * which is what the run itself checks before each step; then Inngest is told to cancel it. `stopped` is false when
 * the run had already ended.
 */
export async function stopRun(userId: string, executionId: string) {
    const execution = await prisma.execution.findFirst({
        where: { id: executionId, userId, source: "workflow" },
        select: { inngestRunId: true },
    });
    if (!execution) return null;
    const ended = await finishExecution(execution.inngestRunId, { status: ExecutionStatus.CANCELLED, error: STOPPED_MESSAGE });
    if (ended === null) throw new Error("The run could not be stopped just now. Try again.");
    if (!ended) return { stopped: false };
    try {
        await cancelInngestRun(execution.inngestRunId);
    } catch (error) {
        // The run still ends before its next step. Only a wait goes on until it is over, and then does nothing.
        console.error("Could not tell Inngest to cancel a run", error);
    }
    return { stopped: true };
}
