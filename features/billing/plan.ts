/**
 * The Pro plan: what it costs, who has it, and how money is written. Plain values and functions, so the server,
 * the billing page, the admin screens and the sidebar all read a plan the same way. What talks to Polar and to the
 * database is lib/billing.ts. See documentation/BILLING.md.
 *
 * - Polar is the payment service: people pay there, and the subscription lives there. Each account keeps a copy, so
 *   deciding what a run is allowed never waits for it.
 * - `proUntil` is the whole answer to "is this account Pro": it is Pro while that moment is still ahead. Polar moves
 *   it forward every time a renewal is paid, and it stops moving when the subscription ends.
 * - What Pro allows is in features/executions/limits.ts, and an admin can change it.
 */

/** The product in Polar that is the Pro plan, and the name the checkout button knows it by (lib/auth.ts). */
export const PRO_PRODUCT_ID = "fe20077f-b5f6-416f-a48c-e34f2c7ddaa3";
export const PRO_SLUG = "Clock-Work-Pro";
export const PRO_NAME = "Clock Work Pro";

export type Interval = "day" | "week" | "month" | "year";
/** `amount` is in the smallest unit of `currency`: paise for INR, cents for USD. */
export type Price = { amount: number; currency: string; interval: Interval | null };

/** Shown until Polar says what the plan really costs: 500 rupees a month. The real price is set in Polar. */
export const FALLBACK_PRICE: Price = { amount: 50_000, currency: "inr", interval: "month" };

const INTERVALS: readonly string[] = ["day", "week", "month", "year"];

/**
 * The price on a Polar product, so the page shows what checkout will charge. A fixed, live price: the rupee one if
 * the product has several currencies, otherwise the first. Null when there is none.
 */
export function priceFromProduct(product: unknown): Price | null {
    if (typeof product !== "object" || product === null) return null;
    const { prices, recurring_interval: interval } = product as { prices?: unknown; recurring_interval?: unknown };
    const fixed = (Array.isArray(prices) ? prices : [])
        .filter((price): price is { price_amount: number; price_currency: string } => (
            typeof price === "object" && price !== null
            && (price as { amount_type?: unknown }).amount_type === "fixed"
            && !(price as { is_archived?: unknown }).is_archived
            && Number.isFinite((price as { price_amount?: unknown }).price_amount)
            && typeof (price as { price_currency?: unknown }).price_currency === "string"
        ));
    const chosen = fixed.find((price) => price.price_currency.toLowerCase() === "inr") ?? fixed[0];
    if (!chosen) return null;
    return {
        amount: chosen.price_amount,
        currency: chosen.price_currency.toLowerCase(),
        interval: typeof interval === "string" && INTERVALS.includes(interval) ? (interval as Interval) : null,
    };
}

/* ---------- Money ---------- */

/** How many of the smallest unit make one whole: 100 for rupees and dollars, 1 for yen. */
function minorUnits(currency: string) {
    try {
        return 10 ** (new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2);
    } catch {
        return 100;
    }
}

/**
 * "₹500", "₹1,299.50", "$12". Whole amounts have no decimals. Rupees are grouped the Indian way (₹1,00,000);
 * every other currency the usual way. The same text on the server and in the browser.
 */
export function formatMoney(amount: number, currency: string) {
    const code = currency.toUpperCase();
    const units = minorUnits(code);
    const value = amount / units;
    // Whole amounts have no decimals; any other amount always shows all of them (₹1,299.50, not ₹1,299.5).
    const decimals = Number.isInteger(value) ? 0 : Math.round(Math.log10(units));
    try {
        return new Intl.NumberFormat(code === "INR" ? "en-IN" : "en-US", {
            style: "currency",
            currency: code,
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
        }).format(value);
    } catch {
        return `${value} ${code}`;
    }
}

const EVERY: Record<Interval, string> = { day: "day", week: "week", month: "month", year: "year" };

/** "₹500 / month" */
export const formatPrice = (price: Price) => `${formatMoney(price.amount, price.currency)}${price.interval ? ` / ${EVERY[price.interval]}` : ""}`;

/* ---------- Who has Pro ---------- */

/** What an account keeps about its plan. The first four come from the subscription in Polar. */
export type PlanFields = {
    proUntil: Date | null;
    proStatus: string | null;
    proRenews: boolean;
    proSubscriptionId: string | null;
};
export type PlanRecord = PlanFields & { planSyncedAt: Date | null };

export const NO_PLAN: PlanFields = { proUntil: null, proStatus: null, proRenews: false, proSubscriptionId: null };

/** Pro while the paid period is still running. A missing or unreadable date is never Pro. */
export const isPro = (plan: { proUntil: Date | null }, now: Date) => (plan.proUntil?.getTime() ?? 0) > now.getTime();

/**
 * Where an account stands:
 * free · active (renews by itself) · trialing · canceling (cancelled, Pro until the paid period ends)
 * · past_due (a renewal payment failed) · ended (had Pro, doesn't now).
 */
export type PlanState = "free" | "active" | "trialing" | "canceling" | "past_due" | "ended";

export function planState(plan: PlanRecord, now: Date): PlanState {
    if (isPro(plan, now)) {
        if (!plan.proRenews) return "canceling";
        return plan.proStatus === "trialing" ? "trialing" : "active";
    }
    if (plan.proStatus === "past_due" || plan.proStatus === "unpaid") return "past_due";
    return plan.proSubscriptionId ? "ended" : "free";
}

/** A subscription as Polar describes it: only what the plan needs. */
export type SubscriptionLike = {
    id: string;
    status: string;
    current_period_end: string;
    cancel_at_period_end: boolean;
    started_at?: string | null;
    ended_at?: string | null;
    ends_at?: string | null;
};

const time = (value: string | null | undefined) => {
    const parsed = value ? new Date(value).getTime() : Number.NaN;
    return Number.isNaN(parsed) ? null : parsed;
};

/**
 * An account's plan from its subscriptions in Polar (there should be one, but a person can end one and start
 * another). A live subscription wins, the one paid furthest ahead if there are several. Failing that, one whose
 * payment failed is remembered, so the page can say so instead of offering a second subscription. Failing that, the
 * latest one is kept as history, never as Pro.
 */
export function planFromSubscriptions(subscriptions: readonly SubscriptionLike[], now: Date): PlanFields {
    const latest = <T>(items: readonly T[], by: (item: T) => number) => items.reduce<T | null>((best, item) => (best === null || by(item) > by(best) ? item : best), null);

    const live = subscriptions.filter((subscription) => (subscription.status === "active" || subscription.status === "trialing") && time(subscription.current_period_end) !== null);
    const current = latest(live, (subscription) => time(subscription.current_period_end)!);
    if (current) {
        return { proUntil: new Date(current.current_period_end), proStatus: current.status, proRenews: !current.cancel_at_period_end, proSubscriptionId: current.id };
    }

    const owing = latest(
        subscriptions.filter((subscription) => subscription.status === "past_due" || subscription.status === "unpaid"),
        (subscription) => time(subscription.started_at) ?? 0,
    );
    if (owing) return { proUntil: null, proStatus: owing.status, proRenews: true, proSubscriptionId: owing.id };

    const last = latest(subscriptions, (subscription) => time(subscription.started_at) ?? 0);
    if (!last) return { ...NO_PLAN };
    // When it ended, if Polar says; never later than now, so a cancelled subscription can't look like Pro.
    const ended = time(last.ended_at) ?? time(last.ends_at);
    return { proUntil: ended === null ? null : new Date(Math.min(ended, now.getTime())), proStatus: last.status, proRenews: false, proSubscriptionId: last.id };
}

/** An account that just ran out of Pro may have renewed without us hearing: look again soon, then rarely. */
const RECENT_LAPSE_MS = 3 * 86_400_000;
export const RECHECK_RECENT_MS = 10 * 60_000;
export const RECHECK_OLD_MS = 6 * 3_600_000;

/**
 * Whether it is worth asking Polar about this account again. Not for an account that never subscribed, and not
 * for one that is Pro now: Polar calls the webhook when something changes. For one that has lapsed, a renewal
 * whose webhook was lost would otherwise look like the end of Pro, so it is asked about every 10 minutes during
 * the first three days, and every 6 hours after that.
 */
export function planNeedsRefresh(plan: PlanRecord, now: Date) {
    if (!plan.proSubscriptionId || isPro(plan, now)) return false;
    const lastLooked = plan.planSyncedAt?.getTime() ?? 0;
    const justLapsed = plan.proUntil !== null && now.getTime() - plan.proUntil.getTime() < RECENT_LAPSE_MS;
    return now.getTime() - lastLooked >= (justLapsed ? RECHECK_RECENT_MS : RECHECK_OLD_MS);
}

/** "Pro until June 12", in words that read the same on the server and in the browser. */
export const formatDay = (date: Date) => date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
