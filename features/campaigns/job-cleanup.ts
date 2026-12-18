/**
 * Rules for deleting jobs from the campaign list. Pure, so the dialog and the server agree on what is
 * valid. "Deleting" hides a job and keeps it (see server/delete-jobs.ts).
 */
import { DAY_MS } from "./send-limits";

export const CLEANUP = {
    minDays: 1,
    /** Ten years: far past any job still worth keeping, and small enough that the date sum can't overflow. */
    maxDays: 3650,
    defaultDays: 30,
    /** Quick choices in the dialog. */
    presets: [7, 14, 30, 60, 90],
} as const;

/** Most jobs one request may name. The list on the page holds 1,000. */
export const MAX_DELETE_IDS = 5000;

/** A whole number of days within the limits, or null. Also takes the text of an input. */
export function parseCleanupDays(value: unknown): number | null {
    const number = typeof value === "string" ? (value.trim() === "" ? Number.NaN : Number(value)) : value;
    if (typeof number !== "number" || !Number.isInteger(number)) return null;
    return number >= CLEANUP.minDays && number <= CLEANUP.maxDays ? number : null;
}

/** Jobs last found before this moment are older than `days` days. A job found exactly `days` days ago is not. */
export const cleanupCutoff = (days: number, now: number) => new Date(now - days * DAY_MS);

const OBJECT_ID = /^[0-9a-f]{24}$/i;

/** The job ids of a request, without repeats; null when the list is missing, empty, too long or holds anything else. */
export function parseJobIds(value: unknown): string[] | null {
    if (!Array.isArray(value) || value.length === 0 || value.length > MAX_DELETE_IDS) return null;
    if (!value.every((id): id is string => typeof id === "string" && OBJECT_ID.test(id))) return null;
    return [...new Set(value)];
}

/** "1 job", "12 jobs". */
export const jobCount = (count: number) => `${count.toLocaleString("en-US")} job${count === 1 ? "" : "s"}`;
