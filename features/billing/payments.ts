/**
 * Payments: how an order from Polar becomes a row, how a status reads, and how the totals are worked out.
 * Plain values and functions, shared by the server and the screens. The part that reads and writes the
 * database is lib/billing.ts. Money is always in the smallest unit of its currency (paise for INR).
 */

/** The fields of an order this app keeps. Polar sends many more. */
export type PaymentFields = {
    polarOrderId: string;
    customerEmail: string | null;
    customerName: string | null;
    polarCustomerId: string | null;
    polarSubscriptionId: string | null;
    productName: string | null;
    status: string;
    billingReason: string | null;
    subtotalAmount: number;
    discountAmount: number;
    netAmount: number;
    taxAmount: number;
    totalAmount: number;
    refundedAmount: number;
    currency: string;
    invoiceNumber: string | null;
    createdAt: Date;
    polarModifiedAt: Date | null;
};

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown, max = 300) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);
const date = (value: unknown) => {
    const parsed = typeof value === "string" ? new Date(value) : null;
    return parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
};
/** A whole amount that fits the database's 32-bit column; anything else is 0. */
const money = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(2_147_483_647, Math.round(value))) : 0);

/**
 * An order as Polar sends it (a webhook, or its API), as a row. Null when it is not usable: no ID, no status,
 * no date or no currency. What was refunded counts the tax too, so it compares with the total the person paid.
 */
export function paymentFromOrder(order: unknown): PaymentFields | null {
    if (!isObject(order)) return null;
    const id = text(order.id, 100);
    const status = text(order.status, 40);
    const createdAt = date(order.created_at);
    const currency = text(order.currency, 10)?.toLowerCase() ?? null;
    if (!id || !status || !createdAt || !currency) return null;

    const customer = isObject(order.customer) ? order.customer : {};
    const product = isObject(order.product) ? order.product : {};
    return {
        polarOrderId: id,
        customerEmail: text(customer.email),
        customerName: text(customer.name) ?? text(order.billing_name),
        polarCustomerId: text(order.customer_id, 100) ?? text(customer.id, 100),
        polarSubscriptionId: text(order.subscription_id, 100),
        productName: text(product.name),
        status,
        billingReason: text(order.billing_reason, 60),
        subtotalAmount: money(order.subtotal_amount),
        discountAmount: money(order.discount_amount),
        netAmount: money(order.net_amount),
        taxAmount: money(order.tax_amount),
        totalAmount: money(order.total_amount),
        refundedAmount: Math.min(2_147_483_647, money(order.refunded_amount) + money(order.refunded_tax_amount)),
        currency,
        invoiceNumber: text(order.invoice_number, 100),
        createdAt,
        polarModifiedAt: date(order.modified_at),
    };
}

/* ---------- Words ---------- */

const STATUS_LABEL: Record<string, string> = {
    paid: "Paid",
    pending: "Pending",
    refunded: "Refunded",
    partially_refunded: "Partly refunded",
    void: "Void",
    draft: "Draft",
};
const REASON_LABEL: Record<string, string> = {
    purchase: "One-time purchase",
    subscription_create: "First payment",
    subscription_cycle: "Renewal",
    subscription_update: "Plan change",
    subscription_meter_cycle: "Usage",
};

const sentence = (value: string) => value.replace(/_/g, " ").replace(/^./, (first) => first.toUpperCase());
export const statusLabel = (status: string) => STATUS_LABEL[status] ?? sentence(status);
export const reasonLabel = (reason: string | null) => (reason ? REASON_LABEL[reason] ?? sentence(reason) : "");

/** How a status should look: money received, money given back, or something not settled. */
export type StatusTone = "good" | "refund" | "wait" | "bad";
export const statusTone = (status: string): StatusTone => {
    if (status === "paid") return "good";
    if (status === "refunded" || status === "partially_refunded") return "refund";
    if (status === "pending" || status === "draft") return "wait";
    return "bad";
};

/* ---------- Totals ---------- */

/** Money kept from an order: what was paid less what was given back. Orders that were never paid keep nothing. */
export const keptAmount = (status: string, total: number, refunded: number) => (
    status === "paid" || status === "partially_refunded" || status === "refunded" ? Math.max(0, total - refunded) : 0
);

/** One group of orders, as the database counts them: same currency, same status. */
export type PaymentGroup = { currency: string; status: string; orders: number; total: number; refunded: number };

export type CurrencyTotals = {
    currency: string;
    /** Everything kept so far. */
    collected: number;
    /** Kept from orders made this month (UTC). */
    thisMonth: number;
    /** Given back in refunds. */
    refunded: number;
    /** Orders that were paid, whether or not they were refunded since. */
    paidOrders: number;
};

/** Totals per currency, the one with the most money first. `month` is the same groups for this month only. */
export function totalsByCurrency(all: readonly PaymentGroup[], month: readonly PaymentGroup[]): CurrencyTotals[] {
    const totals = new Map<string, CurrencyTotals>();
    const entry = (currency: string) => {
        let current = totals.get(currency);
        if (!current) totals.set(currency, current = { currency, collected: 0, thisMonth: 0, refunded: 0, paidOrders: 0 });
        return current;
    };
    for (const group of all) {
        const current = entry(group.currency);
        current.collected += keptAmount(group.status, group.total, group.refunded);
        current.refunded += group.refunded;
        if (group.status === "paid" || group.status === "partially_refunded" || group.status === "refunded") current.paidOrders += group.orders;
    }
    for (const group of month) entry(group.currency).thisMonth += keptAmount(group.status, group.total, group.refunded);
    return [...totals.values()].sort((a, b) => b.collected - a.collected || a.currency.localeCompare(b.currency));
}
