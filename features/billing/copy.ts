import { formatCount, type Allowance } from "@/features/executions/limits";
import { formatDay, type PlanState } from "./plan";

/**
 * The words for where an account stands, shared by the billing page, the admin screens and the upgrade dialog so
 * they always say the same thing. Plain values: safe to use anywhere.
 */

/** "30 runs a day", "1 run a month", "No limit per day". */
export function runsPer(allowance: Allowance, per: "day" | "month"): string {
    if (allowance === null) return `No limit per ${per}`;
    return `${formatCount(allowance)} ${allowance === 1 ? "run" : "runs"} a ${per}`;
}

/** What Pro gives per day, for a sentence: "30 runs a day", "unlimited runs". */
export function proDailyText(allowance: Allowance): string {
    return allowance === null ? "unlimited runs" : runsPer(allowance, "day");
}

/** What a plan is called, for a badge. */
export const PLAN_LABEL: Record<PlanState, string> = {
    free: "Free",
    active: "Pro",
    trialing: "Pro trial",
    canceling: "Pro, ending",
    past_due: "Payment failed",
    ended: "Free",
};

/** A short tag for a list of accounts: nothing for a free account that never paid. */
export const PLAN_TAG: Record<PlanState, string | null> = {
    free: null,
    active: "Pro",
    trialing: "Pro trial",
    canceling: "Pro, ending",
    past_due: "Payment failed",
    ended: "Was Pro",
};

/** One sentence on where an account stands. */
export function planDetail(state: PlanState, until: Date | null): string {
    switch (state) {
        case "active": return until ? `Renews on ${formatDay(until)}.` : "Renews by itself.";
        case "trialing": return until ? `Your trial ends on ${formatDay(until)}, then it renews.` : "You are on a trial.";
        case "canceling": return until ? `Pro until ${formatDay(until)}. It won't renew.` : "It won't renew.";
        case "past_due": return "The last renewal payment didn't go through. Update your payment method to get Pro back.";
        case "ended": return until ? `Pro ended on ${formatDay(until)}.` : "Your Pro subscription has ended.";
        default: return "You are on the free plan.";
    }
}
