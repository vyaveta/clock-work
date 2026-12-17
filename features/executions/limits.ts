/**
 * Execution limits: how many workflow runs a person may start per day and per month.
 *
 * Plain numbers and functions, so the server, the admin screens and the sidebar all read a limit
 * the same way. The part that reads and writes the database is lib/execution-limits.ts.
 *
 * - Days and months are UTC, so everyone's count starts again at the same moment.
 * - -1 is saved for "no limit". A person's own limit is null when they follow the app-wide default.
 * - Admins are never limited, whatever is saved for them.
 * - Whose numbers apply, strongest first: an admin's own limit for the account, then the Pro numbers if the
 *   account is on the Pro plan (see documentation/BILLING.md), then the numbers everyone follows.
 */
import { isPro } from "@/features/billing/plan";

/** What is saved for "no limit". */
export const NO_LIMIT = -1;
/** Until an admin changes it: 10 runs a day for everyone but admins, and no monthly limit. */
export const DEFAULT_DAILY_EXECUTIONS = 10;
export const DEFAULT_MONTHLY_EXECUTIONS = NO_LIMIT;
/** Until an admin changes it: an account on the Pro plan gets 30 runs a day, and no monthly limit. */
export const DEFAULT_PRO_DAILY_EXECUTIONS = 30;
export const DEFAULT_PRO_MONTHLY_EXECUTIONS = NO_LIMIT;
/** The largest limit an admin can set; shared by the forms and the server. */
export const MAX_EXECUTION_LIMIT = 1_000_000;

export type Period = "day" | "month";
/** What one period allows: a number of runs, or null for no limit. */
export type Allowance = number | null;
export type Limits = { daily: Allowance; monthly: Allowance };
/** A limit that stops the next run: which one, how many runs it allows, and when it counts from zero again. */
export type LimitHit = { period: Period; limit: number; resetsAt: Date };

export type PeriodUsage = { used: number; limit: Allowance; resetsAt: Date };
export type PlanName = "admin" | "pro" | "free";
export type ExecutionUsage = {
    admin: boolean;
    plan: PlanName;
    daily: PeriodUsage;
    monthly: PeriodUsage;
    /** What the Pro plan would give a free account per day, when that is more than it has now; otherwise null. */
    upgrade: { daily: Allowance } | null;
};

/** Same numbers on the server and in the browser, whatever either one's language setting is. */
const COUNT = new Intl.NumberFormat("en-US");
export const formatCount = (value: number) => COUNT.format(value);

const plural = (count: number, one: string, many: string) => `${formatCount(count)} ${count === 1 ? one : many}`;

/** The number to use for a saved value: null when it means no limit. */
export const toAllowance = (saved: number): Allowance => (saved < 0 ? null : saved);

/** A person's own limit when an admin gave them one, otherwise the app-wide default. */
export const resolveAllowance = (own: number | null | undefined, fallback: number): Allowance => toAllowance(own ?? fallback);

/** The app-wide numbers, as saved. The Pro ones are optional so older callers keep working. */
export type LimitDefaults = { daily: number; monthly: number; proDaily?: number; proMonthly?: number };

/** Whichever of two saved limits lets a person run more. -1 (no limit) beats any number. */
const moreGenerous = (a: number, b: number) => (a < 0 || b < 0 ? NO_LIMIT : Math.max(a, b));

/** What the Pro plan gives, as saved. Never less than a free account gets, so paying can't make things worse. */
export const proLimits = (defaults: LimitDefaults) => ({
    daily: moreGenerous(defaults.proDaily ?? DEFAULT_PRO_DAILY_EXECUTIONS, defaults.daily),
    monthly: moreGenerous(defaults.proMonthly ?? DEFAULT_PRO_MONTHLY_EXECUTIONS, defaults.monthly),
});

/**
 * What an account may do. `defaults` are the app-wide numbers, as saved. An account on the Pro plan follows the
 * Pro numbers instead of the free ones, unless an admin gave it limits of its own: those always win, and `custom`
 * says which of the two are the account's own (so nobody is told that Pro would change a number it can't).
 */
export function limitsFor(
    user: { role: "USER" | "ADMIN"; dailyExecutionLimit: number | null; monthlyExecutionLimit: number | null; proUntil?: Date | null },
    defaults: LimitDefaults,
    now: Date = new Date(),
): Limits & { admin: boolean; plan: PlanName; custom: { daily: boolean; monthly: boolean } } {
    const custom = { daily: user.dailyExecutionLimit !== null, monthly: user.monthlyExecutionLimit !== null };
    if (user.role === "ADMIN") return { admin: true, plan: "admin", custom, daily: null, monthly: null };
    const pro = isPro({ proUntil: user.proUntil ?? null }, now);
    const numbers = pro ? proLimits(defaults) : defaults;
    return {
        admin: false,
        plan: pro ? "pro" : "free",
        custom,
        daily: resolveAllowance(user.dailyExecutionLimit, numbers.daily),
        monthly: resolveAllowance(user.monthlyExecutionLimit, numbers.monthly),
    };
}

/** True when `a` lets a person run more than `b`: no limit beats any number. */
export const allowsMore = (a: Allowance, b: Allowance) => (a === null ? b !== null : b !== null && a > b);

/** When the day or month that contains `now` began (UTC). */
export function periodStart(period: Period, now: Date) {
    return period === "day"
        ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
        : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** When the next day or month begins (UTC): the moment the count starts again from zero. */
export function periodEnd(period: Period, now: Date) {
    return period === "day"
        ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1))
        : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

/**
 * The limit that stops the next run, if there is one. When both are used up, the monthly one is
 * named: it comes back later, so waiting for tomorrow wouldn't help.
 */
export function blockingLimit(limits: Limits, used: { day: number; month: number }, now: Date): LimitHit | null {
    if (limits.monthly !== null && used.month >= limits.monthly) {
        return { period: "month", limit: limits.monthly, resetsAt: periodEnd("month", now) };
    }
    if (limits.daily !== null && used.day >= limits.daily) {
        return { period: "day", limit: limits.daily, resetsAt: periodEnd("day", now) };
    }
    return null;
}

/** "5 hours", "40 minutes", "14 days": how long until `to`, roughly. */
export function timeUntil(to: Date, now: Date) {
    const minutes = Math.max(1, Math.ceil((to.getTime() - now.getTime()) / 60_000));
    if (minutes < 60) return plural(minutes, "minute", "minutes");
    if (minutes < 48 * 60) return plural(Math.round(minutes / 60), "hour", "hours");
    return plural(Math.round(minutes / 1440), "day", "days");
}

/** "midnight UTC" for tomorrow's reset, "January 1 at midnight UTC" for a month's. */
export function describeReset(period: Period, resetsAt: Date) {
    if (period === "day") return "midnight UTC";
    return `${resetsAt.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })} at midnight UTC`;
}

/** What a person is told when a run is refused. */
export function limitMessage(hit: LimitHit, now: Date) {
    const word = hit.period === "day" ? "daily" : "monthly";
    if (hit.limit === 0) return `Running workflows is switched off for this account: its ${word} limit is 0 executions.`;
    return `The ${word} limit of ${plural(hit.limit, "execution", "executions")} has been reached. `
        + `It resets at ${describeReset(hit.period, hit.resetsAt)}, in about ${timeUntil(hit.resetsAt, now)}.`;
}

/** Seconds to wait before trying again, for a Retry-After header. */
export const retryAfterSeconds = (hit: LimitHit, now: Date) => Math.max(1, Math.ceil((hit.resetsAt.getTime() - now.getTime()) / 1000));

/** How much of a limit is used, 0 to 1; null without a limit. A limit of 0 is always full. */
export function shareUsed(usage: PeriodUsage) {
    if (usage.limit === null) return null;
    if (usage.limit === 0) return 1;
    return Math.min(1, usage.used / usage.limit);
}

/** The period closest to its limit, for the one-line meter; null when nothing is limited. */
export function tightestPeriod(usage: ExecutionUsage): { period: Period; usage: PeriodUsage } | null {
    const options = ([["day", usage.daily], ["month", usage.monthly]] as const)
        .filter(([, period]) => period.limit !== null)
        .map(([period, value]) => ({ period, usage: value, share: shareUsed(value) ?? 0 }));
    if (!options.length) return null;
    // On a tie the daily one is shown: it is the one that resets first.
    return options.reduce((best, option) => (option.share > best.share ? option : best));
}

/** What an admin sees for a limit: "10", or "No limit". */
export const limitText = (allowance: Allowance) => (allowance === null ? "No limit" : formatCount(allowance));

/** "3 of 10", or "3 · no limit". */
export const usageText = (usage: PeriodUsage) => (usage.limit === null
    ? `${formatCount(usage.used)} · no limit`
    : `${formatCount(usage.used)} of ${formatCount(usage.limit)}`);
