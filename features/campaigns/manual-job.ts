/**
 * A job the person found themselves, for example a post with the job description and an HR address, and typed in.
 * These rules are pure, so the form and the server check exactly the same things. Saving it is in
 * server/manual-jobs.ts.
 *
 * Such a job is stored like one a workflow found (collection `matched_jobs`), marked with `source: "manual"`, so
 * writing, reviewing and sending its email, deleting it and every safeguard work as they do for the others.
 */

/** The `source` of a job added by hand. */
export const MANUAL_SOURCE = "manual";
/** What its `workflowId` holds: no workflow found it. */
export const MANUAL_WORKFLOW_ID = "manual";
/** How the table and the filters name it. */
export const MANUAL_LABEL = "Added by you";
/** The role of a job added without one. The writer is told to take the role from the description instead. */
export const NO_TITLE = "Open position";

export const MANUAL_LIMITS = {
    company: 120,
    title: 150,
    location: 120,
    link: 2000,
    description: 12_000,
    /** A description shorter than this is not a job description. */
    minDescription: 30,
    notes: 1000,
    /** Addresses for one job: usually one HR contact, sometimes a second. */
    emails: 3,
    /** Jobs added by hand that are listed at once. */
    jobs: 500,
} as const;

/** The fields of the form, in the order they are shown. */
export type ManualJobField = "company" | "emails" | "description" | "title" | "link" | "location" | "notes";

export type ManualJob = {
    company: string;
    /** Lower-case, no duplicates. */
    emails: string[];
    description: string;
    /** Empty when not given. */
    title: string;
    /** A web address, or empty. */
    link: string;
    location: string;
    notes: string;
};

export type ManualJobProblem = { field: ManualJobField; message: string };

const FIELD_NAMES: Record<ManualJobField, string> = {
    company: "Company name",
    emails: "Email",
    description: "Job description",
    title: "Job title",
    link: "Job link",
    location: "Location",
    notes: "Notes",
};

// Control characters, except the tab and the line break, can only do harm in a name, a mail header or a prompt.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g;

/** One line: line breaks and runs of spaces become single spaces. */
const oneLine = (value: unknown) => (typeof value === "string" ? value : "").replace(CONTROL, " ").replace(/\s+/g, " ").trim();

/** Several lines: line breaks are kept, runs of blank lines are cut to one. */
const lines = (value: unknown) => (typeof value === "string" ? value : "")
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const ADDRESS = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/i;

/** Whether this is an address a mail server can be asked to deliver to. */
export function isEmailAddress(value: string) {
    if (value.length > 254) return false;
    const local = value.slice(0, value.lastIndexOf("@"));
    if (local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
    return ADDRESS.test(value);
}

/**
 * The addresses in what the person typed or pasted: one or several, separated by spaces, commas or line breaks, with
 * or without a name around them ("Priya, HR <priya@acme.com>"). Words without an @ are names and are left out.
 * `invalid` holds the pieces that have an @ but are not an address, so a typo is reported and not dropped.
 */
export function parseEmails(text: unknown) {
    const found: string[] = [];
    const invalid: string[] = [];
    const pieces = (typeof text === "string" ? text : "").split(/[\s,;<>()[\]"]+/);
    for (const piece of pieces) {
        const cleaned = piece.replace(/^mailto:/i, "").replace(/^'+/, "").replace(/[.:;,!?']+$/, "");
        if (!cleaned.includes("@")) continue;
        const address = cleaned.toLowerCase();
        if (!isEmailAddress(address)) invalid.push(cleaned.slice(0, 80));
        else if (!found.includes(address)) found.push(address);
    }
    return { emails: found, invalid };
}

/**
 * A job link as a web address: `https://` is added when the person left it out ("linkedin.com/jobs/view/1"). Empty
 * when there is none, null when what was typed can't be a web address.
 */
export function parseLink(value: unknown) {
    const text = oneLine(value);
    if (!text) return "";
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
    try {
        const url = new URL(withScheme);
        if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname.includes(".")) return null;
        return url.href;
    } catch {
        return null;
    }
}

/** Only plain web addresses are made into links: a stored link or a job board's address is never trusted as one. */
export const webLink = (value: unknown) => (typeof value === "string" && /^https?:\/\//i.test(value.trim()) ? value.trim().slice(0, 2000) : "");

/** The address people can open for a job record: the link they typed for one added by hand, else the listing's address. */
export function listingLink(job: object) {
    const { source, url, link } = job as { source?: unknown; url?: unknown; link?: unknown };
    return webLink(source === MANUAL_SOURCE ? link : url);
}

/** Checks what the form (or a request) sent. The first problem comes back, in the order the fields are shown. */
export function checkManualJob(input: Record<string, unknown>): { job: ManualJob } | { problem: ManualJobProblem } {
    const problem = (field: ManualJobField, message: string) => ({ problem: { field, message } });
    const tooLong = (field: ManualJobField, max: number) => problem(field, `${FIELD_NAMES[field]} is too long (at most ${max.toLocaleString("en-US")} characters).`);

    const company = oneLine(input.company);
    if (!company) return problem("company", "Enter the company name.");
    if (company.length > MANUAL_LIMITS.company) return tooLong("company", MANUAL_LIMITS.company);

    const { emails, invalid } = parseEmails(input.emails);
    if (invalid.length) return problem("emails", `"${invalid[0]}" is not a valid email address.`);
    if (!emails.length) return problem("emails", "Enter the HR or company email address.");
    if (emails.length > MANUAL_LIMITS.emails) return problem("emails", `Add at most ${MANUAL_LIMITS.emails} email addresses.`);

    const description = lines(input.description);
    if (!description) return problem("description", "Paste the job description.");
    if (description.length < MANUAL_LIMITS.minDescription) {
        return problem("description", `The job description is too short. Paste the whole post (at least ${MANUAL_LIMITS.minDescription} characters).`);
    }
    if (description.length > MANUAL_LIMITS.description) return tooLong("description", MANUAL_LIMITS.description);

    const title = oneLine(input.title);
    if (title.length > MANUAL_LIMITS.title) return tooLong("title", MANUAL_LIMITS.title);

    const link = parseLink(input.link);
    if (link === null) return problem("link", "The job link must be a web address, like https://example.com/jobs/12.");
    if (link.length > MANUAL_LIMITS.link) return tooLong("link", MANUAL_LIMITS.link);

    const location = oneLine(input.location);
    if (location.length > MANUAL_LIMITS.location) return tooLong("location", MANUAL_LIMITS.location);

    const notes = lines(input.notes);
    if (notes.length > MANUAL_LIMITS.notes) return tooLong("notes", MANUAL_LIMITS.notes);

    return { job: { company, emails, description, title, link, location, notes } };
}
