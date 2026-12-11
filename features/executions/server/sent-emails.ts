import "server-only";
import prisma from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import type { StoredEmail } from "@/features/executions/components/history/email-card";
import type { RunSource } from "@/features/executions/components/history/source-picker";

export const EMAILS_PER_PAGE = 20;

export type SentEmailFilters = {
    status?: "sent" | "failed";
    /** A workflow id, or "campaign" for job campaign emails. */
    source?: string;
    q?: string;
    page: number;
};

/** Reads the filters from the page's URL. */
export function parseEmailFilters(params: Record<string, string | string[] | undefined>): SentEmailFilters {
    const one = (key: string) => (Array.isArray(params[key]) ? params[key][0] : params[key])?.trim() || undefined;
    const status = one("status");
    return {
        status: status === "sent" || status === "failed" ? status : undefined,
        source: one("source"),
        q: one("q")?.slice(0, 100),
        page: Math.max(1, Number.parseInt(one("page") ?? "1", 10) || 1),
    };
}

/**
 * The emails a user's workflows (and campaigns) sent, newest first. Nothing is stored for this page:
 * a run's history already keeps every email a step sent or tried to send, with its recipient, text,
 * files and Gmail ids.
 */
export async function getSentEmails(userId: string, filters: SentEmailFilters) {
    const mine: Prisma.ExecutionStepWhereInput[] = [
        { NOT: { email: { equals: Prisma.DbNull } } },
        {
            execution: {
                userId,
                ...(filters.source === "campaign" ? { source: "campaign" } : filters.source ? { workflowId: filters.source } : {}),
            },
        },
        ...(filters.q ? [{
            OR: [
                { email: { path: ["to"], string_contains: filters.q, mode: "insensitive" as const } },
                { email: { path: ["subject"], string_contains: filters.q, mode: "insensitive" as const } },
            ],
        }] : []),
    ];
    const outcome = (sent: boolean): Prisma.ExecutionStepWhereInput => ({ email: { path: ["sent"], equals: sent } });
    const where: Prisma.ExecutionStepWhereInput = {
        AND: [...mine, ...(filters.status ? [outcome(filters.status === "sent")] : [])],
    };

    const [steps, total, sent, failed, perWorkflow, workflows] = await Promise.all([
        prisma.executionStep.findMany({
            where,
            orderBy: [{ startedAt: "desc" }, { id: "desc" }],
            skip: (filters.page - 1) * EMAILS_PER_PAGE,
            take: EMAILS_PER_PAGE,
            select: {
                id: true, nodeId: true, scope: true, label: true, status: true, error: true, startedAt: true, email: true,
                execution: { select: { id: true, title: true, source: true, workflowId: true } },
            },
        }),
        prisma.executionStep.count({ where }),
        // Tab counts follow every filter except the tab itself.
        prisma.executionStep.count({ where: { AND: [...mine, outcome(true)] } }),
        prisma.executionStep.count({ where: { AND: [...mine, outcome(false)] } }),
        prisma.execution.groupBy({ by: ["source", "workflowId"], where: { userId, emailCount: { gt: 0 } }, _sum: { emailCount: true } }),
        prisma.workFlow.findMany({ where: { userId }, select: { id: true, name: true } }),
    ]);

    const names = new Map(workflows.map((workflow) => [workflow.id, workflow.name]));
    const campaignEmails = perWorkflow.filter((row) => row.source === "campaign").reduce((sum, row) => sum + (row._sum.emailCount ?? 0), 0);
    const sources: RunSource[] = [
        ...perWorkflow.flatMap((row) => row.source !== "campaign" && row.workflowId && names.has(row.workflowId)
            ? [{ id: row.workflowId, name: names.get(row.workflowId)!, kind: "workflow" as const, runs: row._sum.emailCount ?? 0 }]
            : []),
        ...(campaignEmails ? [{ id: "campaign", name: "Job campaign emails", kind: "campaign" as const, runs: campaignEmails }] : []),
    ].sort((a, b) => b.runs - a.runs);

    return {
        items: steps.map((step) => ({
            id: step.id,
            nodeId: step.nodeId,
            scope: step.scope,
            label: step.label,
            error: step.error,
            sentAt: step.startedAt.toISOString(),
            // A very long email is stored as a cut-off preview: its recipient and subject are not available.
            email: (step.email && typeof step.email === "object" && !Array.isArray(step.email) ? step.email : {}) as StoredEmail,
            run: { id: step.execution.id, title: step.execution.title, campaign: step.execution.source === "campaign" },
        })),
        total,
        sent,
        failed,
        sources,
        pageCount: Math.max(1, Math.ceil(total / EMAILS_PER_PAGE)),
    };
}

export type SentEmailItem = Awaited<ReturnType<typeof getSentEmails>>["items"][number];
