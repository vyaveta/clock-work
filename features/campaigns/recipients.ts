/**
 * Which address a job's email goes to. A job can store several HR addresses (the HR email finder lists more than one
 * for a company, and a job added by hand can have up to three), but it gets ONE email: written once, and sent to one of
 * them, the one the person picks on Review drafts. These rules are pure, so the queueing, the drafts page and the tests
 * read the same ones; the records they read are fetched in server/recipients.ts. Documented in README.md
 * ("Job campaign: one email per job").
 */

/**
 * The addresses a job stores, as the campaign reads them: text only, trimmed, lower case, each once, in the order the
 * job stores them (best first: the finder ranks them).
 */
export function addressesOf(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const found: string[] = [];
    for (const item of value) {
        if (typeof item !== "string") continue;
        const email = item.trim().toLowerCase();
        if (email && !found.includes(email)) found.push(email);
    }
    return found;
}

/**
 * The addresses a draft's email can go to: the job's, then the draft's own, then those of other drafts of the same job
 * (written before a job had one draft). The last two matter only when the job no longer lists them.
 */
export function choicesFor(listed: string[], current: string, others: string[] = []): string[] {
    return addressesOf([...listed, current, ...others]);
}

export type Pool = { pool: string[] } | { left: "held" | "skipped" };

/**
 * Which of a job's addresses its email may go to, best first, or why the job is left out.
 *
 * An address on the Never email list is never used. Addresses already emailed are set aside while any other is left; a
 * job whose addresses were all emailed is `skipped`, unless `includeEmailed` (a draft written for one the person added
 * by hand, so they are not left stuck) keeps them. A job with nothing but Never-listed addresses is `held`, and a job
 * with no address at all is `skipped`.
 */
export function recipientPool(emails: string[], { isBlocked, isEmailed, includeEmailed = false }: {
    isBlocked: (email: string) => boolean;
    isEmailed: (email: string) => boolean;
    includeEmailed?: boolean;
}): Pool {
    if (!emails.length) return { left: "skipped" };
    const open = emails.filter((email) => !isBlocked(email));
    if (!open.length) return { left: "held" };
    const fresh = open.filter((email) => !isEmailed(email));
    const pool = fresh.length ? fresh : includeEmailed ? open : [];
    return pool.length ? { pool } : { left: "skipped" };
}

/**
 * The pool with the address the person chose for this job's earlier draft first, when it is still one of them, so
 * writing the email again keeps who it goes to. Otherwise the pool as it is.
 */
export function preferFirst(pool: string[], wanted: string | undefined): string[] {
    return wanted && pool.includes(wanted) ? [wanted, ...pool.filter((email) => email !== wanted)] : pool;
}

/**
 * Drafts of one job, as one. A job gets one draft now; drafts written before that have one per address, and show as one
 * card with the choice. In the order given, the first of a group is the one shown and the rest are its `extras`: the
 * list is newest first, so the one shown is the latest. A follow-up is an email of its own and always stands alone.
 */
export function groupByJob<T extends { _id: string; jobId?: unknown; kind?: unknown }>(drafts: T[]): { draft: T; extras: T[] }[] {
    const groups = new Map<string, { draft: T; extras: T[] }>();
    for (const draft of drafts) {
        const key = typeof draft.jobId === "string" && draft.jobId && draft.kind !== "follow_up" ? `job:${draft.jobId}` : `draft:${draft._id}`;
        const group = groups.get(key);
        if (group) group.extras.push(draft);
        else groups.set(key, { draft, extras: [] });
    }
    return [...groups.values()];
}
