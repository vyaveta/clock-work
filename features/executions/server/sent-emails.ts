import "server-only";
import prisma from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import type { StoredEmail } from "@/features/executions/components/history/email-card";
import type { RunSource } from "@/features/executions/components/history/source-picker";
import { dayRange, type EmailSort, type SentEmailFilters } from "@/features/executions/lib/email-filters";

export const EMAILS_PER_PAGE = 20;

/** How the list is ordered. Only these fixed pieces of SQL are ever used: the URL picks one, it never writes any. */
const ORDER: Record<EmailSort, Prisma.Sql> = {
    newest: Prisma.sql`"startedAt" DESC, "id" DESC`,
    oldest: Prisma.sql`"startedAt" ASC, "id" ASC`,
    // The same address stays together, the address with the most emails first.
    most: Prisma.sql`"times" DESC, "address" ASC, "startedAt" DESC, "id" DESC`,
};

/**
 * The emails a user's steps recorded that the filters keep, as a `filtered` table to select from.
 *
 * `times` is how many emails were sent to the same address, all time and whatever the other filters say: it is
 * a fact about the address. An address is its recipient without spaces or capitals (the Gmail node takes a single
 * address), and only emails that were really sent count, not the ones that failed.
 */
function matchingEmails(userId: string, filters: SentEmailFilters) {
    const range = dayRange(filters);
    const conditions: Prisma.Sql[] = [];
    if (filters.source === "campaign") conditions.push(Prisma.sql`"runSource" = 'campaign'`);
    else if (filters.source) conditions.push(Prisma.sql`"workflowId" = ${filters.source}`);
    if (filters.q) {
        // A plain search for the words, not a pattern: "%" and "_" mean themselves.
        conditions.push(Prisma.sql`(position(lower(${filters.q}) in "address") > 0 OR position(lower(${filters.q}) in lower(coalesce("email"->>'subject', ''))) > 0)`);
    }
    // Step times are stored as UTC clock readings without a zone, so the moments are turned into the same.
    if (range.from) conditions.push(Prisma.sql`"startedAt" >= (${range.from.toISOString()}::timestamptz AT TIME ZONE 'UTC')`);
    if (range.to) conditions.push(Prisma.sql`"startedAt" < (${range.to.toISOString()}::timestamptz AT TIME ZONE 'UTC')`);
    if (filters.files) conditions.push(filters.files === "with" ? Prisma.sql`"hasFiles"` : Prisma.sql`NOT "hasFiles"`);
    if (filters.timesMin) conditions.push(Prisma.sql`"times" >= ${filters.timesMin}`);
    if (filters.timesMax) conditions.push(Prisma.sql`"times" <= ${filters.timesMax}`);

    return Prisma.sql`
        WITH mine AS (
            SELECT
                s."id", s."nodeId", s."scope", s."label", s."error", s."startedAt", s."email",
                e."id" AS "runId", e."title" AS "runTitle", e."source" AS "runSource", e."workflowId" AS "workflowId",
                lower(btrim(coalesce(s."email"->>'to', ''))) AS "address",
                coalesce(s."email"->'sent' = 'true'::jsonb, false) AS "isSent",
                coalesce(s."email"->'sent' = 'false'::jsonb, false) AS "isFailed",
                CASE WHEN jsonb_typeof(s."email"->'attachments') = 'array' THEN jsonb_array_length(s."email"->'attachments') > 0 ELSE false END AS "hasFiles"
            FROM "execution_step" s
            JOIN "execution" e ON e."id" = s."executionId"
            WHERE e."userId" = ${userId} AND s."email" IS NOT NULL
        ),
        counts AS (
            SELECT "address", count(*)::int AS "times" FROM mine WHERE "isSent" AND "address" <> '' GROUP BY "address"
        ),
        with_times AS (
            SELECT mine.*, coalesce(counts."times", 0) AS "times"
            FROM mine LEFT JOIN counts ON counts."address" = mine."address"
        ),
        filtered AS (
            SELECT * FROM with_times ${conditions.length ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}` : Prisma.empty}
        )`;
}

type PageRow = {
    id: string;
    nodeId: string;
    scope: string;
    label: string;
    error: string | null;
    startedAt: Date | string;
    email: unknown;
    runId: string;
    runTitle: string;
    runSource: string;
    times: number;
};

/** An email as saved: an object, never an array or a bare value. */
function readEmail(value: unknown): StoredEmail {
    let email = value;
    if (typeof email === "string") {
        try { email = JSON.parse(email); } catch { email = undefined; }
    }
    // A very long email is stored as a cut-off preview: its recipient and subject are not available.
    return (email && typeof email === "object" && !Array.isArray(email) ? email : {}) as StoredEmail;
}

/**
 * The emails a user's workflows (and campaigns) sent, newest first unless another order is asked for. Nothing is
 * stored for this page: a run's history already keeps every email a step sent or tried to send, with its recipient,
 * text, files and Gmail ids.
 */
export async function getSentEmails(userId: string, filters: SentEmailFilters) {
    const matching = matchingEmails(userId, filters);
    const outcome = filters.status === "sent" ? Prisma.sql`WHERE "isSent"` : filters.status === "failed" ? Prisma.sql`WHERE "isFailed"` : Prisma.empty;

    const [rows, [counts], perWorkflow, workflows] = await Promise.all([
        prisma.$queryRaw<PageRow[]>(Prisma.sql`
            ${matching}
            SELECT "id", "nodeId", "scope", "label", "error", "startedAt", "email", "runId", "runTitle", "runSource", "times"
            FROM filtered ${outcome}
            ORDER BY ${ORDER[filters.sort]}
            LIMIT ${EMAILS_PER_PAGE} OFFSET ${(filters.page - 1) * EMAILS_PER_PAGE}`),
        // Tab counts follow every filter except the tab itself.
        prisma.$queryRaw<{ all: number; sent: number; failed: number }[]>(Prisma.sql`
            ${matching}
            SELECT count(*)::int AS "all", (count(*) FILTER (WHERE "isSent"))::int AS "sent", (count(*) FILTER (WHERE "isFailed"))::int AS "failed"
            FROM filtered`),
        prisma.execution.groupBy({ by: ["source", "workflowId"], where: { userId, emailCount: { gt: 0 } }, _sum: { emailCount: true } }),
        prisma.workFlow.findMany({ where: { userId }, select: { id: true, name: true } }),
    ]);
    const { all, sent, failed } = counts ?? { all: 0, sent: 0, failed: 0 };
    const total = filters.status === "sent" ? sent : filters.status === "failed" ? failed : all;

    const names = new Map(workflows.map((workflow) => [workflow.id, workflow.name]));
    const campaignEmails = perWorkflow.filter((row) => row.source === "campaign").reduce((sum, row) => sum + (row._sum.emailCount ?? 0), 0);
    const sources: RunSource[] = [
        ...perWorkflow.flatMap((row) => row.source !== "campaign" && row.workflowId && names.has(row.workflowId)
            ? [{ id: row.workflowId, name: names.get(row.workflowId)!, kind: "workflow" as const, runs: row._sum.emailCount ?? 0 }]
            : []),
        ...(campaignEmails ? [{ id: "campaign", name: "Job campaign emails", kind: "campaign" as const, runs: campaignEmails }] : []),
    ].sort((a, b) => b.runs - a.runs);

    return {
        items: rows.map((row) => ({
            id: row.id,
            nodeId: row.nodeId,
            scope: row.scope,
            label: row.label,
            error: row.error,
            sentAt: new Date(row.startedAt).toISOString(),
            email: readEmail(row.email),
            run: { id: row.runId, title: row.runTitle, campaign: row.runSource === "campaign" },
            /** Emails sent to this address, all time (0 when it was never sent one, or its recipient is unknown). */
            times: row.times,
        })),
        total,
        /** Every email the filters keep, whatever its outcome (a cut-off email says neither sent nor failed). */
        all,
        sent,
        failed,
        sources,
        pageCount: Math.max(1, Math.ceil(total / EMAILS_PER_PAGE)),
    };
}

export type SentEmailItem = Awaited<ReturnType<typeof getSentEmails>>["items"][number];
