import "server-only";
import prisma from "@/lib/db";
import { ExecutionStatus, Prisma } from "@/lib/generated/prisma/client";

export const PAGE_SIZE = 25;

export type ExecutionFilters = {
    status?: ExecutionStatus;
    /** A workflow id, or "campaign" for job campaign emails. */
    source?: string;
    q?: string;
    emails?: boolean;
    page: number;
};

const STATUSES = Object.values(ExecutionStatus);

/** What a run row in a list shows: the run, plus each step's status for the dots. */
const LIST_SELECT = {
    id: true, title: true, source: true, status: true, triggerType: true, triggerData: true,
    error: true, emailCount: true, startedAt: true, completedAt: true, workflowId: true,
    steps: { orderBy: [{ position: "asc" }, { startedAt: "asc" }], select: { nodeId: true, label: true, nodeType: true, status: true } },
} satisfies Prisma.ExecutionSelect;

const DETAIL_INCLUDE = {
    workflow: { select: { id: true, name: true } },
    steps: { orderBy: [{ position: "asc" }, { startedAt: "asc" }] },
} satisfies Prisma.ExecutionInclude;

const countByStatus = (rows: { status: ExecutionStatus; _count: { _all: number } }[]) => {
    const counts = Object.fromEntries(STATUSES.map((status) => [status, 0])) as Record<ExecutionStatus, number>;
    for (const row of rows) counts[row.status] = row._count._all;
    return counts;
};

/** Reads the list filters from the page's URL. */
export function parseFilters(params: Record<string, string | string[] | undefined>): ExecutionFilters {
    const one = (key: string) => (Array.isArray(params[key]) ? params[key][0] : params[key])?.trim() || undefined;
    const status = one("status")?.toUpperCase();
    return {
        status: STATUSES.includes(status as ExecutionStatus) ? (status as ExecutionStatus) : undefined,
        source: one("source"),
        q: one("q")?.slice(0, 100),
        emails: one("emails") === "1",
        page: Math.max(1, Number.parseInt(one("page") ?? "1", 10) || 1),
    };
}

export async function getExecutionList(userId: string, filters: ExecutionFilters) {
    const scope: Prisma.ExecutionWhereInput = {
        userId,
        ...(filters.source === "campaign" ? { source: "campaign" } : filters.source ? { workflowId: filters.source } : {}),
        ...(filters.emails ? { emailCount: { gt: 0 } } : {}),
        ...(filters.q ? {
            OR: [
                { title: { contains: filters.q, mode: "insensitive" } },
                { error: { contains: filters.q, mode: "insensitive" } },
                // Finds runs by email recipient or subject.
                { steps: { some: { email: { path: ["to"], string_contains: filters.q } } } },
                { steps: { some: { email: { path: ["subject"], string_contains: filters.q } } } },
            ],
        } : {}),
    };
    const where = { ...scope, ...(filters.status ? { status: filters.status } : {}) };

    const [items, total, byStatus, emailTotal, workflows, runsBySource] = await Promise.all([
        prisma.execution.findMany({
            where,
            orderBy: { startedAt: "desc" },
            skip: (filters.page - 1) * PAGE_SIZE,
            take: PAGE_SIZE,
            select: LIST_SELECT,
        }),
        prisma.execution.count({ where }),
        // Tab counts follow every filter except the status tab itself.
        prisma.execution.groupBy({ by: ["status"], where: scope, _count: { _all: true } }),
        prisma.execution.aggregate({ where: { userId }, _sum: { emailCount: true } }),
        prisma.workFlow.findMany({ where: { userId }, orderBy: { updatedAt: "desc" }, select: { id: true, name: true } }),
        // Run counts for the workflow picker.
        prisma.execution.groupBy({ by: ["source", "workflowId"], where: { userId }, _count: { _all: true } }),
    ]);
    const runsFor = (id: string) => runsBySource
        .filter((row) => (id === "campaign" ? row.source === "campaign" : row.workflowId === id))
        .reduce((sum, row) => sum + row._count._all, 0);
    const campaignRuns = runsFor("campaign");

    return {
        items,
        total,
        counts: countByStatus(byStatus),
        emailTotal: emailTotal._sum.emailCount ?? 0,
        sources: [
            ...workflows.map((workflow) => ({ ...workflow, kind: "workflow" as const, runs: runsFor(workflow.id) })),
            ...(campaignRuns ? [{ id: "campaign", name: "Job campaign emails", kind: "campaign" as const, runs: campaignRuns }] : []),
        ],
        pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    };
}

export type ExecutionListItem = Awaited<ReturnType<typeof getExecutionList>>["items"][number];

export function getExecutionDetail(userId: string, id: string) {
    return prisma.execution.findFirst({
        where: { id, userId },
        include: DETAIL_INCLUDE,
    });
}

export type ExecutionDetail = NonNullable<Awaited<ReturnType<typeof getExecutionDetail>>>;

/** The latest runs of one workflow and how many ended each way, for the run history in its editor. */
export async function getWorkflowRuns(userId: string, workflowId: string, take: number) {
    const where = { userId, workflowId };
    const [items, byStatus] = await Promise.all([
        prisma.execution.findMany({ where, orderBy: { startedAt: "desc" }, take, select: LIST_SELECT }),
        prisma.execution.groupBy({ by: ["status"], where, _count: { _all: true } }),
    ]);
    const counts = countByStatus(byStatus);
    return { items, counts, total: Object.values(counts).reduce((sum, count) => sum + count, 0) };
}

/** The newest run of one workflow with all its steps, for the editor's live console. */
export function getLatestWorkflowRun(userId: string, workflowId: string) {
    return prisma.execution.findFirst({
        where: { userId, workflowId },
        orderBy: { startedAt: "desc" },
        // Read every second while a run is going. A step's input is everything earlier steps
        // produced, so it is left out: the console shows outputs, settings and errors only.
        include: { ...DETAIL_INCLUDE, steps: { ...DETAIL_INCLUDE.steps, omit: { input: true } } },
    });
}
