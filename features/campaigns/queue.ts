/**
 * What the campaign page shows about emails that are being written: which jobs are queued, which one is being
 * written now, how many are done. Pure, so the page and the tests read the same rules; the stored drafts it works
 * from are read in server/queue.ts. Documented in README.md ("Job campaign: the writing queue").
 */
import { currentReason } from "./send-limits";

/** Where one queued email is, from waiting for the AI to sent. */
export type QueueState = "waiting" | "writing" | "written" | "ready" | "scheduled" | "sending" | "sent" | "failed";

/** What the person pressed: Write drafts ("prepare") or Write & send ("send"). */
export type QueueTask = "prepare" | "send";

export type QueueItem = {
    /** Unique in the list: the job and the address. */
    key: string;
    title: string;
    company: string;
    email: string;
    /** The job's web address when it is a plain http(s) one, else "". */
    url: string;
    task: QueueTask;
    state: QueueState;
    /** Why it failed or was held back; "" when there is nothing to say. */
    note: string;
};

export type QueueCounts = Record<QueueState, number>;

export type QueueSnapshot = {
    /** In queue order. At most QUEUE_MAX_ITEMS; the counts are of all of them. */
    items: QueueItem[];
    total: number;
    counts: QueueCounts;
    /** Something is still waiting, being written, or (for Write & send) waiting to go out. */
    live: boolean;
    /** Something is still waiting for the AI, being written, or just written and not saved yet. */
    writing: boolean;
    /** How many belong to Write drafts, and how many to Write & send. */
    prepare: number;
    send: number;
    /** Which queueings are shown, so a panel that was closed stays closed until a new one is queued. */
    signature: string;
};

/** The part of a stored draft this reads. Loose on purpose: it comes from a database. */
export type QueueDoc = {
    _id?: unknown;
    jobId?: unknown;
    contactEmail?: unknown;
    jobTitle?: unknown;
    company?: unknown;
    jobUrl?: unknown;
    status?: unknown;
    phase?: unknown;
    error?: unknown;
    batchId?: unknown;
    task?: unknown;
    queuedAt?: unknown;
    queueOrder?: unknown;
    updatedAt?: unknown;
    sendAt?: unknown;
};

/** A queueing that has finished stays on the page this long. One that is still going never goes. */
export const QUEUE_FRESH_MS = 15 * 60_000;
/** How many emails the panel lists. A bigger queueing is counted in full but listed in part. */
export const QUEUE_MAX_ITEMS = 200;

export const STATE_LABEL: Record<QueueState, string> = {
    waiting: "Waiting",
    writing: "Writing…",
    written: "Written",
    ready: "Draft ready",
    scheduled: "Waiting to send",
    sending: "Sending…",
    sent: "Sent",
    failed: "Failed",
};

const emptyCounts = (): QueueCounts => ({ waiting: 0, writing: 0, written: 0, ready: 0, scheduled: 0, sending: 0, sent: 0, failed: 0 });

export const emptyQueue = (): QueueSnapshot => ({ items: [], total: 0, counts: emptyCounts(), live: false, writing: false, prepare: 0, send: 0, signature: "" });

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/** Milliseconds from a date, an ISO string or a number; 0 for anything else. */
const time = (value: unknown) => {
    const ms = value instanceof Date ? value.getTime() : typeof value === "string" || typeof value === "number" ? new Date(value).getTime() : Number.NaN;
    return Number.isFinite(ms) ? ms : 0;
};

/** Job links come from scraped pages, so only plain web addresses are made into links. */
const webAddress = (value: unknown) => {
    const url = text(value, 2000);
    return /^https?:\/\//i.test(url) ? url : "";
};

/**
 * Where a stored draft is. Null for a status this doesn't know.
 *
 * A "queued" draft is waiting, being written, or written and waiting for something else: to be saved as a draft
 * (Write drafts) or for its turn to go out (Write & send, or sent from Review drafts, which gives it a send time).
 */
export function queueStateOf(doc: Pick<QueueDoc, "status" | "phase" | "task" | "sendAt">): QueueState | null {
    switch (doc.status) {
        case "queued":
            if (doc.phase === "writing") return "writing";
            if (doc.phase !== "written") return "waiting";
            return doc.task === "send" || doc.sendAt ? "scheduled" : "written";
        case "drafted": return "ready";
        case "sending": return "sending";
        case "sent": return "sent";
        case "failed": return "failed";
        default: return null;
    }
}

/**
 * Whether more is going to happen to it without anyone doing anything. Emails that Write drafts wrote and
 * the person then sent from Review drafts are that page's business, so their sending doesn't keep the queue open.
 */
const isLive = (state: QueueState, task: QueueTask) =>
    state === "waiting" || state === "writing" || state === "written" || (task === "send" && (state === "scheduled" || state === "sending"));

type Entry = { item: QueueItem; at: number; order: number; updated: number };
type Batch = { id: string; entries: Entry[]; queued: number; changed: number; going: boolean };

/** What to keep when there are more than QUEUE_MAX_ITEMS: what needs a look, then what is waiting, then what is done. */
const NEEDS_A_LOOK = new Set<QueueState>(["writing", "written", "failed", "scheduled", "sending"]);

function pickListed(entries: Entry[]) {
    const chosen = new Set<Entry>();
    const take = (list: Entry[]) => {
        for (const entry of list) {
            if (chosen.size >= QUEUE_MAX_ITEMS) return;
            chosen.add(entry);
        }
    };
    take(entries.filter((entry) => NEEDS_A_LOOK.has(entry.item.state)));
    take(entries.filter((entry) => entry.item.state === "waiting"));
    // The latest finished ones, as the earlier ones are the least interesting.
    take(entries.filter((entry) => entry.item.state === "ready" || entry.item.state === "sent").reverse());
    return entries.filter((entry) => chosen.has(entry));
}

/**
 * The emails of the latest queueing, with whatever belongs to the same run: queueings that are still going, and ones
 * that were still going when the latest was queued. A queueing that finished before the latest one was queued is not
 * mixed in (its drafts are on Review drafts and its jobs show their stage in the table), and nothing finished more
 * than QUEUE_FRESH_MS ago is shown. In the order they were queued. Drafts without a batch (queued before this
 * existed, or by another page) are left out.
 */
export function buildQueue(docs: QueueDoc[], now: number): QueueSnapshot {
    const batches = new Map<string, Entry[]>();
    for (const doc of docs) {
        const batch = text(doc.batchId, 100);
        const state = queueStateOf(doc);
        if (!batch || !state) continue;
        const email = text(doc.contactEmail, 200);
        const jobId = text(doc.jobId, 60);
        const task = doc.task === "send" ? "send" : "prepare";
        // What happens to a draft after it was sent from Review drafts is that page's business: it neither keeps a
        // finished queueing on this page nor brings an old one back.
        const sentFromReview = task === "prepare" && (state === "scheduled" || state === "sending" || state === "sent");
        const entry: Entry = {
            at: time(doc.queuedAt),
            order: typeof doc.queueOrder === "number" && Number.isFinite(doc.queueOrder) ? doc.queueOrder : Number.MAX_SAFE_INTEGER,
            updated: sentFromReview ? 0 : time(doc.updatedAt),
            item: {
                key: jobId || email ? `${jobId}:${email}` : text(doc._id, 300),
                title: text(doc.jobTitle, 200) || "Untitled job",
                company: text(doc.company, 200),
                email,
                url: webAddress(doc.jobUrl),
                task,
                state,
                // Only a failed email, or a draft that was held back, has something to explain.
                // (The words of the retired daily limit are dropped: a draft held by it is an ordinary one now.)
                note: state === "failed" || state === "ready" ? text(currentReason(typeof doc.error === "string" ? doc.error : ""), 300) : "",
            },
        };
        const list = batches.get(batch);
        if (list) list.push(entry);
        else batches.set(batch, [entry]);
    }

    const all: Batch[] = [];
    for (const [id, entries] of batches) {
        all.push({
            id,
            entries,
            queued: entries.reduce((first, entry) => Math.min(first, entry.at), Number.MAX_SAFE_INTEGER),
            changed: entries.reduce((latest, entry) => Math.max(latest, entry.updated), 0),
            going: entries.some((entry) => isLive(entry.item.state, entry.item.task)),
        });
    }
    const recent = all.filter((batch) => batch.going || now - batch.changed < QUEUE_FRESH_MS);
    // The latest queueing sets what belongs together: what is still going, and what was still going when it was queued.
    let latest: Batch | undefined;
    for (const batch of recent) if (!latest || batch.queued > latest.queued) latest = batch;
    const chosen = recent.filter((batch) => batch === latest || batch.going || batch.changed >= (latest?.queued ?? 0));

    const shown: Entry[] = [];
    const ids: string[] = [];
    for (const batch of chosen) {
        for (const entry of batch.entries) shown.push(entry);
        ids.push(batch.id);
    }
    shown.sort((a, b) => a.at - b.at || a.order - b.order || (a.item.key < b.item.key ? -1 : a.item.key > b.item.key ? 1 : 0));

    const counts = emptyCounts();
    let prepare = 0;
    let send = 0;
    for (const { item } of shown) {
        counts[item.state]++;
        if (item.task === "send") send++;
        else prepare++;
    }
    const listed = shown.length > QUEUE_MAX_ITEMS ? pickListed(shown) : shown;
    return {
        items: listed.map((entry) => entry.item),
        total: shown.length,
        counts,
        live: shown.some((entry) => isLive(entry.item.state, entry.item.task)),
        writing: counts.waiting + counts.writing + counts.written > 0,
        prepare,
        send,
        signature: ids.sort().join(","),
    };
}

/** Whether `next` (a snapshot's `signature`) names a queueing that `previous` did not: the person just queued more. */
export function batchesAdded(previous: string, next: string) {
    const known = new Set(previous.split(","));
    return next.split(",").some((batch) => batch !== "" && !known.has(batch));
}

/** The email to keep in view: the one being written or sent now, else the next one in line. Null when none is left. */
export function currentItemKey(items: QueueItem[]) {
    const now = items.find((item) => item.state === "writing" || item.state === "sending");
    const next = now ?? items.find((item) => item.state === "waiting" || item.state === "written" || item.state === "scheduled");
    return next ? next.key : null;
}

/**
 * How many emails are past the stage the panel is on: written while emails are being written, sent while they are
 * being sent, all of them once everything is over. Failed ones count as past it too, as nothing more happens to them.
 */
export function queueProgress(queue: QueueSnapshot) {
    const { counts, total } = queue;
    const behind = queue.writing ? counts.waiting + counts.writing : queue.live ? counts.scheduled + counts.sending : 0;
    return { done: total - behind, total };
}

export type QueueSummary = {
    title: string;
    detail: string;
    /** "working" while it goes on, then "done", or "warning" when some failed. */
    tone: "working" | "done" | "warning";
};

const plural = (count: number, word: string) => `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;

/** The heading and the line under it for the panel. */
export function describeQueue(queue: QueueSnapshot): QueueSummary {
    const { counts, total } = queue;
    const failed = counts.failed;
    const failures = failed ? `${failed.toLocaleString("en-US")} failed` : "";

    if (queue.writing) {
        const written = total - counts.waiting - counts.writing - failed;
        const title = queue.prepare === 0 ? `Writing and sending ${plural(total, "email")}`
            : queue.send === 0 ? `Writing ${plural(total, "draft")}`
            : `Writing ${plural(total, "email")}`;
        const progress = `${written.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} written${failures ? `, ${failures}` : ""}`;
        return { title, detail: [progress, counts.sent ? `${counts.sent.toLocaleString("en-US")} sent` : ""].filter(Boolean).join(" · "), tone: "working" };
    }

    if (queue.live) {
        const toGo = counts.scheduled + counts.sending;
        const progress = `${counts.sent.toLocaleString("en-US")} of ${(counts.sent + toGo).toLocaleString("en-US")} sent${failures ? `, ${failures}` : ""}`;
        return { title: "Sending emails", detail: progress, tone: "working" };
    }

    const waitingToSend = counts.scheduled + counts.sending;
    const parts = [
        counts.sent ? `${counts.sent.toLocaleString("en-US")} sent` : "",
        counts.ready ? `${plural(counts.ready, "draft")} ready` : "",
        waitingToSend ? `${waitingToSend.toLocaleString("en-US")} waiting to send` : "",
        failures,
    ].filter(Boolean);
    return {
        title: parts.join(", ") || "Done",
        detail: counts.ready ? "Read them on Review drafts, then send." : failed ? "A failed email says why in the list." : "",
        tone: failed ? "warning" : "done",
    };
}
