/** Which payments the Payments tab shows. "other" is everything not settled: pending, void, draft. */
export type PaymentFilter = "all" | "paid" | "refunded" | "other";
export type PaymentQuery = { filter: PaymentFilter; query: string; page: number };

/** What the tab starts with. The page prefetches the same query, so the first paint needs no request. */
export const FIRST_PAYMENTS: PaymentQuery = { filter: "all", query: "", page: 1 };
