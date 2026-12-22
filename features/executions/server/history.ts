import "server-only";
import prisma from "@/lib/db";
import { ExecutionStatus, Prisma } from "@/lib/generated/prisma/client";
import { claimExecution, type ExecutionLimitError } from "@/lib/execution-limits";
import { notifyLimitReached, notifyRunFinished } from "@/features/notifications/server/service";

/**
 * Execution history: one row per run and one per node it ran.
 *
 * Every write here runs inside an Inngest step, so it happens once per run, not on
 * each replay. A history write that fails is logged and ignored: losing a log line
 * must never fail the user's workflow.
 */

export type EmailRecord = {
    to: string;
    subject: string;
    body: string;
    attachments?: string[];
    messageId?: string;
    threadId?: string;
};

/** What an executor can tell the history about a node, on top of its output. */
export type NodeReport = {
    /** Values the node actually used, after variables were filled in. */
    input?: Record<string, unknown>;
    email?: EmailRecord;
};

export type PlannedNode = {
    id: string;
    type: string;
    label: string;
    /** Connections into the node: which node, and which of its outputs. Older runs don't have this. */
    from?: { node: string; output: string }[];
    /** The For each loop this step is inside (the innermost one). Its steps are recorded per item, not on the main path. */
    loop?: string;
};

const MAX_JSON_CHARS = 40_000;
/** A loop records every step once per item, so what each one keeps is smaller. Emails are kept whole. */
const MAX_ITEM_JSON_CHARS = 6_000;
const SECRET_KEY = /authorization|api[-_]?key|token|secret|password|cookie/i;

/** Whether a name looks like it holds a secret, so the history shows •••••• instead of its value. */
export const isSecretKey = (key: string) => SECRET_KEY.test(key);

/** Makes any value safe to store as JSON: no binary data, no secrets, bounded size. */
export function toStoredJson(value: unknown, maxChars = MAX_JSON_CHARS): Prisma.InputJsonValue | typeof Prisma.DbNull {
    if (value === undefined || value === null) return Prisma.DbNull;
    let text: string;
    try {
        text = JSON.stringify(value, (key, item) => {
            if (key && SECRET_KEY.test(key) && typeof item === "string") return "••••••";
            if (typeof item === "bigint") return item.toString();
            if (item instanceof Uint8Array || (item && typeof item === "object" && item.type === "Buffer" && Array.isArray(item.data))) {
                return `[file, ${(item.byteLength ?? item.data.length).toLocaleString()} bytes]`;
            }
            return item;
        });
    } catch {
        return { unreadable: true };
    }
    if (text === undefined) return Prisma.DbNull;
    if (text.length > maxChars) return { truncated: true, preview: text.slice(0, maxChars) };
    return JSON.parse(text);
}

/** Variables a node added or changed, compared with the data it received. */
export function contextChanges(before: Record<string, unknown>, after: Record<string, unknown>) {
    const changes: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(after)) {
        if (before[key] !== value) changes[key] = value;
    }
    return Object.keys(changes).length ? changes : undefined;
}

const safely = async <T>(label: string, write: () => Promise<T>) => {
    try {
        return await write();
    } catch (error) {
        console.error(`Execution history: could not ${label}`, error);
        return null;
    }
};

type StartInput = {
    runId: string;
    userId: string;
    workflowId?: string;
    source: "workflow" | "campaign";
    title: string;
    triggerType?: string;
    triggerData?: unknown;
    plan?: PlannedNode[];
};

const startData = (input: StartInput) => ({
    userId: input.userId,
    workflowId: input.workflowId,
    source: input.source,
    title: input.title,
    triggerType: input.triggerType,
    triggerData: toStoredJson(input.triggerData),
    plan: toStoredJson(input.plan),
});

export function startExecution(input: StartInput) {
    return safely("start an execution", async () => {
        const execution = await prisma.execution.upsert({
            where: { inngestRunId: input.runId },
            create: { inngestRunId: input.runId, ...startData(input) },
            update: {},
            select: { id: true },
        });
        return execution.id;
    });
}

/**
 * Starts a workflow run that counts toward its owner's execution limits (lib/execution-limits.ts).
 * It throws an ExecutionLimitError instead of making the row when a limit is used up, and unlike
 * startExecution it doesn't hide a database error: a run that can't be counted must not slip through.
 */
export function startWorkflowExecution(input: Omit<StartInput, "source">) {
    return claimExecution(input.runId, startData({ ...input, source: "workflow" }));
}

/**
 * Notes in the history that a run was skipped because its owner reached an execution limit, so a
 * schedule or a webhook that stopped running can be explained. There is one note per workflow and
 * day (UTC) however many runs were skipped, so a schedule that fires every minute doesn't fill the
 * list. It is source "limit", which never counts toward a limit.
 */
export async function recordSkippedRun(input: { userId: string; workflowId: string; title: string; triggerType?: string; error: ExecutionLimitError }) {
    const now = new Date();
    const key = `limit:${input.workflowId}:${now.toISOString().slice(0, 10)}`;
    const noted = await safely("note a skipped run", () => prisma.execution.upsert({
        where: { inngestRunId: key },
        create: {
            inngestRunId: key,
            userId: input.userId,
            workflowId: input.workflowId,
            source: "limit",
            title: input.title,
            triggerType: input.triggerType,
            status: ExecutionStatus.CANCELLED,
            error: `Skipped. ${input.error.message}`,
            startedAt: now,
            completedAt: now,
        },
        update: {},
        select: { id: true },
    }));
    // Tells the owner once for each day or month, not once for each skipped run. It never throws.
    await notifyLimitReached({ userId: input.userId, hit: input.error.hit });
    return noted;
}

/** `scope` is "" for a step on the main path; see ExecutionStep.scope in the schema. */
export function startStep(executionId: string | null, step: {
    nodeId: string;
    nodeType: string;
    label: string;
    position: number;
    scope?: string;
    settings?: unknown;
    /** An email this step is about to send, so a failed send still shows it. */
    email?: EmailRecord;
}) {
    if (!executionId) return Promise.resolve(null);
    const { settings, email, scope = "", ...fields } = step;
    return safely("start a step", () => prisma.executionStep.upsert({
        where: { executionId_nodeId_scope: { executionId, nodeId: step.nodeId, scope } },
        create: { executionId, scope, ...fields, settings: toStoredJson(settings), email: toStoredJson(email ? { ...email, sent: false } : undefined) },
        update: { status: "running", startedAt: new Date() },
        select: { id: true },
    }));
}

export function finishStep(executionId: string | null, nodeId: string, result: {
    status: "success" | "failed";
    report?: NodeReport;
    output?: unknown;
    error?: string;
}, scope = "") {
    if (!executionId) return Promise.resolve(null);
    const emailSent = result.status === "success" && Boolean(result.report?.email);
    return safely("finish a step", () => prisma.$transaction([
        prisma.executionStep.update({
            where: { executionId_nodeId_scope: { executionId, nodeId, scope } },
            data: {
                status: result.status,
                input: toStoredJson(result.report?.input),
                output: toStoredJson(result.output),
                // Keep an email recorded when the step started unless the node reported a newer one.
                ...(result.report?.email ? { email: toStoredJson({ ...result.report.email, sent: emailSent }) } : {}),
                error: result.error,
                completedAt: new Date(),
            },
        }),
        ...(emailSent ? [prisma.execution.update({ where: { id: executionId }, data: { emailCount: { increment: 1 } } })] : []),
    ]));
}

/**
 * Tells the history how many items a loop on the main path is about to go through, so its row can
 * show "Item 4 of 12" while it runs. The step's finish replaces this with the full input.
 */
export function noteLoopStart(executionId: string | null, nodeId: string, input: Record<string, unknown>) {
    if (!executionId) return Promise.resolve(null);
    return safely("note a loop's size", () => prisma.executionStep.updateMany({
        where: { executionId, nodeId, scope: "" },
        data: { input: toStoredJson(input) },
    }));
}

/** What one step did for one item of a For each loop. */
export type ItemStepResult = {
    nodeId: string;
    nodeType: string;
    label: string;
    position: number;
    status: "success" | "failed";
    report?: NodeReport;
    output?: unknown;
    error?: string;
};

/**
 * Records everything the steps did for one item of a loop, in one write. A loop with many items
 * would otherwise spend two Inngest steps per node on every item, and one run can only hold so many.
 * Returns when the write finished (ms since 1970): the next item's start time, so each item shows how
 * long it took. Like every history write, it must not fail the run.
 */
export async function recordItem(executionId: string | null, item: { scope: string; startedAt: number; steps: ItemStepResult[] }) {
    const completedAt = new Date();
    if (!executionId || !item.steps.length) return completedAt.getTime();
    const startedAt = new Date(item.startedAt);
    const emailsSent = item.steps.filter((step) => step.status === "success" && step.report?.email).length;
    await safely("record a loop item", () => prisma.$transaction([
        ...item.steps.map((step) => {
            const email = step.report?.email ? toStoredJson({ ...step.report.email, sent: step.status === "success" }) : undefined;
            const fields = {
                status: step.status,
                input: toStoredJson(step.report?.input, MAX_ITEM_JSON_CHARS),
                output: toStoredJson(step.output, MAX_ITEM_JSON_CHARS),
                email,
                error: step.error,
                startedAt,
                completedAt,
            };
            return prisma.executionStep.upsert({
                where: { executionId_nodeId_scope: { executionId, nodeId: step.nodeId, scope: item.scope } },
                create: { executionId, scope: item.scope, nodeId: step.nodeId, nodeType: step.nodeType, label: step.label, position: step.position, ...fields },
                update: fields,
                select: { id: true },
            });
        }),
        ...(emailsSent ? [prisma.execution.update({ where: { id: executionId }, data: { emailCount: { increment: emailsSent } } })] : []),
    ]));
    return completedAt.getTime();
}

/**
 * Whether the run was stopped from the app, so nothing more of it may start. Stopping also tells Inngest to cancel
 * the run (stop.ts); this is what still holds if that call didn't get through. A read that fails answers no: a
 * hiccup here must not end a run that nobody stopped.
 */
export async function isStopped(executionId: string | null) {
    if (!executionId) return false;
    const execution = await safely("check whether a run was stopped", () =>
        prisma.execution.findUnique({ where: { id: executionId }, select: { status: true } }));
    return execution?.status === ExecutionStatus.CANCELLED;
}

/**
 * Ends a run's history. Only a run that is still going is ended, so one stopped from the app stays cancelled even
 * if it reaches its own finish afterwards. True when this call ended it, false when there was nothing left to end,
 * null when the write failed.
 */
export function finishExecution(runId: string, result: { status: ExecutionStatus; error?: string; errorNodeId?: string }) {
    return safely("finish an execution", async () => {
        const execution = await prisma.execution.findUnique({
            where: { inngestRunId: runId },
            select: { id: true, userId: true, workflowId: true, title: true, source: true },
        });
        if (!execution) return false;
        const ended = await prisma.$transaction(async (tx) => {
            const { count } = await tx.execution.updateMany({
                where: { id: execution.id, status: ExecutionStatus.RUNNING },
                data: { status: result.status, error: result.error ?? null, errorNodeId: result.errorNodeId ?? null, completedAt: new Date() },
            });
            if (!count) return false;
            // A step still "running" when its run ended never finished.
            await tx.executionStep.updateMany({
                where: { executionId: execution.id, status: "running" },
                data: { status: result.status === ExecutionStatus.CANCELLED ? "cancelled" : "failed", error: result.error, completedAt: new Date() },
            });
            // Nobody can answer an Approval request once its run has ended.
            await tx.approval.updateMany({ where: { executionId: execution.id, status: "PENDING" }, data: { status: "CANCELLED", decidedAt: new Date() } });
            return true;
        });
        if (!ended) return false;
        // Every way a run ends comes through here, so this is the one place its owner is told. Only a workflow's
        // own runs are news (a campaign email task is not), and the notification never throws or fails the run.
        if (execution.source === "workflow") {
            await notifyRunFinished({
                userId: execution.userId,
                runId,
                executionId: execution.id,
                workflowId: execution.workflowId,
                title: execution.title,
                status: result.status,
                error: result.error,
            });
        }
        return true;
    });
}
