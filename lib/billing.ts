import "server-only";
import prisma from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { polarClient } from "@/lib/polar";
import {
    FALLBACK_PRICE,
    PRO_PRODUCT_ID,
    isPro,
    planFromSubscriptions,
    planNeedsRefresh,
    planState,
    priceFromProduct,
    type PlanRecord,
    type Price,
    type SubscriptionLike,
} from "@/features/billing/plan";
import { paymentFromOrder, totalsByCurrency, type PaymentGroup } from "@/features/billing/payments";
import { getExecutionDefaults } from "@/lib/execution-limits";
import { allowsMore, limitsFor, periodStart, proLimits, toAllowance } from "@/features/executions/limits";

/**
 * The Pro plan, on the server: what Polar says about an account and what it was paid, kept as a copy in our
 * database. Polar is the payment service: people pay there, and the subscription lives there. This file never takes
 * a payment and never changes what a person owes.
 *
 * Polar is asked about an account when it calls the webhook (app/api/webhooks/polar/route.ts), when someone opens
 * their billing page, when an admin presses Refresh, and, rarely, when an account has just run out of Pro and a
 * renewal may have gone unnoticed. Everything else reads the copy. See documentation/BILLING.md.
 */

/* ---------- Telling Polar's errors apart ---------- */

const named = (error: unknown) => (error instanceof Error ? `${error.name} ${error.constructor.name} ${error.message}` : String(error));

/** Polar has no such customer or order: for an account that never reached Polar, that is an answer, not a failure. */
export const isMissing = (error: unknown) => /ResourceNotFound|\b404\b|not found/i.test(named(error));
/** The access token may not do this: it was made without a permission (scope) the call needs. */
export const isPermission = (error: unknown) => /NotPermitted|Unauthorized|Forbidden|insufficient|scope|\b40[13]\b/i.test(named(error));

/** What an admin should be told when Polar did not answer. */
export function describePolarError(error: unknown) {
    return isPermission(error)
        ? "Polar did not accept Clock Work's access token for this. Make the token again with the permissions customers:read, subscriptions:read, orders:read and products:read."
        : "Clock Work could not get an answer from Polar. Try again in a minute.";
}

/* ---------- An account's plan ---------- */

const PLAN_SELECT = { proUntil: true, proStatus: true, proRenews: true, proSubscriptionId: true, planSyncedAt: true } as const;

export const readPlan = (userId: string): Promise<PlanRecord | null> => prisma.user.findUnique({ where: { id: userId }, select: PLAN_SELECT });

/** The account's subscriptions to Pro, newest first. */
async function fetchSubscriptions(userId: string): Promise<SubscriptionLike[]> {
    try {
        const page = await polarClient.subscriptions.list({ external_customer_id: userId, product_id: PRO_PRODUCT_ID, limit: 50, sorting: ["-started_at"] });
        return page.items;
    } catch (error) {
        if (isMissing(error)) return [];
        if (!isPermission(error)) throw error;
        // The token may not list subscriptions, but the customer's state still names the live ones.
        const state = await polarClient.customers.getStateExternal(userId).catch((problem: unknown) => {
            if (isMissing(problem)) return null;
            throw problem;
        });
        return state?.active_subscriptions ?? [];
    }
}

/**
 * Asks Polar about one account and keeps the answer. The truth comes from Polar every time, whatever a
 * webhook said: messages can arrive late or twice, and this settles them.
 */
export async function syncUserPlan(userId: string, now: Date = new Date()): Promise<PlanRecord> {
    const fields = planFromSubscriptions(await fetchSubscriptions(userId), now);
    await prisma.user.update({ where: { id: userId }, data: { ...fields, planSyncedAt: now }, select: { id: true } });
    return { ...fields, planSyncedAt: now };
}

const lastTried = new Map<string, number>();

/**
 * The account's plan, asked about again when it is worth it (see planNeedsRefresh): an account that just ran
 * out of Pro may have renewed without a webhook reaching us. Never fails and never waits long: when Polar
 * can't be reached, the copy is what is returned, and nobody is asked more than once a minute.
 */
export async function healPlan(userId: string, now: Date = new Date()): Promise<PlanRecord | null> {
    const plan = await readPlan(userId);
    if (!plan || !planNeedsRefresh(plan, now)) return plan;
    if (now.getTime() - (lastTried.get(userId) ?? 0) < 60_000) return plan;
    lastTried.set(userId, now.getTime());
    try {
        return await syncUserPlan(userId, now);
    } catch (error) {
        console.error("Could not ask Polar about an account's plan:", describePolarError(error));
        return plan;
    }
}

/**
 * Whether the account is on the Pro plan right now, for a gate that must answer yes or no. The copy decides when it
 * says yes. When it says no, Polar is asked (unless it was asked within the last minute), because an account that has
 * just paid may not have been heard from yet. If Polar can't be reached the answer is no.
 */
export async function ensurePro(userId: string, now: Date = new Date()): Promise<boolean> {
    const plan = await readPlan(userId);
    if (plan && isPro(plan, now)) return true;
    if (plan?.planSyncedAt && now.getTime() - plan.planSyncedAt.getTime() < 60_000) return false;
    try {
        return isPro(await syncUserPlan(userId, now), now);
    } catch {
        return false;
    }
}

/* ---------- Matching Polar's customers to accounts ---------- */

/**
 * The account a Polar customer belongs to: the customer's external ID is the account's ID (checkout sets it),
 * and a customer made some other way is found by email. Null when no account matches.
 */
export async function matchAccount(customer: { external_id?: string | null; email?: string | null } | null | undefined): Promise<string | null> {
    const externalId = customer?.external_id?.trim();
    if (externalId) {
        const user = await prisma.user.findUnique({ where: { id: externalId }, select: { id: true } });
        if (user) return user.id;
    }
    const email = customer?.email?.trim();
    if (email) {
        const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
        if (user) return user.id;
    }
    return null;
}

/* ---------- Payments ---------- */

/**
 * Keeps an order. Safe to repeat, and safe to receive out of order: a message older than what is already kept
 * changes nothing. Returns the account it belongs to, or null if none matches; undefined if it was not an order.
 */
export async function recordOrder(order: unknown): Promise<{ userId: string | null } | undefined> {
    const fields = paymentFromOrder(order);
    if (!fields) return undefined;
    const customer = (order as { customer?: { external_id?: string | null; email?: string | null } }).customer;
    const userId = await matchAccount(customer);

    for (let attempt = 0; ; attempt++) {
        const existing = await prisma.payment.findUnique({ where: { polarOrderId: fields.polarOrderId }, select: { userId: true, polarModifiedAt: true } });
        if (existing?.polarModifiedAt && fields.polarModifiedAt && fields.polarModifiedAt.getTime() < existing.polarModifiedAt.getTime()) {
            return { userId: existing.userId };
        }
        try {
            await prisma.payment.upsert({
                where: { polarOrderId: fields.polarOrderId },
                create: { ...fields, userId },
                update: { ...fields, userId: userId ?? existing?.userId ?? null },
                select: { id: true },
            });
            return { userId: userId ?? existing?.userId ?? null };
        } catch (error) {
            // Two messages about the same new order at once: the second one finds it there and updates it.
            if (attempt === 0 && (error as { code?: string }).code === "P2002") continue;
            throw error;
        }
    }
}

/** Reads orders from Polar and keeps each one: all of them, or one account's. */
export async function syncOrders(scope: { userId?: string } = {}, maxPages = 100) {
    let recorded = 0;
    const accounts = new Set<string>();
    for (let page = 1; page <= maxPages; page++) {
        const result = await polarClient.orders.list({
            ...(scope.userId ? { external_customer_id: scope.userId } : {}),
            page,
            limit: 100,
            sorting: ["-created_at"],
        }).catch((error: unknown) => {
            if (scope.userId && isMissing(error)) return null;
            throw error;
        });
        if (!result) break;
        for (const order of result.items) {
            const done = await recordOrder(order);
            if (!done) continue;
            recorded++;
            if (done.userId) accounts.add(done.userId);
        }
        if (page >= result.pagination.max_page) break;
    }
    return { recorded, accounts };
}

/**
 * After checkout, or to settle doubt: one account's plan and orders, asked from Polar now. The plan is what matters:
 * a token that may not read orders still gets the plan right, and the list of payments shows what is already kept.
 */
export async function syncAccount(userId: string, now: Date = new Date()) {
    const plan = await syncUserPlan(userId, now);
    await syncOrders({ userId }, 5).catch((error: unknown) => console.error("Could not read an account's orders from Polar:", describePolarError(error)));
    return plan;
}

/**
 * Everything, for an admin: every order Polar has, and the plan of every account that has a subscription to Pro.
 * It reads, and keeps what it read; nothing is changed in Polar.
 */
export async function syncEverything(now: Date = new Date()) {
    const { recorded } = await syncOrders({}, 100);

    const byAccount = new Map<string, SubscriptionLike[]>();
    for (let page = 1; page <= 100; page++) {
        const result = await polarClient.subscriptions.list({ product_id: PRO_PRODUCT_ID, page, limit: 100 });
        for (const subscription of result.items) {
            const userId = await matchAccount(subscription.customer);
            if (userId) byAccount.set(userId, [...(byAccount.get(userId) ?? []), subscription]);
        }
        if (page >= result.pagination.max_page) break;
    }
    for (const [userId, subscriptions] of byAccount) {
        await prisma.user.update({ where: { id: userId }, data: { ...planFromSubscriptions(subscriptions, now), planSyncedAt: now }, select: { id: true } });
    }
    return { orders: recorded, accounts: byAccount.size };
}

/* ---------- What Polar tells us ---------- */

/**
 * One message from Polar's webhook (already checked for its signature by the route). An order is kept; for an order,
 * a subscription or a refund, Polar is then asked what the account's plan is, so a message that arrived late or twice
 * can't leave it wrong. Other kinds (customers, products, benefits) are not needed. Throws when Polar or the database
 * fails, so the route answers with an error and Polar sends the message again.
 */
export async function handlePolarEvent(event: { type: string; data: unknown }, now: Date = new Date()): Promise<{ account: string | null; kept: boolean }> {
    const [kind] = event.type.split(".");
    const data = (typeof event.data === "object" && event.data !== null ? event.data : {}) as Record<string, unknown>;

    if (kind === "order") {
        const done = await recordOrder(data);
        if (done?.userId) await syncUserPlan(done.userId, now);
        return { account: done?.userId ?? null, kept: Boolean(done) };
    }

    if (kind === "refund") {
        // A refund only names its order; the order has the new totals.
        const orderId = typeof data.order_id === "string" ? data.order_id : null;
        const done = orderId ? await recordOrder(await polarClient.orders.get(orderId)) : undefined;
        if (done?.userId) await syncUserPlan(done.userId, now);
        return { account: done?.userId ?? null, kept: Boolean(done) };
    }

    if (kind === "subscription") {
        const userId = await matchAccount(data.customer as { external_id?: string | null; email?: string | null } | undefined);
        if (userId) await syncUserPlan(userId, now);
        return { account: userId, kept: false };
    }

    return { account: null, kept: false };
}

/* ---------- The price ---------- */

let cachedPrice: { at: number; price: Price } | null = null;
const PRICE_TTL_MS = 10 * 60_000;

/** What Pro costs, as Polar has it, remembered for ten minutes. Until Polar answers, the fallback. */
export async function getPrice(now: number = Date.now()): Promise<Price> {
    if (cachedPrice && now - cachedPrice.at < PRICE_TTL_MS) return cachedPrice.price;
    try {
        const price = priceFromProduct(await polarClient.products.get(PRO_PRODUCT_ID)) ?? FALLBACK_PRICE;
        cachedPrice = { at: now, price };
        return price;
    } catch {
        // Try again in a minute, and show the fallback meanwhile.
        cachedPrice = { at: now - PRICE_TTL_MS + 60_000, price: cachedPrice?.price ?? FALLBACK_PRICE };
        return cachedPrice.price;
    }
}

/** For tests: forget the remembered price. */
export const forgetPrice = () => { cachedPrice = null; lastTried.clear(); };

/* ---------- What a person sees ---------- */

/** The numbers each plan gives, for the billing page. `null` is no limit. */
export async function planLimits() {
    const defaults = await getExecutionDefaults();
    const pro = proLimits(defaults);
    return {
        free: { daily: toAllowance(defaults.daily), monthly: toAllowance(defaults.monthly) },
        pro: { daily: toAllowance(pro.daily), monthly: toAllowance(pro.monthly) },
        defaults,
    };
}

/** The signed-in person's billing page: their plan, the price, what each plan allows, and what they have paid. */
export async function getBillingStatus(userId: string, now: Date = new Date()) {
    await healPlan(userId, now);
    const [user, price, limits, payments] = await Promise.all([
        prisma.user.findUnique({
            where: { id: userId },
            select: { role: true, dailyExecutionLimit: true, monthlyExecutionLimit: true, ...PLAN_SELECT },
        }),
        getPrice(now.getTime()),
        planLimits(),
        prisma.payment.findMany({
            where: { userId },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 24,
            select: { id: true, createdAt: true, status: true, billingReason: true, productName: true, totalAmount: true, refundedAmount: true, currency: true, invoiceNumber: true },
        }),
    ]);
    if (!user) return null;
    const yours = limitsFor(user, limits.defaults, now);
    const state = planState(user, now);
    return {
        admin: user.role === "ADMIN",
        plan: {
            state,
            pro: yours.plan === "pro",
            until: user.proUntil,
            renews: user.proRenews,
            /** An account that stopped paying has a subscription in Polar to fix, not a new one to start. */
            hasSubscription: user.proSubscriptionId !== null,
        },
        price,
        limits: {
            free: limits.free,
            pro: limits.pro,
            yours: { daily: yours.daily, monthly: yours.monthly },
            /** An admin gave this account limits of its own: they decide, whatever the plan says. */
            custom: user.dailyExecutionLimit !== null || user.monthlyExecutionLimit !== null,
            /** Pro would give more per day than this account has now. */
            proHelps: allowsMore(limits.pro.daily, yours.daily),
        },
        payments,
    };
}

/* ---------- The admin's view ---------- */

export type PaymentFilter = "all" | "paid" | "refunded" | "other";
const SETTLED = ["paid", "refunded", "partially_refunded"];

const filterWhere = (filter: PaymentFilter): Prisma.PaymentWhereInput => {
    switch (filter) {
        case "paid": return { status: "paid" };
        case "refunded": return { status: { in: ["refunded", "partially_refunded"] } };
        case "other": return { status: { notIn: SETTLED } };
        default: return {};
    }
};

/** Payments matching a filter and a search: names, emails, invoice numbers and Polar's IDs. */
export function paymentWhere(filter: PaymentFilter, query: string): Prisma.PaymentWhereInput {
    const search = query.trim().slice(0, 100);
    const matching: Prisma.PaymentWhereInput[] = search
        ? [{
            OR: [
                { customerEmail: { contains: search, mode: "insensitive" } },
                { customerName: { contains: search, mode: "insensitive" } },
                { invoiceNumber: { contains: search, mode: "insensitive" } },
                { productName: { contains: search, mode: "insensitive" } },
                { polarOrderId: { contains: search } },
                { polarSubscriptionId: { contains: search } },
                { polarCustomerId: { contains: search } },
                { user: { is: { OR: [{ name: { contains: search, mode: "insensitive" } }, { email: { contains: search, mode: "insensitive" } }] } } },
            ],
        }]
        : [];
    return { AND: [filterWhere(filter), ...matching] };
}

export const PAYMENTS_PER_PAGE = 25;

export async function listPayments({ filter, query, page }: { filter: PaymentFilter; query: string; page: number }) {
    const where = paymentWhere(filter, query);
    const [total, items] = await Promise.all([
        prisma.payment.count({ where }),
        prisma.payment.findMany({
            where,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            skip: (page - 1) * PAYMENTS_PER_PAGE,
            take: PAYMENTS_PER_PAGE,
            include: { user: { select: { id: true, name: true, email: true, image: true } } },
        }),
    ]);
    return { items, total, pageCount: Math.max(1, Math.ceil(total / PAYMENTS_PER_PAGE)) };
}

/** How many payments each filter would show, for the filter buttons. */
export async function countPayments() {
    const groups = await prisma.payment.groupBy({ by: ["status"], _count: { _all: true } });
    let all = 0, paid = 0, refunded = 0;
    for (const group of groups) {
        all += group._count._all;
        if (group.status === "paid") paid += group._count._all;
        if (group.status === "refunded" || group.status === "partially_refunded") refunded += group._count._all;
    }
    return { all, paid, refunded, other: all - paid - refunded };
}

const groupsOf = (rows: { currency: string; status: string; _count: { _all: number }; _sum: { totalAmount: number | null; refundedAmount: number | null } }[]): PaymentGroup[] => rows.map((row) => ({
    currency: row.currency,
    status: row.status,
    orders: row._count._all,
    total: row._sum.totalAmount ?? 0,
    refunded: row._sum.refundedAmount ?? 0,
}));

/** What the admin sees at the top: money collected, accounts on Pro, and anyone whose payment failed. */
export async function paymentTotals(now: Date = new Date()) {
    const sums = { _count: { _all: true }, _sum: { totalAmount: true, refundedAmount: true } } as const;
    const [all, month, proAccounts, canceling, pastDue, newest] = await Promise.all([
        prisma.payment.groupBy({ by: ["currency", "status"], ...sums }),
        prisma.payment.groupBy({ by: ["currency", "status"], where: { createdAt: { gte: periodStart("month", now) } }, ...sums }),
        prisma.user.count({ where: { proUntil: { gt: now } } }),
        prisma.user.count({ where: { proUntil: { gt: now }, proRenews: false } }),
        prisma.user.count({ where: { proStatus: { in: ["past_due", "unpaid"] }, OR: [{ proUntil: null }, { proUntil: { lte: now } }] } }),
        prisma.payment.aggregate({ _max: { syncedAt: true } }),
    ]);
    return {
        currencies: totalsByCurrency(groupsOf(all), groupsOf(month)),
        proAccounts,
        canceling,
        pastDue,
        lastSynced: newest._max.syncedAt,
    };
}
