import { clip, technicalLines, type ErrorInfo } from "@/lib/error-info";
import { MAX_DETAILS, MAX_PAGE, MAX_TITLE } from "./limits";

/** What a person may add about what they were doing, in the report from an error screen. */
export const MAX_NOTE = 1500;

const BROWSER_MAX = 160;

/** Only the path of an address: a query string or a "#" can hold a code or a token that nobody should be sent. */
export function pathOf(address: string) {
    try {
        return new URL(address, "http://localhost").pathname || "/";
    } catch {
        return "/";
    }
}

/**
 * The bug report an error screen sends to the admins: the fields of a normal report (Feedback → Bug), with the
 * page, the time and what is known about the error written in for the person. Pure, so the dialog can show the
 * person exactly what will be sent.
 */
export function buildErrorReport(input: {
    /** The heading the screen showed, so the admin knows what the person saw. */
    screen: string;
    info: ErrorInfo;
    /** Where the person was: an address or a path. Only the path is kept. */
    address: string;
    /** What the person wrote, if anything. */
    note: string;
    now: Date;
    browser?: string;
}) {
    const page = clip(pathOf(input.address), MAX_PAGE);
    const screen = input.screen.trim() || "Something went wrong";
    const facts = [
        "Sent from an error screen.",
        `Screen: ${clip(screen, 200)}`,
        `Page: ${page}`,
        `Time: ${input.now.toISOString()}`,
        ...technicalLines(input.info),
        ...(input.browser?.trim() ? [`Browser: ${clip(input.browser.trim(), BROWSER_MAX)}`] : []),
    ].join("\n");

    const note = input.note.trim();
    const details = note ? `${clip(note, MAX_NOTE)}\n\n---\n${facts}` : facts;
    return {
        kind: "BUG" as const,
        title: clip(`Problem: ${screen}`, MAX_TITLE),
        details: clip(details, MAX_DETAILS),
        page,
    };
}
