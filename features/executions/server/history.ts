import "server-only";
import prisma from "@/lib/db";
import { ExecutionStatus, Prisma } from "@/lib/generated/prisma/client";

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

export function startExecution(input: {
    runId: string;
    userId: string;
    workflowId?: string;
    source: "workflow" | "campaign";
    title: string;
    triggerType?: string;
    triggerData?: unknown;
    plan?: PlannedNode[];
}) {
    return safely("start an execution", async () => {
        const data = {
            userId: input.userId,
            workflowId: input.workflowId,
            source: input.source,
            title: input.title,
            triggerType: input.triggerType,
            triggerData: toStoredJson(input.triggerData),
            plan: toStoredJson(input.plan),
        };
        const execution = await prisma.execution.upsert({
            where: { inngestRunId: input.runId },
            create: { inngestRunId: input.runId, ...data },
            update: {},
            select: { id: true },
        });
        return execution.id;
    });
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

export function finishExecution(runId: string, result: { status: ExecutionStatus; error?: string; errorNodeId?: string }) {
    return safely("finish an execution", async () => {
        const execution = await prisma.execution.findUnique({ where: { inngestRunId: runId }, select: { id: true } });
        if (!execution) return null;
        await prisma.$transaction([
            prisma.execution.update({
                where: { id: execution.id },
                data: { status: result.status, error: result.error ?? null, errorNodeId: result.errorNodeId ?? null, completedAt: new Date() },
            }),
            // A step still "running" when its run ended never finished.
            prisma.executionStep.updateMany({
                where: { executionId: execution.id, status: "running" },
                data: { status: result.status === ExecutionStatus.CANCELLED ? "cancelled" : "failed", error: result.error, completedAt: new Date() },
            }),
            // Nobody can answer an Approval request once its run has ended.
            prisma.approval.updateMany({ where: { executionId: execution.id, status: "PENDING" }, data: { status: "CANCELLED", decidedAt: new Date() } }),
        ]);
        return execution.id;
    });
}
