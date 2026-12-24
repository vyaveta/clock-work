/** Search and filters of the Review drafts page. Pure, so the page and the tests share one set of rules. */

export type DraftView = {
    id: string;
    jobTitle: string;
    company: string;
    contactEmail: string;
    choices: string[];
    emailed: string[];
    subject: string;
    /** Why the last try to send it was held back; empty when none. */
    error: string;
    /** Set on a follow-up. */
    followUp?: unknown;
};

/** `ready`: nothing holds it back. `follow_up`: a second email to someone who didn't answer. `held`: a try to send it was refused. `several`: the job stores more than one address. `emailed`: its address was emailed before. */
export type DraftState = "all" | "ready" | "follow_up" | "held" | "several" | "emailed";

export const DRAFT_STATES: { value: DraftState; label: string }[] = [
    { value: "all", label: "All" },
    { value: "ready", label: "Ready to send" },
    { value: "follow_up", label: "Follow-ups" },
    { value: "held", label: "Held back" },
    { value: "several", label: "Several addresses" },
    { value: "emailed", label: "Already emailed" },
];

export const MAX_DELETE = 500;

/** Lower case, trimmed, runs of spaces made one, so "  Acme   HR " finds "acme hr". */
export function normalizeQuery(value: unknown) {
    return typeof value === "string" ? value.toLowerCase().replace(/\s+/g, " ").trim() : "";
}

function inState(draft: DraftView, state: DraftState) {
    if (state === "ready") return !draft.error;
    if (state === "follow_up") return Boolean(draft.followUp);
    if (state === "held") return Boolean(draft.error);
    if (state === "several") return draft.choices.length > 1;
    if (state === "emailed") return draft.emailed.includes(draft.contactEmail);
    return true;
}

/**
 * The drafts that match the search and the state. Every word of the search must appear somewhere in the job title,
 * the company, the subject or any of the job's addresses; the order of the drafts is kept.
 */
export function filterDrafts<T extends DraftView>(drafts: T[], query: unknown, state: DraftState = "all"): T[] {
    const words = normalizeQuery(query).split(" ").filter(Boolean);
    return drafts.filter((draft) => {
        if (!inState(draft, state)) return false;
        if (!words.length) return true;
        const text = normalizeQuery([draft.jobTitle, draft.company, draft.subject, draft.contactEmail, ...draft.choices].join(" "));
        return words.every((word) => text.includes(word));
    });
}

/** The ids to act on: the selected ones that are in the list shown, so a hidden draft is never sent or deleted by accident. */
export function actOn(selected: string[], shown: { id: string }[]) {
    const visible = new Set(shown.map((draft) => draft.id));
    return selected.filter((id) => visible.has(id));
}
