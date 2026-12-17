import "server-only";
import prisma from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import {
    DEFAULT_DAILY_EXECUTIONS,
    DEFAULT_MONTHLY_EXECUTIONS,
    DEFAULT_PRO_DAILY_EXECUTIONS,
    DEFAULT_PRO_MONTHLY_EXECUTIONS,
    allowsMore,
    blockingLimit,
    limitMessage,
    limitsFor,
    periodEnd,
    periodStart,
    proLimits,
    toAllowance,
    type ExecutionUsage,
    type LimitDefaults,
    type LimitHit,
    type Limits,
} from "@/features/executions/limits";

/**
 * Execution limits, on the server: what each account may start per day and month, how much of it is
 * used, and the check that lets a run in. The numbers and wording are in features/executions/limits.ts.
 * See documentation/EXECUTION_LIMITS.md.
 *
 * What counts: a run of a workflow, counted from the history. A run is one "workflow" row in the
 * execution table, made when the run starts, so a retried step or a replay never counts twice, and
 * a For each loop or an approval wait is still one run. Job campaign emails aren't workflow runs,
 * and neither are runs that were skipped because of a limit (source "limit").
 */

/** The one row of app-wide settings (the same row lib/account-policy.ts reads). */
const SETTINGS_ID = 1;

/** A run was refused because its owner reached a limit. */
export class ExecutionLimitError extends Error {
    constructor(readonly hit: LimitHit, now: Date = new Date()) {
        super(limitMessage(hit, now));
        this.name = "ExecutionLimitError";
    }
}

/** The app-wide numbers, as saved: -1 is "no limit". `pro…` are what an account on the Pro plan follows. */
export async function getExecutionDefaults(): Promise<Required<LimitDefaults>> {
    const settings = await prisma.appSettings.findUnique({
        where: { id: SETTINGS_ID },
        select: { defaultDailyExecutions: true, defaultMonthlyExecutions: true, proDailyExecutions: true, proMonthlyExecutions: true },
    });
    return {
        daily: settings?.defaultDailyExecutions ?? DEFAULT_DAILY_EXECUTIONS,
        monthly: settings?.defaultMonthlyExecutions ?? DEFAULT_MONTHLY_EXECUTIONS,
        proDaily: settings?.proDailyExecutions ?? DEFAULT_PRO_DAILY_EXECUTIONS,
        proMonthly: settings?.proMonthlyExecutions ?? DEFAULT_PRO_MONTHLY_EXECUTIONS,
    };
}

/** Saves the numbers. The Pro ones are left as they are when not given. */
export const setExecutionDefaults = (defaults: { daily: number; monthly: number; proDaily?: number; proMonthly?: number }) => {
    const pro = {
        ...(defaults.proDaily === undefined ? {} : { proDailyExecutions: defaults.proDaily }),
        ...(defaults.proMonthly === undefined ? {} : { proMonthlyExecutions: defaults.proMonthly }),
    };
    return prisma.appSettings.upsert({
        where: { id: SETTINGS_ID },
        create: { id: SETTINGS_ID, defaultDailyExecutions: defaults.daily, defaultMonthlyExecutions: defaults.monthly, ...pro },
        update: { defaultDailyExecutions: defaults.daily, defaultMonthlyExecutions: defaults.monthly, ...pro },
    });
};

/**
 * What this account may do right now: its own limits if an admin gave it some, otherwise the Pro numbers while it is
 * on the Pro plan, otherwise the defaults; admins have none. It only reads the copy of the plan kept in the database:
 * a run never waits for the payment service.
 */
export async function getLimits(userId: string, now: Date = new Date()) {
    const [user, defaults] = await Promise.all([
        prisma.user.findUnique({ where: { id: userId }, select: { role: true, dailyExecutionLimit: true, monthlyExecutionLimit: true, proUntil: true } }),
        getExecutionDefaults(),
    ]);
    // An account that no longer exists can't start anything; the defaults are the safe answer.
    return limitsFor(user ?? { role: "USER", dailyExecutionLimit: null, monthlyExecutionLimit: null, proUntil: null }, defaults, now);
}

type Db = Pick<Prisma.TransactionClient, "execution">;

/** Workflow runs started since the day and month began; a period is only counted when `need` says so. */
async function countUsed(db: Db, userId: string, now: Date, need: { day: boolean; month: boolean }) {
    const count = (since: Date) => db.execution.count({ where: { userId, source: "workflow", startedAt: { gte: since } } });
    // One after the other: inside a transaction there is a single connection.
    const day = need.day ? await count(periodStart("day", now)) : 0;
    const month = need.month ? await count(periodStart("month", now)) : 0;
    return { day, month };
}

const needed = (limits: Limits) => ({ day: limits.daily !== null, month: limits.monthly !== null });

/**
 * Whether this account could start a run now: null, or the limit that stops it. Only a quick look,
 * for answering a person straight away (the Execute button, a webhook call). The run itself is
 * let in, or refused, by claimExecution, which is the one that can't be raced.
 */
export async function checkExecutionAllowed(userId: string, now: Date = new Date()): Promise<LimitHit | null> {
    const limits = await getLimits(userId);
    if (limits.daily === null && limits.monthly === null) return null;
    return blockingLimit(limits, await countUsed(prisma, userId, now, needed(limits)), now);
}

type ClaimData = Omit<Prisma.ExecutionUncheckedCreateInput, "inngestRunId" | "startedAt">;

/**
 * Lets a workflow run in, and records it: makes its row in the history, unless its owner has used
 * up a limit, in which case nothing is made and an ExecutionLimitError says which limit.
 *
 * Counting and recording happen in one transaction, one owner at a time (a lock on their id), so
 * ten calls at once can't all see room for one more. Asked again for a run it already let in, it
 * answers with that run's row and doesn't count it a second time: Inngest repeats a step whose
 * result it didn't receive.
 *
 * Unlike the other history writes, a database error is not swallowed: a run that can't be counted
 * must not slip through, and Inngest tries the step again.
 */
export async function claimExecution(runId: string, data: ClaimData): Promise<string> {
    const limits = await getLimits(data.userId);

    // Nothing to count for admins, or when both limits are off.
    if (limits.daily === null && limits.monthly === null) {
        const row = await prisma.execution.upsert({
            where: { inngestRunId: runId },
            create: { inngestRunId: runId, ...data },
            update: {},
            select: { id: true },
        });
        return row.id;
    }

    return prisma.$transaction(async (tx) => {
        // Held until the transaction ends. Different people never wait for each other.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${data.userId}))`;

        const existing = await tx.execution.findUnique({ where: { inngestRunId: runId }, select: { id: true } });
        if (existing) return existing.id;

        const now = new Date();
        const hit = blockingLimit(limits, await countUsed(tx, data.userId, now, needed(limits)), now);
        if (hit) throw new ExecutionLimitError(hit, now);

        const row = await tx.execution.create({ data: { inngestRunId: runId, ...data, startedAt: now }, select: { id: true } });
        return row.id;
    }, { maxWait: 10_000, timeout: 20_000 });
}

/** How much of each limit one account has used, for the sidebar and the settings. */
export async function getExecutionUsage(userId: string, now: Date = new Date()): Promise<ExecutionUsage> {
    const [limits, used, defaults] = await Promise.all([
        getLimits(userId, now),
        countUsed(prisma, userId, now, { day: true, month: true }),
        getExecutionDefaults(),
    ]);
    // A free account is told what Pro would give it, but only when that really is more than it has, and only when its
    // daily number is the one everyone follows: a number an admin set for the account is not changed by paying.
    const proDaily = toAllowance(proLimits(defaults).daily);
    return {
        admin: limits.admin,
        plan: limits.plan,
        daily: { used: used.day, limit: limits.daily, resetsAt: periodEnd("day", now) },
        monthly: { used: used.month, limit: limits.monthly, resetsAt: periodEnd("month", now) },
        upgrade: limits.plan === "free" && !limits.custom.daily && allowsMore(proDaily, limits.daily) ? { daily: proDaily } : null,
    };
}

/** Runs started today and this month by each of these accounts, for the admin panel. */
export async function countUsageByUser(userIds: string[], now: Date = new Date()) {
    const usage = new Map<string, { day: number; month: number }>(userIds.map((id) => [id, { day: 0, month: 0 }]));
    if (!userIds.length) return usage;
    const since = (period: "day" | "month") => prisma.execution.groupBy({
        by: ["userId"],
        where: { userId: { in: userIds }, source: "workflow", startedAt: { gte: periodStart(period, now) } },
        _count: { _all: true },
    });
    const [days, months] = await Promise.all([since("day"), since("month")]);
    for (const row of days) {
        const entry = usage.get(row.userId);
        if (entry) entry.day = row._count._all;
    }
    for (const row of months) {
        const entry = usage.get(row.userId);
        if (entry) entry.month = row._count._all;
    }
    return usage;
}

/** Gives one account its own limits. A value is a number (-1: no limit) or null to follow the default. */
export const setUserExecutionLimits = (userId: string, limits: { daily: number | null; monthly: number | null }) => prisma.user.update({
    where: { id: userId },
    data: { dailyExecutionLimit: limits.daily, monthlyExecutionLimit: limits.monthly },
    select: { id: true },
});

/** Takes every account's own limits away, so everyone follows the defaults. Returns how many accounts had any. */
export async function clearExecutionOverrides() {
    const { count } = await prisma.user.updateMany({
        where: { OR: [{ dailyExecutionLimit: { not: null } }, { monthlyExecutionLimit: { not: null } }] },
        data: { dailyExecutionLimit: null, monthlyExecutionLimit: null },
    });
    return count;
}

/** How many accounts have limits of their own, for the "reset everyone" button. */
export const countExecutionOverrides = () => prisma.user.count({
    where: { OR: [{ dailyExecutionLimit: { not: null } }, { monthlyExecutionLimit: { not: null } }] },
});
